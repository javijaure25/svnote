#!/usr/bin/env node
/**
 * Inventario: «Compuestos sintetizados» con el MISMO buscador que los contenedores.
 *   1. Módulo: buildSynthesized saca solo los productos (no los reactivos) y las entradas del Scope,
 *      una fila por lote (cada ejecución con producto obtenido), con nombre, fórmula, MW y autor;
 *      el nombre se busca en todos los nombres (tabla, PubChem, Scope) sin mayúsculas ni tildes.
 *   2. En la app, los dos buscadores: por nombre (con y sin tildes, sinónimos) y por estructura con
 *      Ketcher (Subestructura, Exacta, Similitud); la misma tabla, la tarjeta al pasar el ratón,
 *      el mismo aviso sin resultados, y sin CAS en los sintetizados.
 * Datos propios en una carpeta temporal (no usa la demo).
 *   node scripts/test-sintetizados.mjs [--dejar]
 */
import OCL from 'openchemlib'
import { contador, invitarYEntrar, limpiar } from './lib/servidor-prueba.mjs'
import { servidorConApp, abrirApp } from './lib/app-prueba.mjs'
import { abrirNavegador } from './lib/navegador.mjs'
import { buildSynthesized, matchesName } from '../src/lib/synthesized.js'
import { matchesStructure } from '../src/lib/structureSearch.js'

const ok = contador()
const KEEP = process.argv.includes('--dejar')
const sleep = (ms) => new Promise(r => setTimeout(r, ms))

const rxn = (smis, nR) => OCL.Reaction.fromMolecules(smis.map(s => { const m = OCL.Molecule.fromSmiles(s); m.inventCoordinates(); return m }), nR).toRxn()
const fila = (id, name, smiles, mw, amount, unit, role, extra = {}) => ({ id, name, cas: '', smiles, cid: '', mw, amount, unit, density: '', obtained: '', obtainedUnit: 'mg', solventVol: '', isLimiting: false, role, extra: {}, ...extra })
const ejecucion = (id, batch, obtenido) => ({
  id, batch, fecha: '2026-12-01', nombre: '', condiciones: { temp: '100', time: '16', extras: [] }, rendimiento: null, obtenido: null, notas: '',
  tabla: { extraCols: [], rows: [
    fila(`${id}-1`, '4-Bromoanisol', 'COc1ccc(Br)cc1', '187.04', '93.5', 'mg', 'reactivo', { isLimiting: true }),
    fila(`${id}-2`, 'Morfolina', 'C1COCCN1', '87.12', '52.3', 'mg', 'reactivo'),
    fila(`${id}-3`, '4-(4-Metoxifenil)morfolina', 'COc1ccc(N2CCOCC2)cc1', '193.25', '', 'mg', 'producto', { obtained: obtenido }),
  ] },
})

const { carpeta, srv } = await servidorConApp('svnote-sintetizados-')
let nav = null
try {
  const ada = srv.cliente()
  await ada.api('POST', '/auth/primer-admin', { email: 'ada.lovelace@example.org', password: 'example-pass-ada', full_name: 'Ada Lovelace' }, { expect: 200 })
  const marta = await invitarYEntrar(srv, ada, { email: 'marta@lab.es', nombre: 'Marta Ruiz' })

  // Una reacción con dos ejecuciones (dos lotes del producto) y un Scope con dos entradas
  const proj = crypto.randomUUID(), page = crypto.randomUUID()
  await marta.db({ table: 'pages', op: 'insert', values: { id: proj, user_id: marta.id, parent_id: null, title: 'Aminaciones', position: 1, is_folder: true } })
  await marta.db({ table: 'pages', op: 'insert', values: { id: page, user_id: marta.id, parent_id: proj, title: 'Arilación de la morfolina', position: 2, batch_id: 'MR-007', is_folder: false } })
  await marta.db({ table: 'canvases', op: 'insert', values: { page_id: page, user_id: marta.id, molfile: rxn(['COc1ccc(Br)cc1', 'C1COCCN1', 'COc1ccc(N2CCOCC2)cc1'], 2) } })
  await marta.db({ table: 'tabs_data', op: 'insert', values: { id: crypto.randomUUID(), page_id: page, user_id: marta.id, frag_idx: -1, tab_type: 'reaction-data', tab_order: 0,
    data: { runs: [ejecucion('run-1', 'MR-007', '74.5'), ejecucion('run-2', 'MR-008', '88.0'), ejecucion('run-3', 'MR-009', '')], activeRunId: 'run-1' } } })
  await marta.db({ table: 'tabs_data', op: 'insert', values: { id: crypto.randomUUID(), page_id: page, user_id: marta.id, frag_idx: -1, tab_type: 'scope', tab_order: 1,
    data: { entries: [
      { id: 's1', label: '3b', name: 'Ácido 4-morfolinobenzoico', yield: '71', smiles: 'OC(=O)c1ccc(N2CCOCC2)cc1', conditions: '' },
      { id: 's2', label: '3c', name: '1-Fenilpiperidina', yield: '64', smiles: 'C1CCN(CC1)c1ccccc1', conditions: '' },
    ] } } })
  // Nombre de PubChem guardado del producto (sinónimo en inglés)
  await marta.api('POST', '/db', { table: 'compound_data', op: 'upsert', values: { user_id: marta.id, canonical_smiles: 'COc1ccc(N2CCOCC2)cc1', names: { pubchem: '4-(4-Methoxyphenyl)morpholine', iupac: '4-(4-methoxyphenyl)morpholine' } }, onConflict: 'user_id,canonical_smiles' }, { expect: 200 })
  // Inventario: dos frascos (con acento y sinónimo)
  await marta.db({ table: 'lab_inventory', op: 'insert', values: { name: 'Ácido benzoico', synonyms: ['Benzoic acid'], smiles: 'OC(=O)c1ccccc1', cas: '65-85-0', unit: 'g', current_amount: 50, total_amount: 100 } })
  await marta.db({ table: 'lab_inventory', op: 'insert', values: { name: 'Morfolina', smiles: 'C1COCCN1', cas: '110-91-8', unit: 'mL', current_amount: 500, total_amount: 1000 } })

  const pages = (await marta.db({ table: 'pages', op: 'select' })).data.filter(p => !p.deleted_at)
  const canvases = Object.fromEntries((await marta.db({ table: 'canvases', op: 'select' })).data.map(c => [c.page_id, c.molfile]))
  const tabs = (await marta.db({ table: 'tabs_data', op: 'select' })).data
  const compoundData = (await marta.db({ table: 'compound_data', op: 'select' })).data
  const items = buildSynthesized({ pages, canvases, tabs, compoundData, batchOf: (id) => pages.find(p => p.id === id)?.batch_id || '', author: 'Marta Ruiz' })
  const prod = items.filter(i => i.source === 'canvas')
  ok(prod.length === 2 && prod.map(i => i.batch).sort().join() === 'MR-007,MR-008', `el producto sale una vez por lote con producto obtenido (${prod.map(i => i.batch).join(', ')}); la ejecución sin obtener, no`)
  ok(!items.some(i => i.formula === 'C7H7BrO' || i.formula === 'C4H9NO'), 'los reactivos (4-bromoanisol, morfolina) no son «sintetizados»')
  ok(items.filter(i => i.source === 'scope').length === 2, 'y las dos entradas del Scope')
  const p0 = prod[0]
  ok(p0.name === '4-(4-Metoxifenil)morfolina' && p0.formula === 'C11H15NO2' && Math.abs(p0.mw - 193.25) < 0.05 && p0.author === 'Marta Ruiz' && p0.pageTitle === 'Arilación de la morfolina',
    `cada fila: nombre de la tabla, fórmula, MW, autor y reacción (${p0.name}, ${p0.formula}, ${p0.mw.toFixed(2)})`)
  const porNombre = (q) => items.filter(i => matchesName([i.name, ...i.names], q)).length
  ok(porNombre('metoxifenil') === 2 && porNombre('METHOXYPHENYL') === 2, 'por nombre: el de la tabla y el de PubChem (en inglés), sin mayúsculas')
  ok(porNombre('acido 4-morfolino') === 1 && porNombre('Ácido') === 1 && porNombre('3c') === 1, 'sin tildes («acido» encuentra «Ácido…») y por la etiqueta del Scope')
  const porEstructura = (modo, smi) => items.filter(i => matchesStructure(modo, smi, i.smiles)).length
  ok(porEstructura('substructure', 'C1COCCN1') === 3, 'subestructura «morfolina»: los 2 lotes y el ácido del Scope')
  ok(porEstructura('exact', 'COc1ccc(N2CCOCC2)cc1') === 2, 'exacta: solo los 2 lotes del producto')
  ok(porEstructura('similarity', 'COc1ccc(N2CCOCC2)cc1') >= 2 && porEstructura('similarity', 'C1CCN(CC1)c1ccccc1') >= 1, 'similitud')

  nav = await abrirNavegador()
  if (!nav) {
    console.log('  – SALTADA la parte del navegador: no hay Chrome ni Edge en este PC.')
  } else {
    const tab = await abrirApp(nav, srv, marta)
    // Al arrancar, la app puede abrir aún la página de inicio: se pulsa hasta que sale el inventario
    for (let i = 0; i < 20 && !(await tab.evaluar(`!!document.querySelector('.inv-nav')`)); i++) {
      await tab.evaluar(`[...document.querySelectorAll('.sidebar-nav-item')].find(b => /Inventario|Inventory/.test(b.innerText)).click() || true`)
      await sleep(750)
    }
    await tab.esperar(`document.querySelector('.inv-nav')`, 15000, 'inventario')
    const irA = async (texto) => {
      await tab.evaluar(`[...document.querySelectorAll('.inv-nav-item')].find(b => b.innerText.includes(${JSON.stringify(texto)})).click() || true`)
      await tab.esperar(`document.querySelector('.inv-search .inv-table')`, 15000, texto)
      await sleep(300)
    }
    const fijar = async (sel, valor) => tab.evaluar(`(() => { const i = document.querySelector(${JSON.stringify(sel)}); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, ${JSON.stringify(valor)}); i.dispatchEvent(new Event('input', { bubbles: true })); return true })()`)
    const buscarNombre = async (q) => {
      await fijar('.inv-field-name input', q)
      await tab.evaluar(`document.querySelector('.inv-search .inv-btn-primary').click() || true`)
      await sleep(400)
      return leer()
    }
    // Al entrar, la app copia también la demo: se cuentan solo las filas de la reacción de la prueba
    const RX = 'Arilación de la morfolina'
    const leer = async () => {
      const r = await tab.evaluar(`({ filas: [...document.querySelectorAll('.inv-table tbody tr')].filter(tr => !tr.querySelector('.inv-empty')).map(tr => [...tr.cells].map(c => c.innerText.trim())), nombres: [...document.querySelectorAll('.inv-table .inv-name')].map(e => e.innerText), vacio: document.querySelector('.inv-empty')?.innerText || '', chip: document.querySelector('.inv-struct-chip')?.innerText || '' })`)
      const mias = r.filas.filter(c => c.includes(RX))
      return { ...r, n: r.filas.length, mias, nm: mias.length, nombresMios: mias.map(c => c[1]) }
    }
    const limpiarForm = async () => { await tab.evaluar(`[...document.querySelectorAll('.inv-search .inv-btn-ghost')].find(b => /Limpiar|Clear/.test(b.innerText)).click() || true`); await sleep(300) }
    const buscarEstructura = async (modo, smiles) => {
      await tab.evaluar(`[...document.querySelectorAll('.inv-search .inv-btn')].find(b => /estructura|Structure search/i.test(b.innerText)).click() || true`)
      await tab.esperar(`document.querySelector('.ui-popover-item')`, 5000, 'menú de estructura')
      await tab.evaluar(`[...document.querySelectorAll('.ui-popover-item')][${['substructure', 'exact', 'similarity'].indexOf(modo)}].click() || true`)
      await tab.esperar(`window.ketcher && document.querySelector('.chem-editor-overlay')`, 60000, 'Ketcher')
      await sleep(500)
      await tab.evaluar(`window.ketcher.setMolecule(${JSON.stringify(smiles)}).then(() => true)`)
      await sleep(500)
      await tab.evaluar(`document.querySelector('.chem-editor-actions .btn-primary').click() || true`)
      await tab.esperar(`!document.querySelector('.chem-editor-overlay')`, 15000, 'Ketcher cerrado')
      await sleep(500)
      return leer()
    }

    await irA('Buscar')
    let r = await buscarNombre('acido benzoico')
    ok(r.n === 1 && r.nombres[0] === 'Ácido benzoico', 'contenedores, por nombre sin tildes: «acido benzoico» → Ácido benzoico')
    r = await buscarNombre('BENZOIC')
    ok(r.n === 1, 'y por sinónimo («Benzoic acid»)')
    await limpiarForm()
    r = await buscarEstructura('substructure', 'c1ccccc1')
    ok(r.n === 1 && r.nombres[0] === 'Ácido benzoico' && /Subestructura/.test(r.chip), `contenedores, por estructura con Ketcher (Subestructura de benceno): ${r.nombres.join(', ')}`)
    await limpiarForm()

    await irA('Compuestos sintetizados')
    await tab.esperar(`document.querySelector('[data-testid="synth-search"]')`, 15000, 'buscador de sintetizados')
    const cab = await tab.evaluar(`[...document.querySelectorAll('[data-testid="synth-search"] .inv-table thead th')].map(t => t.innerText.trim())`)
    ok(cab.join('|').toLowerCase() === 'lote|nombre|fórmula|mw|autor|reacción', `columnas: ${cab.join(', ')}`)
    const sinCas = await tab.evaluar(`!/\\bCAS\\b/.test(document.querySelector('.inv-main').innerText) && !document.querySelector('.inv-main .inv-cas')`)
    ok(sinCas, 'sin campo ni columna CAS')
    ok(await tab.evaluar(`!!document.querySelector('[data-testid="synth-search"] form.inv-panel .inv-field-name') && document.querySelectorAll('.inv-main table.inv-table').length === 1`), 'el mismo formulario y la misma tabla que los contenedores')
    r = await buscarNombre('')
    ok(r.nm === 4, `todos: 2 lotes del producto y 2 del Scope (${r.nm} de la reacción; ${r.n} en total con la demo)`)
    const fila1 = await tab.evaluar(`[...document.querySelectorAll('.inv-table tbody tr')].map(tr => [...tr.cells].map(c => c.innerText.trim())).find(c => c[0] === 'MR-008')`)
    ok(fila1 && fila1[1] === '4-(4-Metoxifenil)morfolina' && fila1[2] === 'C₁₁H₁₅NO₂' && /^193[.,]2/.test(fila1[3]) && fila1[4] === 'Marta Ruiz' && fila1[5] === 'Arilación de la morfolina', `una fila: ${fila1?.join(' · ')}`)
    r = await buscarNombre('methoxyphenyl')
    ok(r.nm === 2 && r.nombresMios.every(n => n === '4-(4-Metoxifenil)morfolina'), 'por nombre de PubChem (en inglés): los 2 lotes')
    r = await buscarNombre('ACIDO 4-morfolino')
    ok(r.nm === 1 && r.nombresMios[0].includes('Ácido 4-morfolinobenzoico'), 'sin tildes ni mayúsculas: el ácido del Scope')
    // La tarjeta al pasar el ratón
    await tab.encima('.inv-table .inv-name')
    await tab.esperar(`document.querySelector('.inv-hovercard .inv-hover-svg svg')`, 5000, 'tarjeta de la estructura')
    ok(true, 'la tarjeta con la estructura sale al pasar el ratón')
    r = await buscarNombre('zzz-no-existe')
    ok(r.n === 0 && r.vacio === 'Ningún compuesto coincide con la búsqueda.', `sin resultados, el mismo aviso: «${r.vacio}»`)
    await limpiarForm()
    r = await buscarEstructura('substructure', 'C1COCCN1')
    ok(r.nm === 3 && /Subestructura/.test(r.chip), `por estructura (Subestructura de morfolina): ${r.nm} de la reacción (los 2 lotes y el ácido; no el reactivo)`)
    await limpiarForm()
    r = await buscarEstructura('exact', 'COc1ccc(N2CCOCC2)cc1')
    ok(r.nm === 2 && r.mias.every(c => c[2] === 'C₁₁H₁₅NO₂') && /exacta/i.test(r.chip), `Exacta: los 2 lotes del producto (${r.nm}; «${r.chip}»)`)
    await limpiarForm()
    r = await buscarEstructura('similarity', 'C1CCN(CC1)c1ccccc1')
    ok(r.nombresMios.some(n => n.includes('Fenilpiperidina')) && /Similitud/.test(r.chip), `Similitud: ${r.nombresMios.join(', ')}`)
    // El nombre lleva a la reacción
    await limpiarForm()
    await buscarNombre('')
    await tab.evaluar(`[...document.querySelectorAll('.inv-table .inv-link')].find(b => b.innerText.includes('Arilación')).click() || true`)
    await tab.esperar(`document.querySelectorAll('.cv-mol').length === 3`, 15000, 'la reacción abierta')
    ok(true, 'la columna Reacción abre la reacción')
    ok(nav.errores.length === 0, `sin errores de JavaScript${nav.errores.length ? ': ' + nav.errores.join(' | ') : ''}`)
  }
  console.log(`\nOK (${ok.total()} comprobaciones)`)
} finally {
  if (nav) await nav.cerrar()
  await srv.parar()
  limpiar(carpeta.tmp, KEEP)
}
