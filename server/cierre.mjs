/**
 * Cerrar y firmar una ejecución.
 *
 * Una ejecución cerrada lleva `cierre: { fecha, usuario, nombre, hash }`, donde `hash` es el
 * SHA-256 de su contenido (tabla, condiciones, resultados, notas…) junto con la página, la
 * fecha y quién la cerró. Mientras esté cerrada NADIE puede cambiarla: este módulo lo comprueba
 * en todos los caminos que tocan pestañas. Para cambiarla hay que reabrirla con un motivo,
 * que queda en `reaperturas` (y en el historial).
 */
import crypto from 'node:crypto'
import { httpError } from './auth.mjs'

/** JSON con las claves ordenadas (la huella no depende del orden en que se guardaron) */
export function stable(v) {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`
  if (v && typeof v === 'object') {
    return `{${Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`
  }
  return JSON.stringify(v ?? null)
}

/** Lo que firma la huella: la ejecución sin su cierre ni sus reaperturas */
export function contenidoFirmado(run) {
  const { cierre: _c, reaperturas: _r, ...resto } = run || {}
  return resto
}

export function huella(pageId, run, { fecha, usuario }) {
  const texto = stable({ pagina: pageId, ejecucion: contenidoFirmado(run), fecha, usuario })
  return crypto.createHash('sha256').update(texto, 'utf8').digest('hex')
}

export function verificar(pageId, run) {
  if (!run?.cierre) return false
  return huella(pageId, run, run.cierre) === run.cierre.hash
}

const runsDe = (tab) => (Array.isArray(tab?.data?.runs) ? tab.data.runs : [])

/** Ejecuciones cerradas de una lista de pestañas: id → { run, tab } */
export function cerradas(tabs) {
  const out = new Map()
  for (const t of tabs || []) for (const r of runsDe(t)) if (r.cierre) out.set(r.id, { run: r, tab: t })
  return out
}

const nombreRun = (r) => r.nombre || r.batch || 'sin nombre'
const bloqueada = (r) => httpError(409, `La ejecución ${nombreRun(r)} está cerrada y firmada: no se puede cambiar. Si hace falta, reábrela (con un motivo).`)

/**
 * Comprueba que pasar de `antes` a `despues` (las pestañas de una página) no toca ninguna
 * ejecución cerrada: siguen existiendo, en una pestaña no borrada, idénticas (cierre incluido).
 * Tampoco se puede cerrar ni reabrir por aquí (solo con /cerrar y /reabrir).
 */
export function comprobarCerradas(antes, despues) {
  const a = cerradas(antes), d = cerradas(despues)
  for (const [id, { run, tab }] of a) {
    const ahora = d.get(id)
    if (!ahora) throw bloqueada(run)
    if (!tab.deleted_at && ahora.tab.deleted_at) throw bloqueada(run)
    if (stable(ahora.run) !== stable(run)) throw bloqueada(run)
  }
  for (const [id, { run }] of d) {
    if (!a.has(id)) throw httpError(409, `Para cerrar la ejecución ${nombreRun(run)} usa «Cerrar y firmar».`)
  }
}

/** Una página con ejecuciones cerradas no se puede borrar del todo */
export function comprobarBorrable(page) {
  const c = cerradas(page?.tabs)
  if (c.size) {
    const r = c.values().next().value.run
    throw httpError(409, `La página «${page.title || 'Sin título'}» tiene ejecuciones cerradas y firmadas (${nombreRun(r)}): no se puede borrar del todo. Puede quedarse en la Papelera.`)
  }
}

export function buscarEjecucion(page, runId) {
  for (const t of page.tabs || []) {
    if (t.deleted_at) continue
    const r = runsDe(t).find(x => x.id === runId && !x.deleted_at)
    if (r) return { tab: t, run: r }
  }
  return null
}

/** Cierra (muta la página): devuelve el cierre */
export function cerrar(page, runId, user, ahora = new Date().toISOString()) {
  const found = buscarEjecucion(page, runId)
  if (!found) throw httpError(404, 'Esa ejecución no existe.')
  if (found.run.cierre) throw httpError(409, 'Esa ejecución ya está cerrada.')
  const base = { fecha: ahora, usuario: user.id }
  found.run.cierre = { ...base, nombre: user.perfil?.full_name || user.full_name || user.email || '', hash: huella(page.id, found.run, base) }
  return found.run.cierre
}

/** Reabre con un motivo (muta la página): el cierre anterior se guarda en `reaperturas` */
export function reabrir(page, runId, user, motivo, ahora = new Date().toISOString()) {
  const texto = String(motivo || '').trim()
  if (texto.length < 3) throw httpError(400, 'Escribe el motivo para reabrir la ejecución.')
  const found = buscarEjecucion(page, runId)
  if (!found) throw httpError(404, 'Esa ejecución no existe.')
  const { run } = found
  if (!run.cierre) throw httpError(409, 'Esa ejecución no está cerrada.')
  run.reaperturas = [...(run.reaperturas || []), { fecha: ahora, usuario: user.id, nombre: user.perfil?.full_name || user.full_name || user.email || '', motivo: texto.slice(0, 2000), cierre: run.cierre }]
  delete run.cierre
  return run.reaperturas.at(-1)
}
