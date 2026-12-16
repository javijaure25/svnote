import OCL from 'openchemlib'
import { memoizeAsync } from './memo.js'
import { notify } from './ui.js'
import { trf } from '../i18n.js'
import { sameFormula } from './formula.js'

const PUG = 'https://pubchem.ncbi.nlm.nih.gov/rest/pug'

// La comparación de fórmulas está en formula.js (también la usa el Buscador)
export { formulaCounts, sameFormula } from './formula.js'

/** Estructura sin estereoquímica, para comparar el esqueleto */
function skeletonIDCode(mol) {
  const m = mol.getCompactCopy()
  m.stripStereoInformation()
  return m.getIDCode()
}

/**
 * Identifica un SMILES en PubChem y comprueba que es la MISMA molécula.
 *  · El SMILES se lee con OpenChemLib (aromaticidad bien resuelta) y se manda
 *    por POST (así «/», «\\», «#» y «+» no se pierden en la URL).
 *  · Se piden a PubChem fórmula, InChIKey y su SMILES; se acepta solo si la
 *    fórmula coincide con la de OpenChemLib y el esqueleto es el mismo.
 * Devuelve { ok, cid, name, inchikey, formula, localFormula, smiles, mw }
 * o null si PubChem no la encuentra o no hay red.
 */
async function identifySmilesRaw(smiles) {
  const s = String(smiles || '').trim()
  if (!s) return null
  let mol
  try { mol = OCL.Molecule.fromSmiles(s) } catch { return null }
  const localFormula = mol.getMolecularFormula().formula
  try {
    const cidRes = await fetch(`${PUG}/compound/smiles/cids/JSON`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'smiles=' + encodeURIComponent(s),
    })
    if (!cidRes.ok) return null
    const cid = (await cidRes.json())?.IdentifierList?.CID?.[0]
    if (!cid) return null
    const propRes = await fetch(`${PUG}/compound/cid/${cid}/property/MolecularFormula,MolecularWeight,InChIKey,SMILES,IUPACName/JSON`)
    if (!propRes.ok) return null
    const props = (await propRes.json())?.PropertyTable?.Properties?.[0]
    if (!props) return null
    const pcSmiles = props.SMILES || props.IsomericSMILES || props.CanonicalSMILES || ''
    let sameSkeleton = true
    if (pcSmiles) {
      try { sameSkeleton = skeletonIDCode(OCL.Molecule.fromSmiles(pcSmiles)) === skeletonIDCode(mol) } catch { /* sin comparar */ }
    }
    const ok = sameFormula(props.MolecularFormula, localFormula) && sameSkeleton
    return {
      ok, cid,
      name: props.IUPACName || '',
      inchikey: props.InChIKey || '',
      formula: props.MolecularFormula || '',
      localFormula,
      smiles: pcSmiles,
      mw: props.MolecularWeight ? parseFloat(props.MolecularWeight) : null,
    }
  } catch (e) {
    console.warn('Error consultando PubChem por SMILES:', e)
    return null
  }
}
export const identifySmiles = memoizeAsync(identifySmilesRaw, { key: (s) => String(s || '').trim() })

// Un aviso por molécula y sesión cuando PubChem devuelve otra cosa
const warned = new Set()
function warnMismatch(info) {
  const k = info.cid + '|' + info.localFormula
  if (warned.has(k)) return
  warned.add(k)
  notify(trf("PubChem returned {name} ({pubchem}), but the drawing is {local}. The name is not used.", {
    name: info.name || 'CID ' + info.cid, pubchem: info.formula, local: info.localFormula,
  }), { type: 'warning' })
}

/** Resultado verificado o null (y avisa si no coincide) */
async function verified(smiles) {
  const info = await identifySmiles(smiles)
  if (!info) return null
  if (!info.ok) { warnMismatch(info); return null }
  return info
}

/**
 * Busca un compuesto en PubChem por CAS o nombre.
 * Devuelve { cid, name, mw, formula, smiles, density } o null.
 */
async function lookupByCASRaw(query) {
  const q = encodeURIComponent((query || '').trim())
  if (!q) return null

  try {
    const cidRes = await fetch(
      `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/${q}/cids/JSON`
    )
    if (!cidRes.ok) return null
    const cidData = await cidRes.json()
    const cid = cidData?.IdentifierList?.CID?.[0]
    if (!cid) return null
    return await lookupByCID(cid)
  } catch (e) {
    console.warn('Error consultando PubChem:', e)
    return null
  }
}

async function lookupBySMILESRaw(smiles) {
  const info = await verified(smiles)
  if (!info) return null
  try { return await lookupByCID(info.cid) } catch { return null }
}

/**
 * Nombre IUPAC de un SMILES vía PubChem, solo si la molécula de PubChem es la
 * misma (fórmula y esqueleto). Nunca lanza: devuelve null si no se puede.
 */
async function getIUPACNameRaw(smiles) {
  const info = await verified(smiles)
  return info?.name || null
}

async function lookupByCID(cid) {
  // Propiedades básicas (PUG-REST)
  const propRes = await fetch(
    `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/${cid}/property/MolecularWeight,MolecularFormula,SMILES,IUPACName/JSON`
  )
  if (!propRes.ok) return null
  const propData = await propRes.json()
  const props = propData?.PropertyTable?.Properties?.[0]
  if (!props) return null

  const result = {
    cid,
    name: props.IUPACName || '',
    mw: props.MolecularWeight ? parseFloat(props.MolecularWeight) : null,
    formula: props.MolecularFormula || '',
    smiles: props.SMILES || props.IsomericSMILES || props.CanonicalSMILES || '',
    cas: '',
    density: null
  }

  // CAS (desde sinónimos)
  try {
    const synRes = await fetch(
      `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/${cid}/synonyms/JSON`
    )
    if (synRes.ok) {
      const synData = await synRes.json()
      const syns = synData?.InformationList?.Information?.[0]?.Synonym || []
      const casRegex = /^\d{2,7}-\d{2}-\d$/
      const found = syns.find(s => casRegex.test(s.trim()))
      if (found) result.cas = found.trim()
    }
  } catch { /* sin CAS */ }

  // Densidad (PUG-View, experimental)
  try {
    const densRes = await fetch(
      `https://pubchem.ncbi.nlm.nih.gov/rest/pug_view/data/compound/${cid}/JSON?heading=Density`
    )
    if (densRes.ok) {
      const densData = await densRes.json()
      const density = extractDensity(densData)
      if (density) result.density = density
    }
  } catch { /* sin densidad */ }

  return result
}

const GHS_COLORS = {
  GHS01: '#c92a2a', GHS02: '#e67700', GHS03: '#c92a2a',
  GHS04: '#e67700', GHS05: '#0969da', GHS06: '#c92a2a',
  GHS07: '#f59f00', GHS08: '#c92a2a', GHS09: '#2f9e44',
}

export const ghsColor = (code) => GHS_COLORS[code] || '#aaa'

async function getGHSDataRaw(cid) {
  if (!cid) return null
  try {
    const res = await fetch(
      `https://pubchem.ncbi.nlm.nih.gov/rest/pug_view/data/compound/${cid}/JSON?heading=GHS+Classification`
    )
    if (!res.ok) return null
    const data = await res.json()
    return extractGHS(data)
  } catch { return null }
}

function extractGHS(data) {
  const picSet = new Set()
  const hMap = new Map()

  const walk = (node) => {
    if (!node || typeof node !== 'object') return
    if (Array.isArray(node)) { node.forEach(walk); return }
    if (typeof node.URL === 'string') {
      const m = node.URL.match(/GHS(\d{2})\.svg/i)
      if (m) picSet.add(`GHS${m[1]}`)
    }
    if (typeof node.String === 'string') {
      const m = node.String.trim().match(/^(H\d{3}[A-Z]?)\s*[:\-+]?\s*(.*)/)
      if (m) hMap.set(m[1], `${m[1]} ${m[2].trim()}`)
    }
    Object.values(node).forEach(walk)
  }
  walk(data)

  if (picSet.size === 0 && hMap.size === 0) return null
  return { pictograms: [...picSet].sort(), hStatements: [...hMap.values()] }
}

function extractDensity(data) {
  const strings = []
  const walk = (node) => {
    if (!node || typeof node !== 'object') return
    if (Array.isArray(node)) { node.forEach(walk); return }
    if (node.String) strings.push(node.String)
    Object.values(node).forEach(walk)
  }
  walk(data)

  // Busca patrones tipo "0.87 g/cm3" o "1.05 g/mL"
  for (const s of strings) {
    const m = s.match(/(\d+\.?\d*)\s*(?:g\/cm3|g\/cm³|g\/mL|g\/ml)/i)
    if (m) {
      const v = parseFloat(m[1])
      if (Number.isFinite(v) && v > 0 && v < 30) return v
    }
  }
  return null
}
// El mismo CAS/SMILES/CID no se vuelve a pedir a PubChem en la sesión.

export const lookupByCAS = memoizeAsync(lookupByCASRaw, { key: (q) => String(q || '').trim().toLowerCase() })
export const lookupBySMILES = memoizeAsync(lookupBySMILESRaw, { key: (s) => String(s || '').trim() })
export const getIUPACName = memoizeAsync(getIUPACNameRaw, { key: (s) => String(s || '').trim() })
export const getGHSData = memoizeAsync(getGHSDataRaw, { key: (cid) => String(cid) })

/**
 * Nombre común de un compuesto (para los chips «Datos de:»).
 * PubChem devuelve los sinónimos ordenados por relevancia y el primero suele ser
 * el nombre común (4-Bromoanisole, Morpholine…). El «más corto» a secas NO sirve:
 * suelen ser códigos («Basf 238», «Hsdb 2514», «Ec 203-252-1»).
 * Criterio: entre los 10 primeros, descartando CAS y códigos, el primero; si
 * pasa de 22 caracteres, el primero que no pase. Devuelve null si no hay.
 */
const CODE_RE = /^\d{2,7}-\d{2}-\d$|UNII|DTXSID|DTXCID|CHEBI|CHEMBL|SCHEMBL|ZINC|MFCD|NSC\s?\d|AKOS|InChI|[_:]|\d{3,}|^(EC|EINECS|BRN|CCRIS|HSDB|NCI|BASF|AI3|UN|WLN|CAS)\b/i
// «N,N-DIMETHYLFORMAMIDE» → «N,N-dimethylformamide»; «MORPHOLINE» → «Morpholine»
function fixCase(name) {
  if (name !== name.toUpperCase()) return name
  const lower = name.toLowerCase().replace(/(^|[^a-z])([nos])(?=[,-])/g, (m, a, b) => a + b.toUpperCase())
  return lower.replace(/^[a-z]/, c => c.toUpperCase())
}
async function getCommonNameRaw(smiles) {
  const info = await verified(smiles)
  if (!info) return null
  const cid = info.cid
  try {
    const synRes = await fetch(`https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/${cid}/synonyms/JSON`)
    if (!synRes.ok) return null
    const syns = (await synRes.json())?.InformationList?.Information?.[0]?.Synonym || []
    const ok = syns.slice(0, 10).filter(s => s && s.length >= 3 && /[a-z]/i.test(s) && !CODE_RE.test(s))
    if (!ok.length) return null
    let best = ok[0]
    if (best.length > 22) best = ok.find(s => s.length <= 22) || best
    return fixCase(best)
  } catch (e) {
    console.warn('Error consultando sinónimos en PubChem:', e)
    return null
  }
}
export const getCommonName = memoizeAsync(getCommonNameRaw, { key: (s) => String(s || '').trim() })
