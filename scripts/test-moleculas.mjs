#!/usr/bin/env node
/**
 * Prueba de los datos de cada molécula.
 *   - Los datos (pestañas) de una molécula siguen a SU molécula (SMILES canónico), no a la posición.
 *   - La migración mueve los datos mal colocados (HRMS del producto en el reactivo) y guarda copia.
 *   - El proyecto de ejemplo pone HRMS, p.f. y HPLC en el producto (3a), no en el reactivo (1a).
 * Carpeta de datos TEMPORAL.  node scripts/test-moleculas.mjs [--dejar]
 */
import fs from 'node:fs'
import path from 'node:path'
import { contador, carpetaTemporal, arrancarServidor, limpiar } from './lib/servidor-prueba.mjs'
import { paginaEjemplo } from './lib/ejemplos.mjs'
import { getDemoCanvas } from '../src/store/demoData.js'
import { fragmentKeys, remapFragIndexes, remapFragKeyed, realignStoredTabs, canonicalKey } from '../src/lib/fragTabs.js'
import { masaDe } from '../server/moleculas.mjs'
import OCL from 'openchemlib'

const ok = contador()
const KEEP = process.argv.includes('--dejar')
const ANISOL = canonicalKey('COc1ccc(Br)cc1'), MORF = canonicalKey('C1COCCN1'), PROD = canonicalKey('COc1ccc(N2CCOCC2)cc1')

ok(JSON.stringify(remapFragIndexes(['a', 'b', 'c'], ['c', 'a', 'b'])) === '{"0":1,"1":2,"2":0}', 'remapFragIndexes: cada molécula a su nueva posición')
ok(JSON.stringify(remapFragIndexes(['a', 'b'], ['a', 'b'])) === '{}' && JSON.stringify(remapFragIndexes(['a', 'b', 'c'], ['a', 'c'])) === '{"2":1}', 'sin cambios: nada; quitar una: las demás se recolocan')
ok(JSON.stringify(remapFragIndexes(['a', 'x', 'a'], ['a', 'a', 'x'])) === '{"1":2,"2":1}', 'una molécula repetida: se emparejan en orden')
const byFrag = { 'P::-1': ['rxn'], 'P::0': ['de-a'], 'P::2': ['de-c'], 'Q::0': ['otra'] }
const r = remapFragKeyed(byFrag, 'P', { 0: 1, 2: 0 })
const ordenado = (o) => JSON.stringify(Object.keys(o).sort().map(k => [k, o[k]]))
ok(ordenado(r) === ordenado({ 'P::-1': ['rxn'], 'Q::0': ['otra'], 'P::1': ['de-a'], 'P::0': ['de-c'] }), 'remapFragKeyed: el estado de la app se reordena (la reacción y otras páginas, igual)')
const fusion = remapFragKeyed({ 'P::0': ['se-fue'], 'P::1': ['llega'] }, 'P', { 1: 0 })
ok(fusion['P::0'].join() === 'se-fue,llega', 'si dos acaban en el mismo sitio, se juntan (no se pierde ninguna pestaña)')
ok(masaDe('194.1176 [M+H]⁺ (C₁₁H₁₆NO₂)') === 194.1176 && masaDe('HRMS: 216,0995') === 216.0995 && masaDe('') === null, 'masaDe: lee la masa del HRMS')

// Molfile con las tres moléculas en otro orden (producto primero)
const molfileDe = (smilesList) => {
  const mol = new OCL.Molecule(0, 0)
  smilesList.forEach(s => { const m = OCL.Molecule.fromSmiles(s); m.inventCoordinates(); mol.addMolecule(m) })
  return mol.toMolfile()
}
const DEMO = getDemoCanvas()
const REORDENADO = molfileDe(['COc1ccc(N2CCOCC2)cc1', 'C1COCCN1', 'COc1ccc(Br)cc1'])
ok(fragmentKeys(DEMO).join() === [ANISOL, MORF, PROD].join() && fragmentKeys(REORDENADO).join() === [PROD, MORF, ANISOL].join(), 'fragmentKeys: SMILES canónico de cada molécula del dibujo')
const tabsMem = [{ frag_idx: 2, tab_type: 'characterization' }, { frag_idx: 0, tab_type: 'notes' }, { frag_idx: -1, tab_type: 'procedure' }]
realignStoredTabs(tabsMem, DEMO, REORDENADO)
ok(tabsMem[0].frag_idx === 0 && tabsMem[0].frag_smiles === PROD && tabsMem[1].frag_idx === 2 && tabsMem[1].frag_smiles === ANISOL && tabsMem[2].frag_idx === -1, 'realignStoredTabs: el producto pasa a la posición 0 con sus datos; la reacción no se toca')
const borrado = [{ frag_idx: 0, tab_type: 'rmn', frag_smiles: PROD }]
realignStoredTabs(borrado, '', REORDENADO.replace(/.*/s, molfileDe(['C1COCCN1', 'COc1ccc(N2CCOCC2)cc1'])))
ok(borrado[0].frag_idx === 1, 'dibujo borrado y vuelto a dibujar: vale el SMILES guardado en la pestaña')

const carpeta = carpetaTemporal('svnote-moleculas-')
const { datos, tmp } = carpeta
fs.mkdirSync(path.join(datos, 'paginas'), { recursive: true })
const ID_MAL = '00000000-0000-4000-8000-0000000000a1', ID_BIEN = '00000000-0000-4000-8000-0000000000a2', ID_CHOCA = '00000000-0000-4000-8000-0000000000a3'
const charProducto = (id) => ({ id, frag_idx: 0, tab_type: 'characterization', tab_order: 0, deleted_at: null, data: { fields: { hrms_calc: '194.1176 [M+H]⁺ (C₁₁H₁₆NO₂)', hrms_found: '194.1180' }, extraFields: [{ id: 'e1', optKey: 'mp', label: 'mp', value: '51–53 °C' }] } })
const pagina = (id, tabs) => ({ ...paginaEjemplo({ id, autor: 'u-x', parent_id: null, batch: 'X-' + id.slice(-2) }), title: 'Buchwald ' + id.slice(-2), canvas: { molfile: DEMO, ketcher_svg: null }, tabs })
const paginas = {
  [ID_MAL]: pagina(ID_MAL, [
    { id: 'rx', frag_idx: -1, tab_type: 'procedure', tab_order: 0, deleted_at: null, data: { text: 'proc' } },
    charProducto('c-mal'),
    { id: 'h-mal', frag_idx: 0, tab_type: 'hplc', tab_order: 1, deleted_at: null, data: { analyses: [] } },
    { id: 'n-mal', frag_idx: 0, tab_type: 'rmn', tab_order: 2, deleted_at: null, data: { files: [] } },
  ]),
  [ID_BIEN]: pagina(ID_BIEN, [{ ...charProducto('c-bien'), frag_idx: 2 }]),
  [ID_CHOCA]: pagina(ID_CHOCA, [charProducto('c-choca'), { id: 'c-ya', frag_idx: 2, tab_type: 'characterization', tab_order: 0, deleted_at: null, data: { fields: { rf: '0.3' } } }]),
}
for (const [id, p] of Object.entries(paginas)) fs.writeFileSync(path.join(datos, 'paginas', `${id}.svnote.json`), JSON.stringify(p))
const leer = (id) => JSON.parse(fs.readFileSync(path.join(datos, 'paginas', `${id}.svnote.json`), 'utf8'))
const lab = () => { try { return JSON.parse(fs.readFileSync(path.join(datos, 'laboratorio.json'), 'utf8')) } catch { return {} } }
const esperar = async (cond, ms = 5000) => { const t0 = Date.now(); while (!cond() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 50)); return cond() }

let srv = await arrancarServidor(carpeta)
try {
  ok(await esperar(() => lab().migraciones_moleculas?.length === 1 && leer(ID_MAL).tabs.find(t => t.id === 'c-mal').frag_idx === 2), 'al arrancar se revisan los datos de las moléculas (migraciones_moleculas)')
  const mal = leer(ID_MAL).tabs
  const t = (id) => mal.find(x => x.id === id)
  ok(['c-mal', 'h-mal', 'n-mal'].every(id => t(id).frag_idx === 2 && t(id).frag_idx_antes === 0 && t(id).frag_smiles === PROD), 'HRMS, p.f., HPLC y RMN del producto pasan de 1a (reactivo) a 3a (producto), con frag_idx_antes')
  ok(t('rx').frag_idx === -1 && !('frag_smiles' in t('rx')) && t('c-mal').data.extraFields[0].value === '51–53 °C', 'la pestaña de la reacción no se toca y los datos llegan enteros')
  const bien = leer(ID_BIEN).tabs[0]
  ok(bien.frag_idx === 2 && bien.frag_idx_antes === undefined && bien.frag_smiles === PROD, 'lo que ya estaba bien no se mueve (solo se le apunta su SMILES)')
  const choca = leer(ID_CHOCA).tabs
  ok(choca.find(x => x.id === 'c-choca').frag_idx === 0 && choca.find(x => x.id === 'c-ya').frag_idx === 2, 'si la molécula buena ya tiene una caracterización, no se mueve nada…')
  const nota = lab().migraciones_moleculas[0]
  ok(nota.movidas.length === 1 && nota.movidas[0].pagina === ID_MAL && nota.movidas[0].de === 0 && nota.movidas[0].a === 2 && nota.dudosas.length === 1 && nota.dudosas[0].pagina === ID_CHOCA, '… y queda apuntado como dudoso; lo movido, con página, de y a')
  const copia = JSON.parse(fs.readFileSync(path.join(nota.copia, `${ID_MAL}.svnote.json`.replace('.svnote', '')), 'utf8'))
  ok(nota.copia.startsWith(path.join(tmp, 'datos_copias')) && copia.tabs.find(x => x.id === 'c-mal').frag_idx === 0 && !fs.existsSync(path.join(nota.copia, `${ID_BIEN}.json`)), 'copia de la página tal como estaba, en datos_copias/antes-de-migrar-moleculas-…')
  ok(fs.existsSync(path.join(nota.copia, '_copia.json')), 'la copia tiene _copia.json (sale en la lista de copias)')
} finally { await srv.parar() }

srv = await arrancarServidor(carpeta)
try {
  await new Promise(r => setTimeout(r, 600))
  ok(lab().migraciones_moleculas.length === 1, 'al arrancar otra vez no hay nada nuevo (no se apunta otra vez, ni lo dudoso)')

  const ada = srv.cliente()
  await ada.api('POST', '/auth/primer-admin', { email: 'ada.lovelace@example.org', password: 'example-pass-ada', full_name: 'Ada' }, { expect: 200 })
  const P = (await ada.db({ table: 'pages', op: 'insert', values: { title: 'Reacción' }, returning: true })).data[0]
  await ada.db({ table: 'canvases', op: 'insert', values: { page_id: P.id, molfile: DEMO } })
  const T = (await ada.db({ table: 'tabs_data', op: 'insert', values: { page_id: P.id, frag_idx: 2, tab_type: 'characterization', data: { fields: { hrms_found: '194.1180' } } }, returning: true })).data[0]
  const N = (await ada.db({ table: 'tabs_data', op: 'insert', values: { page_id: P.id, frag_idx: 0, tab_type: 'notes', data: { text: 'anisol' } }, returning: true })).data[0]
  ok(T.frag_smiles === PROD && N.frag_smiles === ANISOL, 'al crear una pestaña se guarda el SMILES de su molécula')
  await ada.db({ table: 'canvases', op: 'update', values: { molfile: REORDENADO }, filters: [{ col: 'page_id', op: 'eq', val: P.id }] })
  const tabs = (await ada.db({ table: 'tabs_data', op: 'select', filters: [{ col: 'page_id', op: 'eq', val: P.id }] })).data
  ok(tabs.find(x => x.id === T.id).frag_idx === 0 && tabs.find(x => x.id === N.id).frag_idx === 2, 'se reordena el dibujo (producto primero): la caracterización sigue al producto y la nota al anisol')

  await ada.api('POST', '/demo/convertir', {}, { expect: 200 })
  const todas = (await ada.db({ table: 'tabs_data', op: 'select' })).data
  const demoChar = todas.filter(x => x.tab_type === 'characterization' && x.data?.fields?.hrms_found === '194.1180' && x.page_id !== P.id)
  const demoHplc = todas.filter(x => x.tab_type === 'hplc')
  ok(demoChar.length === 1 && demoChar[0].frag_idx === 2 && demoChar[0].frag_smiles === PROD, 'ejemplo: HRMS y p.f. en 3a (el producto), no en 1a')
  ok(demoHplc.length === 1 && demoHplc[0].frag_idx === 2, 'ejemplo: el HPLC también en 3a')
  console.log(`\nOK (${ok.total()} comprobaciones)`)
} finally {
  await srv.parar()
  limpiar(tmp, KEEP)
}
