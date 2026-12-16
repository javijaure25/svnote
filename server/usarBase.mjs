/**
 * «Usar como base»: crea una página NUEVA del usuario copiando lo
 * elegido de otra (suya o de otra persona del laboratorio), con batch nuevo y la nota
 * «Basada en SV-012 de Marta» con enlace a la original.
 *
 * Qué se copia (opciones):
 *   esquema       → el dibujo y la tabla de estequiometría (sin lo obtenido)
 *   condiciones   → temperatura, tiempo y el resto de condiciones
 *   procedimiento → la pestaña Procedimiento
 *   notas         → la pestaña Notas
 *   caracterizacion (opcional) → las pestañas de Caracterización
 *   adjuntos      (opcional, desmarcado) → pestañas con archivos y los archivos en sí
 */
import fsp from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import { ensureRunsData, getActiveRun, cloneRunForRepeat, todayISO } from '../src/lib/runs.js'
import { autorDe } from './laboratorio.mjs'
import { texto, idiomaDe } from './textos.mjs'
import { safeSegment } from './almacen.mjs'

const clone = (v) => JSON.parse(JSON.stringify(v ?? null))
const RUN_TABS = ['reaction-data']
const DOC_TABS = { procedure: 'procedimiento', notes: 'notas' }

/** ¿Lleva archivos este JSON? (objetos con dataUrl/path y nombre) */
function tieneAdjuntos(data) {
  let found = false
  const walk = (v) => {
    if (found || !v || typeof v !== 'object') return
    if (Array.isArray(v)) return v.forEach(walk)
    if ((v.dataUrl || v.path) && (v.name || v.fileName)) { found = true; return }
    Object.values(v).forEach(walk)
  }
  walk(data)
  return found
}

/** Quita los archivos de un JSON (cuando no se copian los adjuntos) */
function quitarAdjuntos(data) {
  const esAdj = (v) => v && typeof v === 'object' && !Array.isArray(v) && (v.dataUrl || v.path) && (v.name || v.fileName)
  const walk = (v) => {
    if (!v || typeof v !== 'object') return v
    if (Array.isArray(v)) return v.filter(x => !esAdj(x)).map(walk)
    for (const [k, x] of Object.entries(v)) v[k] = esAdj(x) ? null : walk(x)
    return v
  }
  return walk(data)
}

/** Cambia las rutas de los adjuntos de la página origen a la nueva */
function rehacerRutas(data, srcId, dstId) {
  const from = `adjuntos/${safeSegment(srcId)}/`, to = `adjuntos/${safeSegment(dstId)}/`
  const walk = (v) => {
    if (!v || typeof v !== 'object') return
    if (Array.isArray(v)) return v.forEach(walk)
    for (const [k, x] of Object.entries(v)) {
      if (typeof x === 'string' && (k === 'path' || k === 'dataUrl')) v[k] = x.replace(from, to).replace(`/api/${from}`, `/api/${to}`)
      else walk(x)
    }
  }
  walk(data)
  return data
}

export async function usarComoBase({ almacen, auth, batch, src, user, opciones = {} }) {
  const { state, save, tabIndex, adjuntosDir } = almacen
  const o = {
    esquema: opciones.esquema !== false, condiciones: opciones.condiciones !== false,
    procedimiento: opciones.procedimiento !== false, notas: opciones.notas !== false,
    caracterizacion: !!opciones.caracterizacion, adjuntos: !!opciones.adjuntos,
  }
  const nuevoBatch = await batch.siguiente(user)
  const srcAutor = auth.findById(autorDe(src))
  const nombreAutor = srcAutor ? (srcAutor.perfil?.full_name || srcAutor.email.split('@')[0]) : '?'
  const lang = idiomaDe(user)
  const nota = texto('basada', lang, { batch: src.batch_id || src.title || '', nombre: nombreAutor })

  const id = crypto.randomUUID()
  const now = new Date().toISOString()
  const page = {
    formato: 'svnote-pagina', version: 1,
    id, user_id: user.id, autor: user.id,
    title: src.title || '', parent_id: opciones.proyecto || null, position: Date.now(),
    status: 'draft', tags: [], batch_id: nuevoBatch,
    created_at: now, updated_at: now, deleted_at: null,
    basada_en: { id: src.id, batch: src.batch_id || '', autor: autorDe(src), nombre: nombreAutor, titulo: src.title || '', fecha: now },
    canvas: o.esquema && src.canvas ? clone(src.canvas) : null,
    tabs: [],
  }

  const tabs = (src.tabs || []).filter(t => !t.deleted_at)
  let notasHechas = false
  for (const t of tabs) {
    let data = null
    if (RUN_TABS.includes(t.tab_type) && t.frag_idx === -1) {
      if (!o.esquema && !o.condiciones) continue
      const d = ensureRunsData(clone(t.data) || {}, src.batch_id || '')
      const run = getActiveRun(d)
      if (!run) continue
      const nuevo = cloneRunForRepeat(run, { batch: nuevoBatch, newRowId: () => `row-${crypto.randomUUID()}` })
      if (!o.esquema) nuevo.tabla = { rows: [], extraCols: [] }
      if (!o.condiciones) nuevo.condiciones = { temp: '', time: '', extras: [] }
      nuevo.fecha = todayISO()
      delete nuevo.origen
      delete nuevo.cierre
      delete nuevo.reaperturas
      data = { runs: [nuevo], activeRunId: nuevo.id }
    } else if (DOC_TABS[t.tab_type]) {
      const quiere = o[DOC_TABS[t.tab_type]]
      if (t.tab_type === 'notes' && !notasHechas) {
        // La nota «Basada en…» va al principio de las Notas (se copien o no las de antes)
        const previo = quiere ? String(t.data?.text || '') : ''
        data = { ...(quiere ? clone(t.data) : {}), text: previo ? `${nota}\n\n${previo}` : nota }
        notasHechas = true
      } else if (quiere) data = clone(t.data)
      else continue
    } else if (t.tab_type === 'characterization') {
      if (!o.caracterizacion) continue
      data = clone(t.data)
    } else if (o.adjuntos && tieneAdjuntos(t.data)) {
      data = rehacerRutas(clone(t.data), src.id, id)
    } else continue
    if (!o.adjuntos) data = quitarAdjuntos(data)
    page.tabs.push({ id: crypto.randomUUID(), frag_idx: t.frag_idx, tab_type: t.tab_type, tab_order: t.tab_order ?? page.tabs.length, data, deleted_at: null, created_at: now })
  }
  if (!notasHechas) {
    page.tabs.push({ id: crypto.randomUUID(), frag_idx: -1, tab_type: 'notes', tab_order: page.tabs.length, data: { text: nota }, deleted_at: null, created_at: now })
  }

  if (o.adjuntos) {
    const from = path.join(adjuntosDir, safeSegment(src.id))
    const to = path.join(adjuntosDir, safeSegment(id))
    await fsp.cp(from, to, { recursive: true }).catch(e => { if (e.code !== 'ENOENT') throw e })
  }

  state.pages.set(id, page)
  page.tabs.forEach(t => tabIndex.set(t.id, id))
  await save.page(page)
  return page
}
