import { tr } from '../i18n.js'
import { ROLE_LABELS } from './pageReport.js'
/**
 * Pestaña Optimización «a la carta». Módulo puro: sin React.
 *
 * Datos de la pestaña (version 2):
 *   { version: 2, source: 'this' | 'multi' | 'scratch',
 *     refs: [{ pageId, runId }],              // ejecuciones ENLAZADAS (se leen en vivo)
 *     manualRows: [{ id, label, values: { [colKey]: texto }, yield }],
 *     manualColumns: [{ key, label }],         // variables definidas a mano (modo «desde cero» y filas manuales)
 *     showAll: false, xKey: null }
 * Las pestañas antiguas (sin version) se leen como «esta reacción, todas las ejecuciones»
 * y conservan sus filas y columnas manuales (columns / entries) tal cual.
 */
import { computeMmol, toMg } from './reactionStats.js'
import { getRuns, runToEntry, getBestRun } from './runs.js'
import { getEntryStats } from './reactionStats.js'

const ROLE = {
  catalizador: ['catalizador', 'catalyst'], ligando: ['ligando', 'ligand'], base: ['base'],
  disolvente: ['disolvente', 'solvent'], aditivo: ['aditivo', 'additive'], acido: ['acido', 'acid'],
}
const namesOf = (rows, role) => rows.filter(r => ROLE[role].includes(r.role)).map(r => r.name || r.cas || '?').join(', ')
const num = (v) => { const x = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(x) ? x : null }

/** Volumen de disolvente (mL) de una tabla */
function solventMl(rows) {
  let total = 0, any = false
  for (const r of rows) {
    if (!ROLE.disolvente.includes(r.role)) continue
    const a = num(r.amount)
    let ml = null
    if (a !== null && r.unit === 'mL') ml = a
    else if (a !== null && r.unit === 'µL') ml = a / 1000
    else if (num(r.solventVol) !== null) ml = num(r.solventVol)
    else { const mg = toMg(r), d = num(r.density); if (mg !== null && d) ml = mg / d / 1000 }
    if (ml !== null) { total += ml; any = true }
  }
  return any ? total : null
}

/** Variables de una ejecución: { [key]: valor } y sus etiquetas/tipos */
export function runVariables(run) {
  const e = runToEntry(run)
  const rows = e.rows || []
  const c = e.conditions || {}
  const stats = getEntryStats(e)
  const lim = stats.scaleMmol
  const vol = solventMl(rows)
  const out = {
    catalizador: namesOf(rows, 'catalizador'),
    ligando: namesOf(rows, 'ligando'),
    base: namesOf(rows, 'base'),
    disolvente: namesOf(rows, 'disolvente'),
    aditivo: namesOf(rows, 'aditivo'),
    temp: num(c.temp),
    time: num(c.time),
    escala: lim,
    conc: lim && vol ? lim / vol : null,
  }
  // Equivalentes de cada reactivo (no limitante, no producto, no disolvente), por rol y
  // NUMERADOS en el orden de la tabla: eq:aditivo:1, eq:aditivo:2… Así, al cambiar XPhos por
  // SPhos sigue siendo la misma columna, y dos aditivos no se pisan.
  const perRole = {}
  rows.forEach(r => {
    if (r.isLimiting || r.role === 'producto' || ROLE.disolvente.includes(r.role) || !lim) return
    const m = computeMmol(r)
    if (m === null) return
    const role = Object.keys(ROLE).find(k => ROLE[k].includes(r.role)) || (['reactivo', 'reactant'].includes(r.role) ? 'reactivo' : null)
    let key
    if (role) {
      perRole[role] = (perRole[role] || 0) + 1
      key = `eq:${role}:${perRole[role]}`
    } else key = `eq:${(r.name || r.cas || 'reactivo').toLowerCase()}`
    out[key] = Math.round((m / lim) * 100) / 100
  })
  return { values: out, yield: stats.yieldPct }
}

const BASE_COLUMNS = [
  { key: 'catalizador', label: 'Catalyst', type: 'text' },
  { key: 'ligando', label: 'Ligand', type: 'text' },
  { key: 'base', label: 'Base', type: 'text' },
  { key: 'disolvente', label: 'Solvent', type: 'text' },
  { key: 'aditivo', label: 'Additive', type: 'text' },
  { key: 'temp', label: 'T (°C)', type: 'num' },
  { key: 'time', label: 't (h)', type: 'num' },
  { key: 'escala', label: 'Scale (mmol)', type: 'num' },
  { key: 'conc', label: 'Conc. (M)', type: 'num' },
]

/** Resumen corto de las condiciones de una ejecución (para el selector) */
export function runSummary(run) {
  const { values } = runVariables(run)
  return [values.catalizador, values.ligando, values.base, values.disolvente,
    values.temp !== null ? `${values.temp} °C` : '', values.time !== null ? `${values.time} h` : '']
    .filter(Boolean).join(' · ')
}

/** Reacciones con ejecuciones: [{ pageId, title, project, runs }] */
export function reactionsWithRuns(pages, getTabsForFrag) {
  const out = []
  const walk = (nodes, project) => nodes.forEach(n => {
    const tab = (getTabsForFrag(n.id, -1) || []).find(t => t.type === 'reaction-data' || t.type === 'table')
    const runs = tab?.data ? getRuns(tab.data) : []
    if (runs.length) out.push({ pageId: n.id, title: n.title || tr("Untitled"), project: project || n.title || tr("No project"), runs, tabId: tab.id })
    walk(n.children || [], project || n.title)
  })
  walk(pages, null)
  return out
}

/** Datos normalizados de la pestaña (las antiguas → «esta reacción, todas las ejecuciones») */
export function normalizeOptData(data, pageId) {
  const d = data || {}
  if (d.version === 2) return d
  // La antigua tenía una columna «ee (%)» fija: se conserva como ee de cada fila
  const hasEe = (d.entries || []).some(e => String(e.ee ?? '').trim())
  return {
    version: 2, legacy: true, source: 'this', allRuns: true, refs: [], pageId,
    manualRows: (d.entries || []).map((e, i) => ({
      id: e.id || `legacy-${i}`, label: String(i + 1),
      values: Object.fromEntries((d.columns || []).map(c => [c.id, e.cells?.[c.id] ?? ''])),
      yield: e.yield ?? '',
      ee: e.ee ?? '',
    })),
    manualColumns: (d.columns || []).map(c => ({ key: c.id, label: c.label })),
    showEe: hasEe,
    showAll: false, xKey: null,
  }
}

/**
 * Filas de la tabla: ejecuciones enlazadas (resueltas en vivo) + filas manuales.
 * Devuelve { rows, columns, varying, best } con:
 *   rows: [{ key, label, reaction, pageId, runId, manual, values, yield }]
 */
export function buildOptTable(d, { pageId, pages, getTabsForFrag, isTabsReady = null }) {
  const reactions = reactionsWithRuns(pages, getTabsForFrag)
  const byPage = new Map(reactions.map(r => [r.pageId, r]))
  const refs = d.allRuns
    ? (byPage.get(d.pageId || pageId)?.runs || []).map(r => ({ pageId: d.pageId || pageId, runId: r.id }))
    : (d.refs || [])
  const multi = new Set(refs.map(r => r.pageId)).size > 1

  const rows = []
  refs.forEach(ref => {
    const rx = byPage.get(ref.pageId)
    const run = rx?.runs.find(r => r.id === ref.runId)
    // Si las pestañas de esa reacción aún no se han cargado, no es que no exista
    if (!run && isTabsReady && !isTabsReady(ref.pageId)) { rows.push({ key: `${ref.pageId}:${ref.runId}`, label: tr("Loading…"), reaction: rx?.title || '', pageId: ref.pageId, runId: ref.runId, pending: true, missing: false, values: {}, yield: null }); return }
    if (!run) { rows.push({ key: `${ref.pageId}:${ref.runId}`, label: tr("(deleted run)"), reaction: rx?.title || '', pageId: ref.pageId, runId: ref.runId, missing: true, values: {}, yield: null }); return }
    const v = runVariables(run)
    const key = `${ref.pageId}:${ref.runId}`
    rows.push({ key, label: run.nombre || run.batch || tr("Run"), reaction: multi ? rx.title : '', pageId: ref.pageId, runId: run.id, values: v.values, yield: v.yield, ee: num(d.eeByRef?.[key]) })
  })
  ;(d.manualRows || []).forEach(m => {
    rows.push({ key: `manual:${m.id}`, id: m.id, label: m.label || 'manual', manual: true, values: m.values || {}, yield: num(m.yield), ee: num(m.ee) })
  })

  // Columnas: las fijas + equivalentes que aparezcan + las definidas a mano
  const eqKeys = [...new Set(rows.flatMap(r => Object.keys(r.values).filter(k => k.startsWith('eq:'))))]
  const columns = [
    ...BASE_COLUMNS.map(c => ({ ...c, label: tr(c.label) })),
    ...eqKeys.sort().map(k => {
      // «eq aditivo» si solo hay uno de ese rol; «eq aditivo 1», «eq aditivo 2» si hay más
      const m = /^eq:([^:]+):(\d+)$/.exec(k)
      const role = (r) => (ROLE_LABELS[r] ? tr(ROLE_LABELS[r]).toLowerCase() : r)
      if (!m) return { key: k, label: `eq ${role(k.slice(3))}`, type: 'num' }
      const several = eqKeys.includes(`eq:${m[1]}:2`)
      return { key: k, label: several ? `eq ${role(m[1])} ${m[2]}` : `eq ${role(m[1])}`, type: 'num' }
    }),
    ...(d.manualColumns || []).map(c => ({ key: c.key, label: c.label, type: 'auto', manual: true })),
  ]
  // ¿Qué cambia entre las filas? (solo cuenta si al menos una fila tiene valor)
  const norm = (v) => (v === null || v === undefined ? '' : String(v).trim().toLowerCase())
  const varying = new Set(columns.filter(c => {
    const vals = rows.filter(r => !r.missing).map(r => norm(r.values[c.key]))
    if (!vals.some(Boolean)) return false
    return c.manual || new Set(vals).size > 1
  }).map(c => c.key))
  // Tipo de las columnas manuales: numérica si todos sus valores son números
  columns.forEach(c => {
    if (c.type !== 'auto') return
    const vals = rows.map(r => r.values[c.key]).filter(v => String(v ?? '').trim())
    c.type = vals.length && vals.every(v => num(v) !== null) ? 'num' : 'text'
  })

  // Mejor: por rendimiento (por defecto) o por ee. Si hay EMPATE, todos los empatados son «mejor».
  const by = d.bestBy === 'ee' ? 'ee' : 'yield'
  const vals = rows.filter(r => !r.missing && Number.isFinite(r[by])).map(r => r[by])
  const top = vals.length ? Math.max(...vals) : null
  const bestKeys = new Set(top === null ? [] : rows.filter(r => !r.missing && Number.isFinite(r[by]) && Math.abs(r[by] - top) < 1e-9).map(r => r.key))
  const best = rows.find(r => bestKeys.has(r.key)) || null
  return { rows, columns, varying, best, bestKeys, bestBy: by, multi }
}

export { getBestRun }
