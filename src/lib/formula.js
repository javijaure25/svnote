/**
 * Fórmulas moleculares: «C7H7BrO», «C4H12N+» → { C: 7, H: 7, Br: 1, O: 1 }.
 * Sin carga ni orden, para comparar la fórmula de PubChem con la de OpenChemLib o para
 * buscar por fórmula («C4H9NO» encuentra la morfolina aunque OpenChemLib escriba «C4H9NO»
 * y otro programa «C4H9ON»).
 */
export function formulaCounts(formula) {
  const counts = {}
  const re = /([A-Z][a-z]?)(\d*)/g
  const text = String(formula || '').replace(/\s+/g, '').replace(/[+-]\d*$/, '')
  let m
  while ((m = re.exec(text))) {
    counts[m[1]] = (counts[m[1]] || 0) + (m[2] ? parseInt(m[2], 10) : 1)
  }
  return counts
}

export function sameFormula(a, b) {
  const x = formulaCounts(a), y = formulaCounts(b)
  const keys = new Set([...Object.keys(x), ...Object.keys(y)])
  if (!keys.size) return false
  for (const k of keys) if ((x[k] || 0) !== (y[k] || 0)) return false
  return true
}

const ELEMENTS = new Set('H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Zr Mo Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba Pt Au Hg Tl Pb Bi'.split(' '))

/** ¿Parece una fórmula? («C4H9NO» sí; «Morfolina», «CCO» o «C1COCCN1» no) */
export function looksLikeFormula(text) {
  const t = String(text || '').replace(/\s+/g, '')
  if (!/^([A-Z][a-z]?\d*)+[+-]?\d*$/.test(t) || !/\d/.test(t)) return false
  const parts = t.replace(/[+-]\d*$/, '').match(/[A-Z][a-z]?/g) || []
  // En una fórmula cada elemento sale una vez («C1COCCN1» repite C: es un SMILES)
  return parts.every(p => ELEMENTS.has(p)) && parts.includes('C') && new Set(parts).size === parts.length
}

const SUB = { 0: '₀', 1: '₁', 2: '₂', 3: '₃', 4: '₄', 5: '₅', 6: '₆', 7: '₇', 8: '₈', 9: '₉' }
const subscripts = (s) => String(s).replace(/\d/g, d => SUB[d])

/** { C: 11, H: 16 } → «C11H16…» en orden de Hill (C, H y el resto por orden alfabético) */
export function hillFormula(counts) {
  const keys = Object.keys(counts).filter(k => counts[k] > 0)
  const order = keys.includes('C')
    ? ['C', 'H', ...keys.filter(k => k !== 'C' && k !== 'H').sort()]
    : keys.sort()
  return order.filter(k => counts[k] > 0).map(k => `${k}${counts[k] > 1 ? counts[k] : ''}`).join('')
}

/**
 * Ion a partir de la fórmula neutra y del ion: { counts, z } (z con signo) o null si no lo entiende.
 * Entiende [M+H]⁺, [M+Na]⁺, [M+K]⁺, [M+NH4]⁺, [M–H]⁻, [M+2H]2+, [M]⁺, M⁺·.
 */
export function ionCounts(neutral, ion) {
  const counts = formulaCounts(neutral)
  if (!Object.keys(counts).length) return null
  const t = String(ion || '').replace(/\s+/g, '').replace(/[–−]/g, '-').replace(/⁺/g, '+').replace(/⁻/g, '-').replace(/·/g, '')
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, c => '⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(c))
  const m = /^\[?M(?:([+-])(\d*)([A-Z][a-z]?\d*(?:[A-Z][a-z]?\d*)*))?\]?(\d*)([+-])$/.exec(t)
  if (!m) return null
  const [, sign, mult, group, zn, charge] = m
  if (group) {
    const n = mult ? parseInt(mult, 10) : 1
    const g = formulaCounts(group)
    for (const [el, c] of Object.entries(g)) counts[el] = (counts[el] || 0) + (sign === '-' ? -1 : 1) * c * n
    if (Object.values(counts).some(v => v < 0)) return null
  }
  return { counts, z: (zn ? parseInt(zn, 10) : 1) * (charge === '+' ? 1 : -1) }
}

/**
 * Fórmula del ion:
 *   ionFormula('C11H15NO2', '[M+H]+') → 'C₁₁H₁₆NO₂⁺'
 * Si no lo entiende, ''.
 */
export function ionFormula(neutral, ion) {
  const r = ionCounts(neutral, ion)
  if (!r) return ''
  const n = Math.abs(r.z)
  return subscripts(hillFormula(r.counts)) + (n > 1 ? String(n).replace(/\d/g, d => '⁰¹²³⁴⁵⁶⁷⁸⁹'[d]) : '') + (r.z > 0 ? '⁺' : '⁻')
}

// Masas monoisotópicas (isótopo más abundante) y masa del electrón
const MONO = {
  H: 1.00782503207, Li: 7.0160040, B: 11.0093054, C: 12, N: 14.0030740048, O: 15.99491461956, F: 18.99840322,
  Na: 22.9897692809, Mg: 23.985041700, Al: 26.98153863, Si: 27.9769265325, P: 30.97376163, S: 31.97207100,
  Cl: 34.96885268, K: 38.96370668, Ca: 39.96259098, Ti: 47.9479463, V: 50.9439595, Cr: 51.9405075,
  Mn: 54.9380451, Fe: 55.9349375, Co: 58.9331950, Ni: 57.9353429, Cu: 62.9295975, Zn: 63.9291422,
  Ga: 68.9255736, Ge: 73.9211778, As: 74.9215965, Se: 79.9165213, Br: 78.9183371, Rb: 84.911789738,
  Sr: 87.9056121, Zr: 89.9047044, Mo: 97.9054082, Ru: 101.9043493, Rh: 102.905504, Pd: 105.903486,
  Ag: 106.905097, Cd: 113.9033585, In: 114.903878, Sn: 119.9021947, Sb: 120.9038157, Te: 129.9062244,
  I: 126.904473, Cs: 132.905451933, Ba: 137.9052472, Pt: 194.9647911, Au: 196.9665687, Hg: 201.970643,
  Tl: 204.9744275, Pb: 207.9766521, Bi: 208.9803987,
}
const ELECTRON = 0.00054858

/** m/z exacta del ion (monoisotópica, restando o sumando los electrones), con 4 decimales; '' si no se puede */
export function ionMass(neutral, ion) {
  const r = ionCounts(neutral, ion)
  if (!r) return ''
  let m = 0
  for (const [el, c] of Object.entries(r.counts)) {
    if (!c) continue
    if (!(el in MONO)) return ''
    m += MONO[el] * c
  }
  return ((m - r.z * ELECTRON) / Math.abs(r.z)).toFixed(4)
}
