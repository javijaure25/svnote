#!/usr/bin/env node
/**
 * Editor químico, en un navegador de verdad:
 *   - una reacción con flecha (A + B → C) se guarda como RXN (antes Ketcher daba «cannot be saved as
 *     *.MOL due to reaction arrows» y se perdía el dibujo) y se vuelve a ver al recargar;
 *   - una molécula sin flecha se sigue guardando como molfile;
 *   - si algo falla al guardar, el editor NO se cierra, enseña el error y no se guarda nada.
 *   node scripts/test-editor.mjs [--dejar]
 */
import { contador, limpiar, invitarYEntrar } from './lib/servidor-prueba.mjs'
import { abrirNavegador } from './lib/navegador.mjs'
import { servidorConApp, abrirApp } from './lib/app-prueba.mjs'
import { parseCanvas } from '../src/lib/chemistry.js'

const ok = contador()
const KEEP = process.argv.includes('--dejar')
const sleep = (ms) => new Promise(r => setTimeout(r, ms))
const nav = await abrirNavegador()
if (!nav) {
  console.log('  – SALTADA: no hay Chrome ni Edge en este PC.')
  console.log('\nOK (0 comprobaciones; prueba de navegador saltada)')
  process.exit(0)
}

const { carpeta, srv } = await servidorConApp('svnote-editor-')
try {
  const ada = srv.cliente()
  await ada.api('POST', '/auth/primer-admin', { email: 'ada.lovelace@example.org', password: 'example-pass-ada', full_name: 'Ada Lovelace' }, { expect: 200 })
  const marta = await invitarYEntrar(srv, ada, { email: 'marta@lab.es', nombre: 'Marta Ruiz' })
  const proy = (await marta.db({ table: 'pages', op: 'insert', values: { title: 'Proyecto editor' }, returning: true })).data[0].id
  const rx = (await marta.db({ table: 'pages', op: 'insert', values: { title: 'Reacción ABC', parent_id: proy }, returning: true })).data[0].id
  const mol = (await marta.db({ table: 'pages', op: 'insert', values: { title: 'Molécula sola', parent_id: proy, position: 1 }, returning: true })).data[0].id
  const leer = async (id) => (await marta.api('GET', `/paginas/${id}`)).body

  const tab = await abrirApp(nav, srv, marta)
  const abrir = async (titulo) => {
    await tab.esperar(`[...document.querySelectorAll('.sidebar .tree-row')].some(r => r.innerText.includes('Proyecto editor'))`, 15000, 'proyecto en la barra lateral')
    const visible = await tab.evaluar(`[...document.querySelectorAll('.sidebar .tree-row')].some(r => r.innerText.trim().startsWith(${JSON.stringify(titulo)}))`)
    if (!visible) await tab.evaluar(`[...document.querySelectorAll('.sidebar .tree-row--project')].find(r => r.innerText.includes('Proyecto editor')).querySelector('.chevron, .tree-chevron')?.click() || true`)
    await tab.esperar(`[...document.querySelectorAll('.sidebar .tree-row')].some(r => r.innerText.trim().startsWith(${JSON.stringify(titulo)}))`, 5000, `«${titulo}» en la barra lateral`)
    await tab.evaluar(`[...document.querySelectorAll('.sidebar .tree-row')].find(r => r.innerText.trim().startsWith(${JSON.stringify(titulo)})).click() || true`)
    await tab.esperar(`document.querySelector('.cv-title')?.value === ${JSON.stringify(titulo)} || document.querySelector('.cv-title')?.innerText?.trim() === ${JSON.stringify(titulo)}`, 10000, `página «${titulo}»`)
  }
  const abrirEditor = async () => {
    await tab.pulsarSel('.cv-edit-btn')
    await tab.esperar(`window.ketcher && document.querySelector('.chem-editor-overlay')`, 60000, 'Ketcher cargado')
    await sleep(500)
  }
  const guardar = () => tab.pulsarSel('.chem-editor-actions .btn-primary')

  await abrir('Reacción ABC')
  await abrirEditor()
  await tab.evaluar(`window.ketcher.setMolecule('Brc1ccc(OC)cc1.C1COCCN1>>COc1ccc(cc1)N1CCOCC1').then(() => true)`)
  await tab.esperar(`window.ketcher.containsReaction()`, 10000, 'reacción dibujada')
  await guardar()
  await tab.esperar(`!document.querySelector('.chem-editor-overlay')`, 20000, 'el editor se cierra al guardar')
  await tab.esperar(`document.querySelector('.save-pill--saved')`, 15000, 'guardado')
  await sleep(500)
  let p = await leer(rx)
  const molfile = p.canvas?.molfile || ''
  ok(molfile.startsWith('$RXN'), 'una reacción con flecha se guarda como RXN (ya no da «cannot be saved as *.MOL»)')
  const cab = molfile.split('\n')[4] || ''
  ok(/^\s*2\s+1/.test(cab), `con 2 reactivos y 1 producto (cabecera RXN «${cab.trim()}»)`)
  ok((p.canvas?.ketcher_svg || '').includes('<svg'), 'y con su imagen')

  // Al recargar se vuelve a ver: los 3 compuestos en los chips y la reacción en el editor
  await tab.ir(`${srv.base}/`)
  await tab.esperar(`document.querySelector('.sidebar')`, 20000, 'app recargada')
  await abrir('Reacción ABC')
  await tab.esperar(`document.querySelectorAll('.cv-mol').length === 3`, 10000, 'las 3 moléculas del esquema tras recargar')
  const formulas = await tab.evaluar(`[...document.querySelectorAll('.cv-mol')].map(m => m.innerText.replace(/\\s+/g, ' '))`)
  ok(formulas.join(' | ').includes('C₇H₇BrO') || formulas.join(' | ').includes('C₇H₇OBr'), `al recargar se ve el esquema con sus 3 moléculas y las fórmulas bien (aromáticas): ${formulas.join(' | ')}`)
  const frags = parseCanvas(molfile).fragments.map(f => f.formula)
  ok(JSON.stringify(frags) === JSON.stringify(['C7H7OBr', 'C4H9NO', 'C11H15NO2']), `el RXN guardado no pierde la aromaticidad: ${frags.join(', ')}`)
  await abrirEditor()
  await tab.esperar(`window.ketcher.containsReaction()`, 15000, 'la reacción vuelve a salir en el editor')
  const flechas = await tab.evaluar(`window.ketcher.getKet().then(k => JSON.parse(k).root.nodes.filter(n => n.type === 'arrow').length)`)
  ok(flechas === 1, 'y el editor la abre con su flecha')

  await tab.evaluar(`(() => { window.ketcher.getKet = () => Promise.reject(new Error('fallo de prueba')); return true })()`)
  await guardar()
  await tab.esperar(`document.querySelector('.chem-editor-error')`, 10000, 'mensaje de error')
  ok(await tab.evaluar(`!!document.querySelector('.chem-editor-overlay')`), 'si falla al guardar, el editor NO se cierra')
  ok((await tab.evaluar(`document.querySelector('.chem-editor-error').innerText`)).includes('fallo de prueba'), 'y enseña el error')
  ok((await leer(rx)).canvas?.molfile === molfile, 'y no se guarda nada (la reacción de antes sigue igual)')
  await tab.pulsarSel('.chem-editor-actions .btn-secondary')
  await tab.esperar(`!document.querySelector('.chem-editor-overlay')`, 5000, 'cancelar cierra el editor')

  await abrir('Molécula sola')
  await abrirEditor()
  await tab.evaluar(`window.ketcher.setMolecule('COc1ccc(cc1)N1CCOCC1').then(() => true)`)
  await sleep(500)
  await guardar()
  await tab.esperar(`!document.querySelector('.chem-editor-overlay')`, 20000, 'el editor se cierra al guardar la molécula')
  await tab.esperar(`document.querySelector('.save-pill--saved')`, 15000, 'guardado')
  await sleep(500)
  p = await leer(mol)
  ok(/M {2}END/.test(p.canvas?.molfile || '') && !(p.canvas?.molfile || '').startsWith('$RXN'), 'una molécula sin flecha se sigue guardando como molfile')
  ok(nav.errores.length === 0, `sin errores de JavaScript en la página${nav.errores.length ? `: ${nav.errores.slice(0, 3).join(' | ')}` : ''}`)
  await tab.cerrar()
} finally {
  await srv.parar()
  await nav.cerrar()
  limpiar(carpeta.tmp, KEEP)
}
console.log(`\nOK (${ok.total()} comprobaciones)`)
