/**
 * Historial de cambios: datos/historial/<idPagina>.jsonl
 *
 * Cada guardado de una página se compara con la versión anterior (guardada en memoria)
 * y se anota una línea: { n, fecha, fin, usuario, nombre, cambios: [...], antes: {...} }
 *   - cambios: lo que cambió, para leerlo («Ada cambió el rendimiento de SV-003 de 77 % a 91 %»).
 *   - antes:   el VALOR ANTERIOR de cada parte que cambió (cabecera, esquema o cada pestaña).
 * Con «antes» se reconstruye cualquier versión hacia atrás desde la actual.
 * Si la misma persona sigue cambiando la misma página en menos de 5 minutos, se agrupa en la
 * misma línea (se conserva el valor de antes del primer cambio) para no llenar el disco.
 */
import fs from 'node:fs'
import path from 'node:path'
import { contexto } from './contexto.mjs'
import { safeSegment } from './almacen.mjs'

// 5 minutos (las pruebas lo acortan con SVNOTE_HISTORIAL_AGRUPAR_MS)
export const AGRUPAR_MS = Number(process.env.SVNOTE_HISTORIAL_AGRUPAR_MS) || 5 * 60 * 1000
const HEAD = ['title', 'status', 'tags', 'batch_id', 'parent_id', 'deleted_at', 'autor', 'basada_en']
const AUSENTE = { __ausente: true }
const clone = (v) => (v === undefined ? AUSENTE : JSON.parse(JSON.stringify(v)))
const igual = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
const esAusente = (v) => v && typeof v === 'object' && v.__ausente === true

function foto(p) {
  return JSON.parse(JSON.stringify({ ...p, updated_at: undefined, position: undefined }))
}

const runsDe = (tab) => (Array.isArray(tab?.data?.runs) ? tab.data.runs : [])

/** Qué cambió entre dos versiones: { partes: {clave: valorAnterior}, cambios: [...] } */
export function diferencias(a, b) {
  const partes = {}, cambios = []
  for (const k of HEAD) {
    if (igual(a[k], b[k])) continue
    partes[`h:${k}`] = clone(a[k])
    if (k === 'deleted_at') cambios.push({ k: b.deleted_at ? 'papelera' : 'restaurada' })
    else if (k === 'basada_en') continue
    else cambios.push({ k, antes: a[k] ?? null, despues: b[k] ?? null })
  }
  if (!igual(a.canvas, b.canvas)) { partes.canvas = clone(a.canvas); cambios.push({ k: 'esquema' }) }

  const ta = new Map((a.tabs || []).map(t => [t.id, t]))
  const tb = new Map((b.tabs || []).map(t => [t.id, t]))
  for (const [id, t] of tb) {
    const old = ta.get(id)
    if (!old) { partes[`t:${id}`] = AUSENTE; cambios.push({ k: 'pestana_nueva', tipo: t.tab_type }); continue }
    if (igual(old, t)) continue
    partes[`t:${id}`] = clone(old)
    if (!old.deleted_at && t.deleted_at) { cambios.push({ k: 'pestana_borrada', tipo: t.tab_type }); continue }
    if (old.deleted_at && !t.deleted_at) { cambios.push({ k: 'pestana_recuperada', tipo: t.tab_type }); continue }
    const ra = new Map(runsDe(old).map(r => [r.id, r]))
    const rb = runsDe(t)
    let algoDeRuns = false
    for (const r of rb) {
      const o = ra.get(r.id)
      const batch = r.batch || r.nombre || ''
      if (!o) { cambios.push({ k: 'ejecucion_nueva', batch }); algoDeRuns = true; continue }
      if (!o.deleted_at && r.deleted_at) { cambios.push({ k: 'ejecucion_borrada', batch }); algoDeRuns = true; continue }
      if (!igual(o.rendimiento, r.rendimiento)) { cambios.push({ k: 'rendimiento', batch, antes: o.rendimiento ?? null, despues: r.rendimiento ?? null }); algoDeRuns = true }
      if (!igual(o.condiciones, r.condiciones)) { cambios.push({ k: 'condiciones', batch }); algoDeRuns = true }
      if (!igual(o.tabla, r.tabla)) { cambios.push({ k: 'tabla', batch }); algoDeRuns = true }
      if (!igual(o.notas, r.notas)) { cambios.push({ k: 'notas_ejecucion', batch }); algoDeRuns = true }
      if (!igual(o.batch, r.batch) || !igual(o.nombre, r.nombre) || !igual(o.fecha, r.fecha)) { cambios.push({ k: 'datos_ejecucion', batch }); algoDeRuns = true }
      if (!o.cierre && r.cierre) { cambios.push({ k: 'cierre', batch, hash: r.cierre.hash }); algoDeRuns = true }
      if (o.cierre && !r.cierre) { cambios.push({ k: 'reapertura', batch, motivo: r.reaperturas?.at(-1)?.motivo || '' }); algoDeRuns = true }
    }
    for (const o of runsDe(old)) if (!rb.some(r => r.id === o.id)) { cambios.push({ k: 'ejecucion_borrada', batch: o.batch || '' }); algoDeRuns = true }
    if (!algoDeRuns) {
      const soloActiva = igual({ ...old.data, activeRunId: null }, { ...t.data, activeRunId: null }) && igual({ ...old, data: null }, { ...t, data: null })
      if (!soloActiva) cambios.push({ k: 'pestana', tipo: t.tab_type })
    }
  }
  for (const [id, t] of ta) if (!tb.has(id)) { partes[`t:${id}`] = clone(t); cambios.push({ k: 'pestana_quitada', tipo: t.tab_type }) }
  return { partes, cambios }
}

export function aplicarAntes(estado, antes) {
  for (const [clave, v] of Object.entries(antes || {})) {
    if (clave.startsWith('h:')) {
      const k = clave.slice(2)
      if (esAusente(v)) delete estado[k]; else estado[k] = JSON.parse(JSON.stringify(v))
    } else if (clave === 'canvas') {
      estado.canvas = esAusente(v) ? null : JSON.parse(JSON.stringify(v))
    } else if (clave.startsWith('t:')) {
      const id = clave.slice(2)
      estado.tabs = (estado.tabs || []).filter(t => t.id !== id)
      if (!esAusente(v)) estado.tabs.push(JSON.parse(JSON.stringify(v)))
    }
  }
  estado.tabs = (estado.tabs || []).sort((x, y) => (x.frag_idx - y.frag_idx) || ((x.tab_order ?? 0) - (y.tab_order ?? 0)))
  return estado
}

const claveCambio = (c) => `${c.k}|${c.batch || ''}|${c.tipo || ''}`
const DE_VALOR = ['title', 'status', 'tags', 'batch_id', 'parent_id', 'autor', 'rendimiento']

export function createHistorial(almacen, auth) {
  const { state, dir } = almacen
  const hdir = path.join(dir, 'historial')
  fs.mkdirSync(hdir, { recursive: true })
  const fotos = new Map()
  for (const p of state.pages.values()) fotos.set(p.id, foto(p))
  const cache = new Map()
  const file = (id) => path.join(hdir, `${safeSegment(id)}.jsonl`)

  // Historiales que existen y no se pueden leer (entero o alguna línea): se ignoran y NO se
  // reescriben (al reescribir se perdería lo que no se entendió). La página se sigue guardando.
  const danados = new Set()
  function entradas(id) {
    if (cache.has(id)) return cache.get(id)
    let list = []
    try {
      const lineas = fs.readFileSync(file(id), 'utf8').split('\n').filter(l => l.trim())
      list = lineas.map((l, i) => {
        try { return JSON.parse(l) } catch { throw new Error(`la línea ${i + 1} no se puede leer`) }
      })
    } catch (e) {
      if (e.code !== 'ENOENT') {
        list = []
        danados.add(id)
        almacen.proteger(file(id))
        console.error(`[historial] Cannot read historial/${safeSegment(id)}.jsonl (${e.code || e.message}): it is ignored and not written over. It can be recovered from the backups folder.`)
      }
    }
    cache.set(id, list)
    return list
  }
  const escribir = (id) => {
    const list = entradas(id)
    if (danados.has(id)) return Promise.resolve()
    return almacen.queueWrite(file(id), list.map(e => JSON.stringify(e)).join('\n') + '\n')
  }

  /** Lo llama almacen.save.page en CADA guardado */
  function registrar(page) {
    const ctx = contexto.getStore() || {}
    const prev = fotos.get(page.id)
    const now = foto(page)
    fotos.set(page.id, now)
    const user = ctx.user || null
    let partes = {}, cambios
    if (!prev) cambios = [{ k: 'creada' }]
    else {
      ({ partes, cambios } = diferencias(prev, now))
      if (!cambios.length && !Object.keys(partes).length) return
    }
    if (ctx.restaura) cambios.unshift({ k: 'restaurada_version', n: ctx.restaura.n, fecha: ctx.restaura.fecha })
    const list = entradas(page.id)
    const last = list[list.length - 1]
    // Un cambio sin nada que contar (p. ej. solo la ejecución que se está viendo)
    // no crea una entrada sin descripción: sus valores «antes» se guardan en la última entrada
    // (son también los de antes de esa entrada, porque ella no los cambió).
    if (!cambios.length && last) {
      for (const [k, v] of Object.entries(partes)) if (!(k in last.antes)) last.antes[k] = v
      escribir(page.id)
      return
    }
    const t = Date.now()
    const uid = user?.id || null
    const agrupar = last && !ctx.restaura && !last.restaura && last.usuario === uid &&
      t - Date.parse(last.fin) < AGRUPAR_MS && !cambios.some(c => ['creada', 'cierre', 'reapertura'].includes(c.k)) &&
      !last.cambios.some(c => ['cierre', 'reapertura'].includes(c.k))
    if (agrupar) {
      for (const [k, v] of Object.entries(partes)) if (!(k in last.antes)) last.antes[k] = v
      for (const c of cambios) {
        const prevC = last.cambios.find(x => claveCambio(x) === claveCambio(c))
        if (prevC) { if ('despues' in c) prevC.despues = c.despues } else last.cambios.push(c)
      }
      last.cambios = last.cambios.filter(c => !(DE_VALOR.includes(c.k) && igual(c.antes, c.despues)))
      last.fin = new Date(t).toISOString()
    } else {
      list.push({
        n: (last?.n || 0) + 1, fecha: new Date(t).toISOString(), fin: new Date(t).toISOString(),
        // Sin usuario = lo hizo SVNote al arrancar (migraciones): se dice así, no «Alguien»
        usuario: uid, nombre: user ? (user.perfil?.full_name || user.email) : '', ...(user ? {} : { sistema: true }),
        ...(ctx.restaura ? { restaura: ctx.restaura.n } : {}),
        cambios, antes: partes,
      })
    }
    escribir(page.id)
  }

  /** La página tal y como quedó tras la entrada n (o null si no existe) */
  function version(id, n) {
    const page = state.pages.get(id)
    const list = entradas(id)
    if (!page || !list.some(e => e.n === n)) return null
    const estado = JSON.parse(JSON.stringify(page))
    for (let i = list.length - 1; i >= 0 && list[i].n > n; i--) aplicarAntes(estado, list[i].antes)
    return estado
  }

  /** Lista para leer (sin los valores «antes», que pueden ser grandes) */
  const lista = (id) => entradas(id).map(({ antes, ...e }) => ({ ...e, partes: Object.keys(antes || {}).length }))

  /** Para cambios hechos fuera de save.page (no debería haber), y para las pruebas */
  const olvidar = (id) => { fotos.delete(id); cache.delete(id) }

  return { registrar, version, lista, entradas, olvidar, file }
}
