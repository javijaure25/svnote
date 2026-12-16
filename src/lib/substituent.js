import OCL from 'openchemlib'

const FORMULA_ABBREV = {
  'F': 'F', 'Cl': 'Cl', 'Br': 'Br', 'I': 'I',
  'CF3': 'CF₃', 'CCl3': 'CCl₃', 'CF2': 'CF₂',
  'CH2': 'Me', 'C2H4': 'Et', 'C3H6': 'iPr', // C3H6 puede ser nPr o iPr; se mantiene 'iPr' (era el valor efectivo)
  'CH2O': 'OMe', 'C2H4O': 'OEt', 'OH': 'OH',
  'CN': 'CN', 'NH2': 'NH₂', 'N': 'NH₂',
  'NO2': 'NO₂',
  'SCH2': 'SMe',
  'C6H4': 'Ph', 'C7H6': 'Bn',
  'C2H2O': 'Ac',
  'SO2NH2': 'SO₂NH₂',
}

function parseFormula(f) {
  const map = {}
  const re = /([A-Z][a-z]?)(\d*)/g
  let m
  while ((m = re.exec(f)) !== null) {
    if (m[1]) map[m[1]] = (map[m[1]] || 0) + parseInt(m[2] || '1')
  }
  return map
}

function subtractFormulas(f2, f1) {
  const m2 = parseFormula(f2)
  const m1 = parseFormula(f1)
  const diff = {}
  for (const el of new Set([...Object.keys(m2), ...Object.keys(m1)])) {
    const d = (m2[el] || 0) - (m1[el] || 0)
    if (d > 0) diff[el] = d
  }
  const order = ['C', 'H', 'N', 'O', 'F', 'S', 'Cl', 'Br', 'I', 'P']
  const keys = [...order.filter(k => diff[k]), ...Object.keys(diff).filter(k => !order.includes(k))]
  return keys.map(el => diff[el] === 1 ? el : `${el}${diff[el]}`).join('')
}

export function inferSubstituent(mainSmiles, scopeSmiles) {
  if (!mainSmiles || !scopeSmiles) return ''
  try {
    const mol1 = OCL.Molecule.fromSmiles(mainSmiles)
    const mol2 = OCL.Molecule.fromSmiles(scopeSmiles)

    if (mol2.getAllAtoms() <= mol1.getAllAtoms()) return ''

    const searcher = new OCL.SSSearcher()
    searcher.setFragment(mol1)
    searcher.setMolecule(mol2)
    if (!searcher.isFragmentInMolecule()) return ''

    const formula1 = mol1.getMolecularFormula().formula
    const formula2 = mol2.getMolecularFormula().formula
    const diff = subtractFormulas(formula2, formula1)

    return FORMULA_ABBREV[diff] || diff
  } catch (e) {
    console.warn('inferSubstituent:', e)
    return ''
  }
}
