import OCL from 'openchemlib'
import { parseCanvas } from './chemistry.js'
import { getRunEntries, getRuns } from './runs.js'
import { tr } from '../i18n.js'

export function canonicalSmiles(smiles) {
  if (!smiles) return ''
  try {
    const mol = OCL.Molecule.fromSmiles(smiles)
    return mol.toSmiles()
  } catch {
    return smiles
  }
}

function flattenPages(pages, acc = []) {
  for (const p of pages) {
    acc.push(p)
    if (p.children?.length) flattenPages(p.children, acc)
  }
  return acc
}

/**
 * Busca en qué reacciones (de qué páginas) aparece un producto dado.
 * targetSmiles: SMILES del producto seleccionado.
 * Devuelve [{ pageId, pageTitle, fragIdx, label, yieldPct }]
 */
export function findProductOccurrences({ targetSmiles, pages, getCanvas, getTabsForFrag }) {
  const target = canonicalSmiles(targetSmiles)
  if (!target) return []

  const results = []
  const allPages = flattenPages(pages)

  for (const page of allPages) {
    const molfile = getCanvas(page.id)
    if (!molfile) continue
    const { fragments, isReaction, nReactants = 0 } = parseCanvas(molfile)

    fragments.forEach((frag, idx) => {
      const isProduct = isReaction && idx >= nReactants
      if (!isProduct) return
      if (canonicalSmiles(frag.smiles) !== target) return

      const yieldPct = findYieldForProduct(page.id, frag.smiles, getTabsForFrag)

      results.push({
        pageId: page.id,
        pageTitle: page.title || tr("Untitled"),
        fragIdx: idx,
        label: frag.label,
        yieldPct
      })
    })
  }

  // Las entradas del Scope con esta molécula, con su rendimiento
  if (getTabsForFrag) {
    for (const page of allPages) {
      for (const tab of getTabsForFrag(page.id, -1) || []) {
        if (tab.type !== 'scope') continue
        for (const e of tab.data?.entries || []) {
          if (!e?.smiles || canonicalSmiles(e.smiles) !== target) continue
          const y = parseFloat(String(e.yield ?? '').replace(',', '.'))
          const already = results.find(r => r.pageId === page.id && r.label === e.label)
          if (already) { if (already.yieldPct === null && Number.isFinite(y)) already.yieldPct = y; continue }
          results.push({ pageId: page.id, pageTitle: `${page.title || tr("Untitled")} · Scope ${e.label || ''}`.trim(), fragIdx: -1, label: e.label || '', yieldPct: Number.isFinite(y) ? y : null, scope: true })
        }
      }
    }
  }

  return results
}

function findYieldForProduct(pageId, productSmiles, getTabsForFrag) {
  if (!getTabsForFrag) return null
  const tabs = getTabsForFrag(pageId, -1) || []
  for (const tab of tabs) {
    if (tab.type !== 'table' && tab.type !== 'reaction-data') continue
    // Soporta estructura nueva (entries[]) y la antigua (rows directos)
    const allEntries = getRunEntries(tab.data)

    let best = null
    // El rendimiento ya calculado de cada ejecución (si la reacción tiene un solo producto)
    const runs = getRuns(tab.data)
    const target = canonicalSmiles(productSmiles)
    allEntries.forEach((entry, i) => {
      const rows = entry.rows || []
      const prods = rows.filter(r => r.role === 'producto')
      const mine = prods.find(r => r.smiles && canonicalSmiles(r.smiles) === target)
      const y = runs[i]?.rendimiento
      if (Number.isFinite(y) && (mine || prods.length <= 1) && (best === null || y > best)) best = y
    })
    for (const entry of allEntries) {
      const rows = entry.rows || []
      const limRow = rows.find(r => r.isLimiting)
      if (!limRow) continue
      // El producto por su SMILES o, si la fila no lo tiene, el único producto de la tabla
      const prods = rows.filter(r => r.role === 'producto')
      const prodRow = prods.find(r => r.smiles && canonicalSmiles(r.smiles) === canonicalSmiles(productSmiles))
        || (prods.length === 1 && !prods[0].smiles ? prods[0] : null)
      if (!prodRow) continue

      const limMmol = computeMmol(limRow)
      const obtMmol = computeObtained(prodRow)
      if (limMmol && obtMmol) {
        const y = (obtMmol / limMmol) * 100
        if (best === null || y > best) best = y
      }
    }
    if (best !== null) return best
  }
  return null
}

function computeMmol(row) {
  const mw = parseFloat(row.mw)
  const amt = parseFloat(row.amount)
  if (!Number.isFinite(amt)) return null
  if (row.unit === 'mmol') return amt
  if (!Number.isFinite(mw) || mw <= 0) return null
  if (row.unit === 'mg') return amt / mw
  if (row.unit === 'g')  return (amt * 1000) / mw
  return null
}

function computeObtained(row) {
  const mw = parseFloat(row.mw)
  const amt = parseFloat(row.obtained)
  if (!Number.isFinite(amt)) return null
  if (row.obtainedUnit === 'mmol') return amt
  if (!Number.isFinite(mw) || mw <= 0) return null
  if (row.obtainedUnit === 'mg') return amt / mw
  if (row.obtainedUnit === 'g')  return (amt * 1000) / mw
  return null
}