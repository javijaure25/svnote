/**
 * Buscador de moléculas. Módulo PURO: lo usan el Buscador y la prueba.
 *
 * Busca en:
 *   - las reacciones (moléculas del esquema), con el nombre de la tabla de reactivos si lo hay;
 *   - el Scope de cada reacción (sus entradas, con su SMILES);
 *   - el inventario del laboratorio;
 *   - los esquemas de los demás (solo lectura), si se pasan.
 * Por nombre (el de la tabla, el de PubChem, el IUPAC y el de inventario; sin mayúsculas ni tildes), por fórmula («C4H9NO», sin importar
 * el orden de los elementos), por SMILES, exacta o por subestructura («C1COCCN1»).
 */
import OCL from 'openchemlib'
import { parseCanvas } from './chemistry.js'
import { getRuns } from './runs.js'
import { isSubstructure } from './structureSearch.js'
import { looksLikeFormula, sameFormula } from './formula.js'
import { canonicalKey } from './fragTabs.js'
import { tr } from '../i18n.js'
import { matchTableNames, normalizeName, displayName } from './compoundNames.js'

const formulaCache = new Map()
export function formulaOf(smiles) {
  const s = String(smiles || '')
  if (!s) return ''
  if (!formulaCache.has(s)) {
    let f
    try { f = OCL.Molecule.fromSmiles(s).getMolecularFormula().formula } catch { f = '' }
    formulaCache.set(s, f)
  }
  return formulaCache.get(s)
}

/**
 * Lista de compuestos donde buscar.
 *   pages: [{ id, title }] (planas) · canvases: { id: molfile }
 *   tabs: [{ page_id, frag_idx, tab_type, data, deleted_at }] · inventory: [{ smiles, name }]
 *   lab: { pages, canvases, personName } (opcional)
 *   compoundData: [{ canonical_smiles, names: { pubchem, iupac } }] (nombres de PubChem guardados)
 * Cada compuesto lleva `name` (el que se enseña, igual que en los chips) y `names` (todos).
 */
export function buildCompounds({ pages = [], canvases = {}, tabs = [], inventory = [], lab = null, compoundData = [] }) {
  const out = []
  const seen = new Set()
  const add = (c) => {
    const cs = canonicalKey(c.smiles)
    const key = `${cs || c.name}::${c.pageId}::${c.fragIdx ?? ''}::${c.source}::${c.scopeEntryId || ''}`
    if (seen.has(key)) return
    seen.add(key)
    const pc = (cs && pcNames.get(cs)) || {}
    const name = c.source === 'canvas' || c.source === 'lab' ? displayName({ table: c.name, pubchem: pc.pubchem }) : c.name
    const names = [...new Set([c.name, ...(c.alias || []), pc.pubchem, pc.iupac].filter(Boolean))]
    const rest = { ...c }
    delete rest.alias
    out.push({ ...rest, name, names, cs, formula: formulaOf(c.smiles) })
  }
  const pcNames = new Map()
  for (const r of compoundData || []) {
    const cs = canonicalKey(r?.canonical_smiles)
    if (cs && r.names) pcNames.set(cs, r.names)
  }
  const tabsOf = new Map()
  for (const t of tabs) {
    if (t.deleted_at) continue
    ;(tabsOf.get(t.page_id) || tabsOf.set(t.page_id, []).get(t.page_id)).push(t)
  }

  for (const page of pages) {
    const title = page.title || tr('Untitled')
    const ptabs = tabsOf.get(page.id) || []
    const rxn = ptabs.find(t => t.frag_idx === -1 && (t.tab_type === 'reaction-data' || t.tab_type === 'table'))
    const runs = rxn?.data ? getRuns(rxn.data) : []
    let parsed
    try { parsed = parseCanvas(canvases[page.id] || '') } catch { parsed = { fragments: [] } }
    const frags = parsed.fragments || []
    // El mismo nombre que en los chips; también valen los de las otras ejecuciones
    const porEjecucion = runs.map(r => matchTableNames({ fragments: frags, rowsList: [r?.tabla?.rows || []] }))
    const nombres = matchTableNames({ fragments: frags, rowsList: runs.map(r => r?.tabla?.rows || []) })
    frags.forEach((f, i) => {
      if (!f.smiles) return
      add({ smiles: f.smiles, name: nombres[i] || '', alias: porEjecucion.map(n => n[i]), pageId: page.id, pageTitle: title, source: 'canvas', fragIdx: f.idx ?? i, kind: f.kind })
    })
    for (const t of ptabs.filter(t => t.tab_type === 'scope')) {
      for (const e of t.data?.entries || []) {
        if (!e?.smiles) continue
        add({ smiles: e.smiles, name: [e.name, e.label, e.conditions].filter(Boolean).join(' · '), pageId: page.id, pageTitle: title, source: 'scope', fragIdx: t.frag_idx, scopeEntryId: e.id })
      }
    }
  }

  if (lab) {
    for (const p of lab.pages || []) {
      let frags
      try { frags = parseCanvas(lab.canvases?.[p.id] || '').fragments } catch { frags = [] }
      const who = lab.personName ? lab.personName(p.autor) : ''
      frags.forEach((f, i) => {
        if (!f.smiles) return
        add({ smiles: f.smiles, name: '', pageId: `__lab__::${p.id}`, pageTitle: `${p.title || '—'}${who ? ` · ${who}` : ''}`, source: 'lab', fragIdx: f.idx ?? i })
      })
    }
  }

  for (const item of inventory || []) {
    if (!item?.smiles && !item?.name) continue
    add({ smiles: item.smiles || '', name: item.name || '', pageId: '__inventory__', pageTitle: tr('Inventory'), source: 'inventory', fragIdx: null })
  }
  return out
}

/**
 * Busca. mode: 'name' (nombre, fórmula o SMILES) · 'exact' · 'substructure'.
 * En 'exact' y 'substructure' vale la estructura dibujada o, si no hay, el SMILES escrito.
 */
export function searchCompounds(compounds, { query = '', mode = 'name', structureSmiles = '' } = {}) {
  const q = String(query || '').trim()
  const struct = String(structureSmiles || '').trim() || (mode !== 'name' ? q : '')
  if (mode === 'exact' || mode === 'substructure') {
    if (!struct) return []
    const cs = canonicalKey(struct)
    if (!cs) return []
    const exact = compounds.filter(c => c.cs && c.cs === cs)
    if (mode === 'exact') return exact
    const rest = compounds.filter(c => c.smiles && c.cs !== cs && isSubstructure(struct, c.smiles))
    return [...exact, ...rest]
  }
  if (!q) return []
  if (looksLikeFormula(q)) return compounds.filter(c => c.formula && sameFormula(c.formula, q))
  const ql = q.toLowerCase()
  const qn = normalizeName(q)
  const allNames = (c) => (c.names?.length ? c.names : [c.name]).filter(Boolean).map(normalizeName)
  const exactName = compounds.filter(c => allNames(c).some(n => n === qn))
  const partName = compounds.filter(c => !exactName.includes(c) && allNames(c).some(n => n.includes(qn)))
  const cs = canonicalKey(q)
  const bySmiles = compounds.filter(c => !exactName.includes(c) && !partName.includes(c) &&
    ((cs && c.cs === cs) || (c.smiles && c.smiles.toLowerCase().includes(ql))))
  return [...exactName, ...partName, ...bySmiles]
}
