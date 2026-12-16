#!/usr/bin/env node
/**
 * Prueba de la identificación de compuestos.
 *   - Los enlaces aromáticos que escribe Ketcher (tipo 4) se leen bien: Brc1ccccc1 es C6H5Br, no C6H11Br.
 *   - 10 SMILES conocidos (aromáticos, con carga y con estereo) dan su nombre.
 *   - Si PubChem devuelve otra molécula (otra fórmula u otro esqueleto), no se usa el nombre y se avisa.
 * PubChem está SIMULADO aquí: la prueba no sale a internet.  node scripts/test-identificar.mjs
 */
import OCL from 'openchemlib'
import { contador } from './lib/servidor-prueba.mjs'
import { parseCanvas } from '../src/lib/chemistry.js'
import { setCurrentLang } from '../src/i18n.js'
import { getUIState } from '../src/lib/ui.js'
import { identifySmiles, getIUPACName, getCommonName, lookupBySMILES, sameFormula } from '../src/lib/pubchem.js'

const ok = contador()
setCurrentLang('es')

// ── PubChem simulado: SMILES pedido → compuesto. Su SMILES está escrito de otra forma (Kekulé, otro orden) ──
const CONOCIDOS = [
  { q: 'Brc1ccccc1', cid: 7961, f: 'C6H5Br', s: 'C1=CC=C(C=C1)Br', n: 'bromobenzene', syn: ['BROMOBENZENE', '108-86-1'] },
  { q: 'COc1ccc(Br)cc1', cid: 7730, f: 'C7H7BrO', s: 'COC1=CC=C(C=C1)Br', n: '1-bromo-4-methoxybenzene', syn: ['4-Bromoanisole', '104-92-7'] },
  { q: 'C1COCCN1', cid: 8083, f: 'C4H9NO', s: 'C1COCCN1', n: 'morpholine', syn: ['MORPHOLINE'] },
  { q: 'c1ccncc1', cid: 1049, f: 'C5H5N', s: 'C1=CC=NC=C1', n: 'pyridine', syn: ['pyridine'] },
  { q: 'c1ccc2[nH]ccc2c1', cid: 798, f: 'C8H7N', s: 'C1=CC=C2C(=C1)C=CN2', n: '1H-indole', syn: ['indole'] },
  { q: 'C[N+](C)(C)C', cid: 14252, f: 'C4H12N+', s: 'C[N+](C)(C)C', n: 'tetramethylazanium', syn: ['Tetramethylammonium'] },
  { q: 'CC(=O)[O-]', cid: 175, f: 'C2H3O2-', s: 'CC(=O)[O-]', n: 'acetate', syn: ['Acetate'] },
  { q: 'C[C@H](N)C(=O)O', cid: 5950, f: 'C3H7NO2', s: 'C[C@@H](C(=O)O)N', n: '(2S)-2-aminopropanoic acid', syn: ['L-alanine'] },
  { q: 'C/C=C/C', cid: 62695, f: 'C4H8', s: 'C/C=C/C', n: '(E)-but-2-ene', syn: ['trans-2-Butene'] },
  { q: 'O=[N+]([O-])c1ccccc1', cid: 7416, f: 'C6H5NO2', s: 'C1=CC=C(C=C1)[N+](=O)[O-]', n: 'nitrobenzene', syn: ['NITROBENZENE'] },
  // Casos malos: PubChem «se equivoca» de molécula
  { q: 'Clc1ccccc1', cid: 7964, f: 'C6H11Cl', s: 'C1CCC(CC1)Cl', n: 'chlorocyclohexane', syn: ['Chlorocyclohexane'] },
  { q: 'CCO', cid: 8254, f: 'C2H6O', s: 'COC', n: 'methoxymethane', syn: ['Dimethyl ether'] },
]
const porCid = new Map(CONOCIDOS.map(c => [c.cid, c]))
// Como el PubChem real, reconoce la estructura, no el texto del SMILES
const idc = (smi) => { try { return OCL.Molecule.fromSmiles(smi).getIDCode() } catch { return null } }
const porEstructura = new Map(CONOCIDOS.map(c => [idc(c.q), c]))
const pedidos = []
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url)
  const resp = (obj) => ({ ok: !!obj, status: obj ? 200 : 404, json: async () => obj, text: async () => JSON.stringify(obj) })
  if (u.endsWith('/compound/smiles/cids/JSON')) {
    const smiles = new URLSearchParams(opts.body).get('smiles')
    pedidos.push(smiles)
    const c = porEstructura.get(idc(smiles))
    return resp(c ? { IdentifierList: { CID: [c.cid] } } : null)
  }
  let m = u.match(/\/compound\/cid\/(\d+)\/property\//)
  if (m) {
    const c = porCid.get(+m[1])
    return resp(c && { PropertyTable: { Properties: [{ CID: c.cid, MolecularFormula: c.f, MolecularWeight: '100', InChIKey: 'KEY-' + c.cid, SMILES: c.s, IUPACName: c.n }] } })
  }
  m = u.match(/\/compound\/cid\/(\d+)\/synonyms\//)
  if (m) return resp({ InformationList: { Information: [{ Synonym: porCid.get(+m[1]).syn }] } })
  if (u.includes('pug_view')) return resp(null)
  throw new Error('petición no esperada: ' + u)
}

const ketcherLike = (smiles) => {
  const mol = OCL.Molecule.fromSmiles(smiles)
  mol.ensureHelperArrays(OCL.Molecule.cHelperRings)
  const lines = mol.toMolfile().split('\n')
  const nAtoms = mol.getAllAtoms()
  for (let b = 0; b < mol.getAllBonds(); b++) {
    if (!mol.isAromaticBond(b)) continue
    const i = 4 + nAtoms + b
    lines[i] = lines[i].slice(0, 6) + '  4' + lines[i].slice(9)
  }
  return lines.join('\n')
}
const mf = ketcherLike('Brc1ccccc1')
ok(/^\s+\d+\s+\d+\s+4\s/m.test(mf), 'el molfile de prueba tiene enlaces aromáticos tipo 4, como los de Ketcher')
const frag = parseCanvas(mf).fragments[0]
ok(frag.formula === 'C6H5Br', `bromobenceno dibujado: la fórmula es C6H5Br (${frag.formula}), no C6H11Br`)
const info0 = await identifySmiles(frag.smiles)
ok(info0?.ok && info0.name === 'bromobenzene', `el SMILES del dibujo (${frag.smiles}) se identifica como bromobenceno`)

const buenos = CONOCIDOS.slice(0, 10)
for (const c of buenos) {
  const info = await identifySmiles(c.q)
  ok(info?.ok && info.cid === c.cid && info.name === c.n && sameFormula(info.localFormula, c.f) && info.inchikey === 'KEY-' + c.cid,
    `${c.q} → ${c.n} (${c.f}; OpenChemLib: ${info?.localFormula})`)
}
ok(buenos.slice(1).every(c => pedidos.includes(c.q)), 'el SMILES va a PubChem tal cual, por POST («/», «+», «@» y «#» no se estropean en la URL)')
ok(await getIUPACName('C[C@H](N)C(=O)O') === '(2S)-2-aminopropanoic acid', 'getIUPACName: nombre IUPAC verificado (con estereo)')
ok(await getCommonName('C1COCCN1') === 'Morpholine' && await getCommonName('COc1ccc(Br)cc1') === '4-Bromoanisole', 'getCommonName: nombre común verificado (Morpholine, 4-Bromoanisole)')
ok((await lookupBySMILES('c1ccncc1'))?.cid === 1049, 'lookupBySMILES: datos de PubChem solo tras verificar')

const avisosAntes = getUIState().toasts.length
const malo = await identifySmiles('Clc1ccccc1')
ok(malo && !malo.ok && malo.formula === 'C6H11Cl' && sameFormula(malo.localFormula, 'C6H5Cl'), 'fórmula distinta (C6H11Cl de PubChem frente a C6H5Cl del dibujo): no se acepta')
ok(await getIUPACName('Clc1ccccc1') === null && await getCommonName('Clc1ccccc1') === null && await lookupBySMILES('Clc1ccccc1') === null,
  'con la fórmula distinta no se usa el nombre (ni IUPAC, ni común, ni datos)')
const avisos = getUIState().toasts.slice(avisosAntes)
ok(avisos.length === 1 && /chlorocyclohexane \(C6H11Cl\).*C6H5Cl/.test(avisos[0].message) && avisos[0].type === 'warning', `se avisa una sola vez: «${avisos[0]?.message}»`)
const isomero = await identifySmiles('CCO')
ok(isomero && !isomero.ok && await getIUPACName('CCO') === null, 'misma fórmula pero otro esqueleto (etanol frente a dimetil éter): no se acepta')
ok(await getIUPACName('xx(') === null && await getIUPACName('') === null, 'SMILES vacío o que no se puede leer: null, sin errores')

console.log(`\n${ok.total()} comprobaciones OK`)
