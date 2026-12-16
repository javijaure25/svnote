import OCL from 'openchemlib'
import { tr } from '../i18n.js'

/**
 * Enlaces aromáticos sin resolver. Indigo (Ketcher) escribe los enlaces aromáticos como
 * tipo 4 en el molfile (p. ej. al pegar un SMILES «c1ccccc1»). OpenChemLib los lee como
 * «deslocalizados» y, al contar hidrógenos, los toma como sencillos: el bromobenceno salía como
 * C6H11Br (bromociclohexano) y el nombre de PubChem era el de otra molécula.
 * Aquí se resuelven (Kekulé) EN LA MISMA molécula, sin tocar coordenadas: el IDCode de OpenChemLib
 * sí los resuelve, y el Canonizer dice qué átomo original es cada átomo del IDCode.
 * Devuelve la misma molécula (arreglada si hacía falta).
 */
export function resolveDelocalized(mol) {
  try {
    const n = mol.getAllBonds()
    let hay = false
    for (let b = 0; b < n && !hay; b++) if (mol.getBondType(b) === OCL.Molecule.cBondTypeDelocalized) hay = true
    if (!hay) return mol
    const can = new OCL.Canonizer(mol)
    const orig = []
    Array.from(can.getGraphIndexes()).forEach((c, o) => { orig[c] = o })
    const kek = OCL.Molecule.fromIDCode(can.getIDCode())
    for (let b = 0; b < kek.getAllBonds(); b++) {
      const ob = mol.getBond(orig[kek.getBondAtom(0, b)], orig[kek.getBondAtom(1, b)])
      const t = kek.getBondType(b)
      if (ob >= 0 && mol.getBondType(ob) === OCL.Molecule.cBondTypeDelocalized && t !== OCL.Molecule.cBondTypeDelocalized) mol.setBondType(ob, t)
    }
  } catch (e) { console.warn('[chemistry] No se pudieron resolver los enlaces aromáticos:', e) }
  return mol
}
/** Molfile → molécula de OpenChemLib, con los enlaces aromáticos resueltos */
export function molFromMolfile(text) { return resolveDelocalized(OCL.Molecule.fromMolfile(text)) }
/** RXN → reacción de OpenChemLib, con los enlaces aromáticos de cada molécula resueltos */
export function rxnFromText(text) {
  const rxn = OCL.Reaction.fromRxn(text)
  for (let i = 0; i < rxn.getMolecules(); i++) resolveDelocalized(rxn.getMolecule(i))
  return rxn
}

/**
 * Devuelve { isReaction, fragments }.
 * fragments: [{ idx, mol, kind, subIdx, label, smiles, formula, weight }]
 */
export function parseCanvas(molfile) {
  if (!molfile || typeof molfile !== 'string') return { isReaction: false, fragments: [] }

  if (molfile.startsWith('$RXN') || molfile.includes('M  END\n$MOL')) {
    try {
      const rxn = rxnFromText(molfile)
      const nReactants = rxn.getReactants()
      const nProducts = rxn.getProducts()
      const fragments = []
      let g = 0
      for (let i = 0; i < nReactants; i++) {
        fragments.push(buildFragment(rxn.getMolecule(i), g++, 'Reactivo', i + 1))
      }
      for (let i = 0; i < nProducts; i++) {
        fragments.push(buildFragment(rxn.getMolecule(nReactants + i), g++, 'Producto', i + 1))
      }
      if (fragments.length > 0) return { isReaction: true, fragments, nReactants, nProducts }
    } catch { /* cae a molécula */ }
  }

  try {
    const mol = molFromMolfile(molfile)
    let frags = []
    if (typeof mol.getFragments === 'function') frags = mol.getFragments()
    if (!frags || frags.length === 0) frags = [mol]
    return {
      isReaction: false,
      fragments: frags.map((m, i) => buildFragment(m, i, 'Molecule', i + 1))
    }
  } catch {
    return { isReaction: false, fragments: [] }
  }
}

// Mantengo este para compatibilidad
export function parseFragments(molfile) {
  return parseCanvas(molfile).fragments
}

const KIND_LABEL = { Reactivo: 'Reactant', Producto: 'Product', Molecule: 'Molecule' }

function buildFragment(mol, idx, kind, subIdx) {
  let smiles = '', formula = '', weight = 0
  try { smiles = mol.toSmiles() } catch (e) { console.error('[chemistry] No se pudo generar el SMILES:', e) }
  try {
    const mf = mol.getMolecularFormula()
    formula = mf.formula
    weight = mf.relativeWeight
  } catch (e) { console.error('[chemistry] No se pudo calcular la fórmula:', e) }
  return {
    idx,
    mol,
    kind,
    subIdx,
    // «Reactivo 1», «Product 1»…: se traduce al leerla (kind es un código interno)
    get label() { return `${tr(KIND_LABEL[kind] || kind)} ${subIdx}` },
    smiles,
    formula,
    weight
  }
}

// Dibujar con OpenChemLib cuesta: se guarda el SVG de cada fragmento y tamaño
// (los fragmentos salen de parseCanvas, que se memoriza con el molfile).
const svgCache = new WeakMap()
export function fragmentToSVG(frag, width = 200, height = 150) {
  if (!frag || typeof frag !== 'object') return ''
  let porTam = svgCache.get(frag)
  if (!porTam) { porTam = new Map(); svgCache.set(frag, porTam) }
  const key = width + 'x' + height
  if (!porTam.has(key)) porTam.set(key, drawFragment(frag, width, height))
  return porTam.get(key)
}

function drawFragment(frag, width, height) {
  try {
    const mol = frag.mol.getCompactCopy ? frag.mol.getCompactCopy() : frag.oclMol
    if (!mol) return ''
    mol.setFragment(false)
    return mol.toSVG(width, height, null, {
      suppressChiralText: false,
      suppressESR: false,
      suppressCIPParity: false,
      noImplicitAtomLabelColors: false,
    })
  } catch { return '' }
}
/**
 * Ketcher, sin un «+» entre ellas, junta en UNA molécula del RXN todas las
 * estructuras que hay al mismo lado de la flecha (Struct.getComponents une los
 * fragmentos conectados que no están separados por «+» o por la flecha).
 * Esta función separa esas moléculas con OpenChemLib (getFragments) y vuelve a
 * escribir el RXN con un componente por molécula.
 * Si no hay nada que separar devuelve el texto original sin tocarlo.
 * @returns {{ text: string, splitCount: number }} splitCount = moléculas añadidas
 */
export function normalizeRxn(rxnText) {
  if (!rxnText || !rxnText.startsWith('$RXN')) return { text: rxnText, splitCount: 0 }
  try {
    const rxn = rxnFromText(rxnText)
    const reactants = [], products = []
    for (let i = 0; i < rxn.getReactants(); i++) reactants.push(...rxn.getReactant(i).getFragments())
    for (let i = 0; i < rxn.getProducts(); i++) products.push(...rxn.getProduct(i).getFragments())
    const splitCount = (reactants.length - rxn.getReactants()) + (products.length - rxn.getProducts())
    if (splitCount <= 0) return { text: rxnText, splitCount: 0 }
    const out = OCL.Reaction.fromMolecules([...reactants, ...products], reactants.length)
    return { text: out.toRxn(), splitCount }
  } catch (e) {
    console.error('[chemistry] No se pudo normalizar el RXN:', e)
    return { text: rxnText, splitCount: 0 }
  }
}

/**
 * Construye el RXN a partir del molfile COMPLETO del dibujo (todas las moléculas)
 * y la X del centro de la flecha, sin pasar por Indigo.
 *
 * Motivo: `ketcher.getRxn()` lo genera Indigo (WASM) desde el KET y, si hay dos
 * moléculas al mismo lado de la flecha sin «+», se queda con una y DESCARTA la
 * otra (reproducido en Node con indigo-ketcher 1.40: benceno + ciclopentadieno
 * → el RXN solo contiene el ciclopentadieno). `getMolfile()` sí las trae todas.
 *
 * Cada fragmento conectado se clasifica como Ketcher: centro a la izquierda de
 * la flecha → reactivo; a la derecha → producto. Se ordenan de izquierda a derecha.
 * @returns {{ text: string, nReactants: number, nProducts: number } | null}
 */
export function buildRxnFromMolfile(molfile, arrowX) {
  if (!molfile || !Number.isFinite(arrowX)) return null
  const whole = molFromMolfile(molfile)
  const frags = whole.getFragments()
  if (!frags.length) return null
  const centerX = (m) => {
    let s = 0
    const n = m.getAllAtoms()
    for (let i = 0; i < n; i++) s += m.getAtomX(i)
    return n ? s / n : 0
  }
  const items = frags.map(m => ({ m, x: centerX(m) })).sort((a, b) => a.x - b.x)
  const reactants = items.filter(i => i.x < arrowX).map(i => i.m)
  const products = items.filter(i => i.x >= arrowX).map(i => i.m)
  if (!reactants.length || !products.length) return null
  const rxn = OCL.Reaction.fromMolecules([...reactants, ...products], reactants.length)
  return { text: rxn.toRxn(), nReactants: reactants.length, nProducts: products.length }
}

/** Número de átomos (sin H implícitos) de un molfile o RXN, para comparar. */
export function countAtoms(text) {
  if (!text) return 0
  try {
    if (text.startsWith('$RXN')) {
      const r = rxnFromText(text)
      let n = 0
      for (let i = 0; i < r.getMolecules(); i++) n += r.getMolecule(i).getAllAtoms()
      return n
    }
    return molFromMolfile(text).getAllAtoms()
  } catch { return 0 }
}
