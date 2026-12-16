/**
 * «Compuestos sintetizados» del inventario. Módulo PURO: lo usan la vista y la prueba.
 *
 * Son los PRODUCTOS de las reacciones (moléculas del esquema a la derecha de la flecha) y las
 * entradas del Scope. Sale de la misma lista que el Buscador (buildCompounds), así que los
 * nombres son los mismos en todas partes: el de la tabla, el de PubChem y el IUPAC.
 *
 * Una fila por lote: cada ejecución en la que se obtuvo el producto (con su batch); si ninguna
 * lo tiene apuntado, una fila con el batch de la página. Sin CAS (son compuestos propios).
 */
import OCL from 'openchemlib'
import { buildCompounds } from './moleculeSearch.js'
import { getRuns } from './runs.js'
import { canonicalKey } from './fragTabs.js'
import { normalizeName } from './compoundNames.js'

const mwCache = new Map()
export function mwOf(smiles) {
  const s = String(smiles || '')
  if (!s) return null
  if (!mwCache.has(s)) {
    let w
    try { w = OCL.Molecule.fromSmiles(s).getMolecularFormula().relativeWeight } catch { w = null }
    mwCache.set(s, Number.isFinite(w) ? w : null)
  }
  return mwCache.get(s)
}

const isProductRow = (r) => r?.role === 'producto' || r?.role === 'product'
const obtained = (r) => { const n = parseFloat(String(r?.obtained ?? '').replace(',', '.')); return Number.isFinite(n) && n > 0 }

/**
 *   pages: [{ id, title }] (planas) · canvases: { id: molfile } · tabs: [{ page_id, frag_idx, tab_type, data }]
 *   compoundData: nombres de PubChem guardados · batchOf(pageId) → batch de la página · author: nombre
 * Devuelve [{ id, batch, name, names, formula, mw, smiles, author, pageId, pageTitle, fragIdx, source }]
 */
export function buildSynthesized({ pages = [], canvases = {}, tabs = [], compoundData = [], batchOf = () => '', author = '' }) {
  const base = buildCompounds({ pages, canvases, tabs, compoundData })
  const live = tabs.filter(t => !t.deleted_at)
  const runsOf = (pageId) => {
    const t = live.find(x => x.page_id === pageId && x.frag_idx === -1 && (x.tab_type === 'reaction-data' || x.tab_type === 'table'))
    return t?.data ? getRuns(t.data) : []
  }
  const scopeEntry = (pageId, entryId) => {
    for (const t of live) {
      if (t.page_id !== pageId || t.tab_type !== 'scope') continue
      const e = (t.data?.entries || []).find(x => x.id === entryId)
      if (e) return e
    }
    return null
  }
  const out = []
  for (const c of base) {
    const common = {
      formula: c.formula || '', mw: mwOf(c.smiles), smiles: c.smiles || '', author,
      pageId: c.pageId, pageTitle: c.pageTitle, fragIdx: c.fragIdx, source: c.source,
    }
    if (c.source === 'canvas' && c.kind === 'Producto') {
      const nombres = new Set(c.names.map(normalizeName))
      const lotes = []
      runsOf(c.pageId).forEach((run, i) => {
        const prods = (run.tabla?.rows || []).filter(isProductRow)
        const row = prods.find(r => c.cs && canonicalKey(r.smiles) === c.cs)
          || prods.find(r => r.name && nombres.has(normalizeName(r.name)))
          || (prods.length === 1 ? prods[0] : null)
        if (row && obtained(row)) lotes.push({ batch: run.batch || (i === 0 ? batchOf(c.pageId) : '') || '', runId: run.id })
      })
      if (!lotes.length) lotes.push({ batch: batchOf(c.pageId) || '', runId: null })
      lotes.forEach((l, k) => out.push({ ...common, id: `rx::${c.pageId}::${c.fragIdx}::${l.runId || k}`, batch: l.batch, name: c.name || c.formula, names: c.names }))
    } else if (c.source === 'scope') {
      const e = scopeEntry(c.pageId, c.scopeEntryId) || {}
      const name = [e.label, e.name].filter(Boolean).join(' · ') || c.formula
      out.push({ ...common, id: `scope::${c.pageId}::${c.scopeEntryId}`, batch: batchOf(c.pageId) || '', name, names: [...new Set([...(c.names || []), e.label, e.name].filter(Boolean))], scopeEntryId: c.scopeEntryId })
    }
  }
  return out
}

/** ¿Coincide con el texto buscado? En cualquier nombre o sinónimo, sin mayúsculas ni tildes. */
export function matchesName(names, query) {
  const q = normalizeName(query)
  if (!q) return true
  return (names || []).some(n => normalizeName(n).includes(q))
}
