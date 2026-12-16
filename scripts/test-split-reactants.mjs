// Pruebas del problema «Ketcher pierde un reactivo» (benceno + ciclopentadieno sin «+»).
// Uso:  node scripts/test-split-reactants.mjs
//
//  1. normalizeRxn: un RXN con un reactivo de dos fragmentos → 2 reactivos.
//  2. Reproducción del camino real: KET sin «+» → RXN con Indigo (lo que hace
//     ketcher.getRxn()). Se espera que Indigo PIERDA una molécula (documenta el fallo).
//  3. buildRxnFromMolfile: el camino nuevo (molfile completo + X de la flecha) → 2 + 1.
import OCL from 'openchemlib'
import { createRequire } from 'module'
import { normalizeRxn, parseCanvas, buildRxnFromMolfile, countAtoms } from '../src/lib/chemistry.js'

const require = createRequire(import.meta.url)
let ok = true
const check = (cond, msg) => { console.log(`${cond ? '✓' : '✗'} ${msg}`); if (!cond) ok = false }

const BENZENE = 'c1ccccc1', CPD = 'C1=CCC=C1', PRODUCT = 'C1=CC2CC1C1C2C=CC=C1'

{
  console.log('\n1) normalizeRxn')
  const reactant = OCL.Molecule.fromSmiles(`${BENZENE}.${CPD}`); reactant.inventCoordinates()
  const product = OCL.Molecule.fromSmiles(PRODUCT); product.inventCoordinates()
  const rxn = `$RXN\n\n  prueba\n\n  1  1\n$MOL\n${reactant.toMolfile()}$MOL\n${product.toMolfile()}`
  check(parseCanvas(rxn).fragments.length === 2, 'antes: 1 reactivo «A.B» + 1 producto')
  const { text, splitCount } = normalizeRxn(rxn)
  check(splitCount === 1, `separa 1 molécula (splitCount=${splitCount})`)
  check(parseCanvas(text).fragments.filter(f => f.kind === 'Reactivo').length === 2, 'después: 2 reactivos')
}

{
  console.log('\n2) Indigo: KET sin «+» → RXN (lo que hacía ketcher.getRxn)')
  try {
    const factory = require('../node_modules/indigo-ketcher/indigo-ketcher-norender.js')
    const indigo = await factory()
    const opts = () => { const o = new indigo.MapStringString(); o.set('output-content-type', 'application/json'); return o }
    const conv = (s, fmt) => JSON.parse(indigo.convert(s, fmt, opts())).struct
    const ket = JSON.parse(conv(`${BENZENE}.${CPD}>>${PRODUCT}`, 'ket'))
    ket.root.nodes = ket.root.nodes.filter(n => n.type !== 'plus')   // el usuario no dibuja «+»
    const rxn = conv(JSON.stringify(ket), 'rxnfile')
    const frags = parseCanvas(rxn).fragments
    const reactantAtoms = frags.filter(f => f.kind === 'Reactivo').reduce((n, f) => n + f.mol.getAllAtoms(), 0)
    console.log(`   reactivos en el RXN de Indigo: ${frags.filter(f => f.kind === 'Reactivo').map(f => f.smiles).join(' | ')} (${reactantAtoms} átomos; deberían ser 11)`)
    check(reactantAtoms < 11, 'confirmado: Indigo descarta una molécula (por eso ya no se usa getRxn para reacciones)')
  } catch (e) {
    console.log('   (no se pudo cargar indigo-ketcher en Node; se omite)', e.message)
  }
}

{
  console.log('\n3) buildRxnFromMolfile (camino nuevo)')
  const place = (smiles, dx) => {
    const m = OCL.Molecule.fromSmiles(smiles); m.inventCoordinates()
    for (let i = 0; i < m.getAllAtoms(); i++) m.setAtomX(i, m.getAtomX(i) + dx)
    return m
  }
  const all = new OCL.Molecule(0, 0)
  all.addMolecule(place(BENZENE, 0))   // izquierda
  all.addMolecule(place(CPD, 4))       // izquierda, sin «+»
  all.addMolecule(place(PRODUCT, 14))  // derecha
  const molfile = all.toMolfile()
  const built = buildRxnFromMolfile(molfile, 9)   // flecha en x = 9
  check(!!built, 'devuelve un RXN')
  check(built?.nReactants === 2 && built?.nProducts === 1, `2 reactivos y 1 producto (${built?.nReactants} + ${built?.nProducts})`)
  const frags = parseCanvas(built.text).fragments
  check(frags.filter(f => f.kind === 'Reactivo').map(f => f.smiles).length === 2, `parseCanvas ve: ${frags.map(f => `${f.kind} ${f.smiles}`).join(' | ')}`)
  check(countAtoms(built.text) === countAtoms(molfile), `no se pierde ningún átomo (${countAtoms(built.text)} = ${countAtoms(molfile)})`)
}

console.log(ok ? '\nTodo OK' : '\nHAY FALLOS')
process.exit(ok ? 0 : 1)
