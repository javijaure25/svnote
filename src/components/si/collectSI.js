/**
 * Reúne en el navegador los datos de la SI: caracterización del compuesto por SMILES,
 * datos de la ficha del Scope, cantidades (tabla del producto o ejecución de la reacción),
 * nombres (PubChem si no hay) y estructuras en PNG.
 */
import OCL from 'openchemlib'
import { normalizeProduct } from '../../lib/si'
import { computeMmol, toMg, toMgProduct, getEntryStats } from '../../lib/reactionStats'
import { canonicalSmiles } from '../../lib/productIndex'
import { getRuns, runToEntry, getBestRun, runProcedure } from '../../lib/runs'
import { parseCanvas } from '../../lib/chemistry'
import { getIUPACName } from '../../lib/pubchem'

/** Cantidades de una tabla de estequiometría (forma «entrada»): limitante y producto */
export function amountsFromEntry(entry, productSmiles) {
  const rows = entry?.rows || []
  const lim = rows.find(r => r.isLimiting)
  const cs = productSmiles ? canonicalSmiles(productSmiles) : null
  const prod = rows.find(r => r.role === 'producto' && (!cs || !r.smiles || canonicalSmiles(r.smiles) === cs)) || rows.find(r => r.role === 'producto')
  const stats = getEntryStats(entry || {})
  if (!lim && !prod) return null
  return {
    limName: lim?.name || '',
    limMg: lim ? toMg(lim) : null,
    limMmol: lim ? computeMmol(lim) : null,
    obtMg: prod ? toMgProduct(prod) : null,
    yieldPct: stats.yieldPct,
  }
}

const withTimeout = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r(null), ms))])

/** SVG de OpenChemLib → PNG (data URL) con fondo blanco */
export function smilesToPng(smiles, w = 440, h = 300) {
  return new Promise((resolve) => {
    if (!smiles) { resolve(null); return }
    let svg
    try {
      const mol = OCL.Molecule.fromSmiles(smiles)
      mol.inventCoordinates()
      svg = mol.toSVG(w, h, undefined, { suppressChiralText: true, noImplicitAtomLabelColors: true })
    } catch { resolve(null); return }
    const img = new Image()
    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = w; canvas.height = h
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = '#FFFFFF'
      ctx.fillRect(0, 0, w, h)
      ctx.drawImage(img, 0, 0, w, h)
      try { resolve(canvas.toDataURL('image/png')) } catch { resolve(null) }
    }
    img.onerror = () => resolve(null)
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  })
}

/**
 * entries: entradas del Scope ya ordenadas · ctx: { pageId, pageTitle, getCompoundData, getTabsForFrag }
 * Devuelve { reactionName, procedureText, products, images }
 */
export async function collectSI(entries, { pageId, pageTitle, getCompoundData, getTabsForFrag, getCanvas = null }, { structures = true, fetchNames = true } = {}) {
  const rxnTabs = getTabsForFrag(pageId, -1) || []
  const rd = rxnTabs.find(t => t.type === 'reaction-data' || t.type === 'table')?.data
  const runs = rd ? getRuns(rd) : []
  const best = runs.length ? (getBestRun(runs) || runs[0]) : null
  // El general o, si no hay, el de la mejor ejecución (Procedimiento por ejecución)
  const procData = rxnTabs.find(t => t.type === 'procedure')?.data
  const procedureText = procData?.text || (best ? runProcedure(procData, best) : '') || ''

  // Productos del esquema de la reacción: sus pestañas (caracterización, RMN) también cuentan
  let parsed = { fragments: [], isReaction: false, nReactants: 0 }
  try { if (getCanvas) parsed = parseCanvas(getCanvas(pageId) || '') } catch { /* sin esquema */ }
  const schemeProducts = parsed.isReaction ? parsed.fragments.slice(parsed.nReactants || 0) : []
  const productTabsFor = (smiles) => {
    if (!smiles) return null
    const cs = canonicalSmiles(smiles)
    const f = schemeProducts.find(fr => fr.smiles && canonicalSmiles(fr.smiles) === cs)
    if (!f) return null
    const tabs = getTabsForFrag(pageId, f.idx) || []
    return {
      char: tabs.find(t => t.type === 'characterization')?.data || null, nmr: tabs.find(t => t.type === 'rmn')?.data || null,
      ir: tabs.find(t => t.type === 'ir')?.data || null, ms: tabs.find(t => t.type === 'ms')?.data || null,
    }
  }
  // Mezcla de caracterizaciones: lo escrito gana a lo vacío
  const mergeChar = (a, b) => {
    if (!a) return b; if (!b) return a
    const fields = { ...(a.fields || {}) }
    for (const [k, v] of Object.entries(b.fields || {})) if (String(v ?? '').trim()) fields[k] = v
    const extra = [...(a.extraFields || [])]
    for (const f of b.extraFields || []) if (String(f.value || '').trim() && !extra.some(x => x.optKey === f.optKey && x.optKey !== 'other' && String(x.value || '').trim())) extra.push(f)
    return { ...a, ...b, fields, extraFields: extra }
  }

  const products = []
  const images = {}
  for (const entry of entries) {
    const stored = entry.smiles ? await withTimeout(getCompoundData(entry.smiles), 5000) : null
    const ptabs = productTabsFor(entry.smiles)
    const compound = ptabs
      ? { ...(stored || {}), char_data: mergeChar(stored?.char_data, ptabs.char), nmr_data: ptabs.nmr || stored?.nmr_data, ir_data: ptabs.ir, ms_data: ptabs.ms }
      : stored
    // Cantidades: la tabla del propio producto (ficha del Scope) o, si es el producto de la
    // reacción, la mejor ejecución
    let amounts = entry.reactionData ? amountsFromEntry(entry.reactionData, entry.smiles) : null
    if (!amounts?.limName && best && entry.smiles) {
      const be = runToEntry(best)
      const cs = canonicalSmiles(entry.smiles)
      const prods = be.rows.filter(r => r.role === 'producto')
      // El producto por su SMILES o, si es el producto del esquema y la tabla tiene uno solo, ese
      if (prods.some(r => r.smiles && canonicalSmiles(r.smiles) === cs) || (ptabs && prods.length === 1)) amounts = amountsFromEntry(be, entry.smiles)
    }
    let name = ''
    if (!entry.name && fetchNames && entry.smiles) name = (await withTimeout(getIUPACName(entry.smiles).catch(() => ''), 4000)) || ''
    products.push(normalizeProduct({ entry, compound, amounts, name }))
    if (structures && entry.smiles) {
      const png = await smilesToPng(entry.smiles)
      if (png) images[entry.id] = png
    }
  }
  return { reactionName: pageTitle || '', procedureText, products, images }
}
