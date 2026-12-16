/**
 * «Ejecuciones» de una reacción.
 *
 * El JSON de la pestaña «Datos de reacción» (type 'reaction-data' o 'table') pasa de
 *   { entries: [{ id, name, rows, extraCols, batchId, conditions }] }
 * a
 *   { runs: [{ id, batch, fecha, nombre, tabla: { rows, extraCols }, condiciones,
 *              rendimiento, obtenido, notas, origen?, deleted_at? }],
 *     activeRunId, legacy_backup? }
 *
 * `legacy_backup` guarda el JSON antiguo tal cual (no se pierde nada).
 * Todos los que leían `data.entries` usan ahora getRuns / getRunEntries / getActiveRun,
 * que entienden los dos formatos (las páginas sin migrar siguen funcionando).
 */
import { getEntryStats } from './reactionStats.js'
import { tr, trf } from '../i18n.js'

const pad = (n) => String(n).padStart(2, '0')
export function todayISO() {
  const d = new Date()
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** «2026-12-07» → «07/12/2026» */
export function fmtFecha(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '')
  return m ? `${m[3]}/${m[2]}/${m[1]}` : (iso || '—')
}

const emptyConditions = () => ({ temp: '', time: '', extras: [] })

/** Ejecución → forma «entrada» que entiende la tabla de estequiometría */
export function runToEntry(run) {
  return {
    id: run.id,
    name: run.nombre || run.batch || tr("Run"),
    rows: run.tabla?.rows || [],
    extraCols: run.tabla?.extraCols || [],
    collapsed: false,
    batchId: run.batch || '',
    conditions: run.condiciones || emptyConditions(),
  }
}

/** Recalcula los campos derivados (rendimiento en %, obtenido en mg) */
export function withStats(run) {
  const s = getEntryStats(runToEntry(run))
  return { ...run, rendimiento: s.yieldPct, obtenido: s.obtainedMg }
}

/** Aplica a una ejecución lo editado en la tabla (forma «entrada») */
export function applyEntryToRun(run, entry) {
  return withStats({
    ...run,
    tabla: { rows: entry.rows || [], extraCols: entry.extraCols || [] },
    condiciones: entry.conditions || emptyConditions(),
  })
}

function entryToRun(entry, batch) {
  return withStats({
    id: entry.id || crypto.randomUUID(),
    batch: batch || '',
    fecha: entry.fecha || '',
    nombre: '',
    tabla: { rows: entry.rows || [], extraCols: entry.extraCols || [] },
    condiciones: entry.conditions || emptyConditions(),
    rendimiento: null,
    obtenido: null,
    notas: entry.notas || '',
  })
}

/**
 * Convierte el formato antiguo en ejecuciones. La tabla principal (entrada 1) es la
 * ejecución 1 y conserva el batch de la página; cada entrada más, una ejecución más
 * (con su batch si lo tenía). Si ya hay `runs`, devuelve los datos tal cual.
 */
export function migrateToRuns(data, { pageBatch = '', fallbackId = null } = {}) {
  if (Array.isArray(data?.runs)) return data
  const d = data || {}
  let entries = Array.isArray(d.entries) ? d.entries : null
  if (!entries) {
    entries = [{ id: fallbackId, rows: d.rows || [], extraCols: d.extraCols || [], conditions: d.conditions }]
  }
  const runs = entries.map((e, i) => entryToRun(
    { ...e, id: e.id || (i === 0 ? fallbackId : null) },
    i === 0 ? (pageBatch || e.batchId || '') : (e.batchId || ''),
  ))
  // Si la entrada 1 tenía otro nombre/batch (p. ej. «SV-001a») se guarda como nombre
  if (entries[0]?.batchId && pageBatch && entries[0].batchId !== pageBatch) runs[0].nombre = entries[0].batchId
  const hadContent = Array.isArray(d.entries) || Array.isArray(d.rows)
  const out = { ...d, runs, activeRunId: runs[0]?.id || null }
  delete out.entries
  delete out.rows
  delete out.extraCols
  if (hadContent) out.legacy_backup = JSON.parse(JSON.stringify(d))
  return out
}

export function getRuns(data) {
  if (!data) return []
  const all = Array.isArray(data.runs) ? data.runs : (data.entries || data.rows ? migrateToRuns(data).runs : [])
  return all.filter(r => !r.deleted_at)
}

/** Las ejecuciones en forma «entrada» (compatibilidad con el código antiguo) */
export function getRunEntries(data) {
  return getRuns(data).map(runToEntry)
}

/** La ejecución que se está viendo (o la primera) */
export function getActiveRun(data) {
  const runs = getRuns(data)
  return runs.find(r => r.id === data?.activeRunId) || runs[0] || null
}

/** La de mayor rendimiento (null si ninguna tiene rendimiento) */
export function getBestRun(runs) {
  let best = null
  runs.forEach(r => {
    const y = r.rendimiento
    if (Number.isFinite(y) && (!best || y > best.rendimiento)) best = r
  })
  return best
}

/**
 * Procedimiento de UNA ejecución. La pestaña Procedimiento guarda
 * `porEjecucion: { [runId]: texto }` además del texto general (`text`).
 * Si no hay, vale `run.notas` (formato antiguo). Nunca se usa el de otra ejecución.
 */
export function runProcedure(procData, run) {
  const own = procData?.porEjecucion?.[run?.id]
  if (typeof own === 'string' && own.trim()) return own
  return run?.notas || ''
}

/** Etiqueta de la ejecución: nombre, batch o «Ejecución N» */
export function runLabel(run, index) {
  return run?.nombre || run?.batch || trf("Run {n}", { n: index + 1 })
}

/** Copia de una ejecución para «Repetir reacción»: misma tabla y condiciones, sin resultado */
export function cloneRunForRepeat(src, { batch, newRowId }) {
  const rows = (src.tabla?.rows || []).map(r => ({
    ...r,
    id: newRowId(),
    srcRowId: r.id,
    rootRowId: r.rootRowId || r.id,
    extra: { ...(r.extra || {}) },
    ...(r.role === 'producto' ? { obtained: '' } : {}),
  }))
  return {
    id: crypto.randomUUID(),
    batch: batch || '',
    fecha: todayISO(),
    nombre: '',
    tabla: { rows, extraCols: [...(src.tabla?.extraCols || [])] },
    condiciones: JSON.parse(JSON.stringify(src.condiciones || emptyConditions())),
    rendimiento: null,
    obtenido: null,
    notas: '',
    origen: src.id,
  }
}

const ROLE_ALIASES = {
  catalizador: ['catalizador', 'catalyst'],
  ligando: ['ligando', 'ligand'],
  base: ['base'],
  disolvente: ['disolvente', 'solvent'],
}

const namesWithRole = (run, role) => (run.tabla?.rows || [])
  .filter(r => ROLE_ALIASES[role].includes(r.role))
  .map(r => r.name || r.cas || '?')
  .join(', ')

/** Valores de una fila de «Comparar ejecuciones» (texto ya formateado, salvo números) */
export function compareValues(run) {
  const c = run.condiciones || {}
  const s = getEntryStats(runToEntry(run))
  return {
    catalizador: namesWithRole(run, 'catalizador'),
    ligando: namesWithRole(run, 'ligando'),
    base: namesWithRole(run, 'base'),
    disolvente: namesWithRole(run, 'disolvente'),
    temp: c.temp || '',
    time: c.time || '',
    escala: s.scaleMmol,
    rendimiento: s.yieldPct,
  }
}

/** Datos en formato «ejecuciones» (migra al vuelo si hace falta) */
export function ensureRunsData(data, pageBatch = '') {
  return Array.isArray(data?.runs) ? data : migrateToRuns(data || {}, { pageBatch })
}

/** «Repetir reacción» sobre los datos de la pestaña: copia la ejecución activa y la activa */
/**
 * Ejecuciones ordenadas por fecha (la más antigua primero), con su posición original
 * (para «Ejecución 2» y para la primera, que lleva el batch de la página). Con la misma
 * fecha: el orden de siempre.
 */
export function runsByDate(runs) {
  // Sin fecha: la de la anterior (así se queda junto a ella y el orden es siempre el mismo)
  let prev = ''
  return (runs || []).map((run, index) => ({ run, index, key: (prev = String(run.fecha || '') || prev) }))
    .sort((a, b) => (a.key !== b.key ? (a.key < b.key ? -1 : 1) : a.index - b.index))
    .map(({ run, index }) => ({ run, index }))
}

export function repeatActiveRun(data, { batch, pageBatch = '' }) {
  const d = ensureRunsData(data, pageBatch)
  const src = getActiveRun(d)
  if (!src) return d
  const newRun = cloneRunForRepeat(src, { batch, newRowId: () => `row-${crypto.randomUUID()}` })
  return { ...d, runs: [...d.runs, newRun], activeRunId: newRun.id }
}

const MODE_TAG = { batch: 'batch', flow: 'flujo', photo: 'fotoquímica', electro: 'electroquímica' }

/**
 * Etiquetas sacadas de la ejecución activa: tipo de condiciones, catalizador,
 * ligando, base y disolvente (máx. 6, en minúsculas, sin repetir).
 * Las que el usuario quitó se guardan en `autoTagsOff` y no vuelven.
 */
export function autoTagsFor(data) {
  const run = getActiveRun(data)
  if (!run) return []
  const out = []
  const push = (t) => {
    const s = String(t || '').trim().toLowerCase()
    if (s && !out.includes(s)) out.push(s)
  }
  const mode = run.condiciones?.mode
  if (mode && MODE_TAG[mode]) push(MODE_TAG[mode])
  ;['catalizador', 'ligando', 'base', 'disolvente'].forEach(role => {
    ;(run.tabla?.rows || [])
      .filter(r => ROLE_ALIASES[role].includes(r.role) && r.name)
      .forEach(r => push(r.name))
  })
  const off = new Set((data?.autoTagsOff || []).map(t => t.toLowerCase()))
  return out.filter(t => !off.has(t)).slice(0, 6)
}
