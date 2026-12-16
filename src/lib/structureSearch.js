/**
 * Búsqueda por estructura con OpenChemLib.
 * La usan el inventario (contenedores y compuestos sintetizados) y el Buscador.
 */
import OCL from 'openchemlib'
import { canonicalSmiles } from './productIndex.js'
import { molFromMolfile } from './chemistry.js'

function popcount(n) {
  n = n | 0
  n = n - ((n >>> 1) & 0x55555555)
  n = (n & 0x33333333) + ((n >>> 2) & 0x33333333)
  n = (n + (n >>> 4)) & 0x0f0f0f0f
  return Math.imul(n, 0x01010101) >>> 24
}

export function tanimoto(a, b) {
  if (!a || !b || a.length !== b.length) return 0
  let i = 0, u = 0
  for (let k = 0; k < a.length; k++) { i += popcount(a[k] & b[k]); u += popcount(a[k] | b[k]) }
  return u === 0 ? 0 : i / u
}

const indexCache = new Map()
export function molIndex(smiles) {
  const s = String(smiles || '').trim()
  if (!s) return null
  if (indexCache.has(s)) return indexCache.get(s)
  let idx
  try { idx = OCL.Molecule.fromSmiles(s).getIndex() } catch { idx = null }
  indexCache.set(s, idx)
  return idx
}

export function isSubstructure(querySmiles, targetSmiles) {
  try {
    const q = OCL.Molecule.fromSmiles(querySmiles)
    q.setFragment(true)
    const t = OCL.Molecule.fromSmiles(targetSmiles)
    const s = new OCL.SSSearcher()
    s.setFragment(q, null, OCL.SSSearcher.cDefaultMatchMode)
    s.setMolecule(t)
    return s.isFragmentInMolecule()
  } catch { return false }
}

/** ¿`targetSmiles` cumple la búsqueda? mode: 'substructure' | 'exact' | 'similarity' */
export function matchesStructure(mode, querySmiles, targetSmiles, threshold = 0.4) {
  if (!querySmiles || !targetSmiles) return false
  try {
    if (mode === 'exact') return canonicalSmiles(querySmiles) === canonicalSmiles(targetSmiles)
    if (mode === 'similarity') return tanimoto(molIndex(querySmiles), molIndex(targetSmiles)) >= threshold
    return isSubstructure(querySmiles, targetSmiles)
  } catch { return false }
}

export function molfileToSmiles(molfile) {
  try { return molFromMolfile(molfile).toSmiles() } catch { return '' }
}

/** SVG de la estructura (para la tarjeta al pasar el ratón). Se guardan los últimos 300. */
const svgCache = new Map()
export function smilesToSvg(smiles, w = 180, h = 130) {
  const key = `${w}x${h}|${smiles}`
  if (svgCache.has(key)) return svgCache.get(key)
  const svg = drawSmiles(smiles, w, h)
  if (svgCache.size >= 300) svgCache.delete(svgCache.keys().next().value)
  svgCache.set(key, svg)
  return svg
}

function drawSmiles(smiles, w, h) {
  try {
    const mol = OCL.Molecule.fromSmiles(smiles)
    mol.inventCoordinates()
    return mol.toSVG(w, h, undefined, { suppressChiralText: true, noImplicitAtomLabelColors: true })
  } catch { return '' }
}
