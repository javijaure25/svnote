#!/usr/bin/env node
/**
 * Página de otra persona, en un navegador: se ve IGUAL que una propia
 * (esquema dibujado, chips, pestañas, ejecuciones con batch, scope, espectros), en solo
 * lectura. Nada de lista de datos, «#2», «extraFields» ni «The scheme has no saved image».
 * Se puede mirar todo (moléculas, pestañas, ejecuciones) y no se guarda nada.
 *   node scripts/test-pagina-ajena.mjs [--dejar]
 */
import { contador, limpiar, invitarYEntrar } from './lib/servidor-prueba.mjs'
import { abrirNavegador } from './lib/navegador.mjs'
import { servidorConApp, abrirApp } from './lib/app-prueba.mjs'

const ok = contador()
const KEEP = process.argv.includes('--dejar')
const sleep = (ms) => new Promise(r => setTimeout(r, ms))
const nav = await abrirNavegador()
if (!nav) {
  console.log('  – SALTADA: no hay Chrome ni Edge en este PC.')
  console.log('\nOK (0 comprobaciones; prueba de navegador saltada)')
  process.exit(0)
}

const { carpeta, srv } = await servidorConApp('svnote-ajena-')
try {
  const ada = srv.cliente()
  await ada.api('POST', '/auth/primer-admin', { email: 'ada.lovelace@example.org', password: 'example-pass-ada', full_name: 'Ada Lovelace' }, { expect: 200 })
  const marta = await invitarYEntrar(srv, ada, { email: 'marta@lab.es', nombre: 'Marta Ruiz' })
  // Marta tiene la reacción de ejemplo (la demo convertida en páginas suyas)
  const conv = (await marta.api('POST', '/demo/convertir', {}, { expect: 200 })).body
  const idRx = (await Promise.all(conv.paginas.map(async id => (await marta.api('GET', `/paginas/${id}`)).body))).find(p => p.title.includes('morfolina')).id
  const antes = JSON.stringify((await marta.api('GET', `/paginas/${idRx}`)).body)

  // Ada la abre desde LABORATORIO › Marta Ruiz
  const tab = await abrirApp(nav, srv, ada)
  await tab.evaluar(`document.querySelector('.lab-section-header').click() || true`)
  await tab.esperar(`[...document.querySelectorAll('.lab-person')].some(b => b.innerText.includes('Marta'))`, 10000, 'Marta en LABORATORIO')
  await tab.evaluar(`[...document.querySelectorAll('.lab-person')].find(b => b.innerText.includes('Marta')).click() || true`)
  await tab.esperar(`[...document.querySelectorAll('.lab-reaction')].some(b => b.innerText.includes('morfolina'))`, 5000, 'la reacción de Marta')
  await tab.evaluar(`[...document.querySelectorAll('.lab-reaction')].find(b => b.innerText.includes('morfolina')).click() || true`)
  await tab.esperar(`document.querySelector('.page-readonly .cv-mol')`, 15000, 'página de Marta')
  await sleep(500)

  const vista = await tab.evaluar(`({
    banda: document.querySelector('.labpage-band')?.innerText || '',
    mols: document.querySelectorAll('.page-readonly .cv-mol').length,
    runs: [...document.querySelectorAll('.page-readonly .cv-run')].map(b => b.innerText.trim()),
    titulo: document.querySelector('.page-readonly .cv-title')?.value,
    tituloRO: document.querySelector('.page-readonly .cv-title')?.readOnly,
    editar: !!document.querySelector('.page-readonly .cv-edit-btn, .page-readonly .cv-more-btn, .page-readonly .panel-tab-add, .page-readonly .cv-tag-input, .page-readonly .cv-run-add'),
    chips: document.querySelectorAll('.page-readonly .panel-frag-chip').length,
    pestanas: [...document.querySelectorAll('.page-readonly .panel-tab')].map(t => t.innerText.trim()),
    texto: document.querySelector('.page-readonly').innerText,
  })`)
  ok(/Reacción de Marta Ruiz · solo lectura/.test(vista.banda), `franja: «${vista.banda.split('\n')[0]}»`)
  ok(vista.mols === 3 && vista.titulo?.includes('morfolina') && vista.tituloRO, 'el esquema dibujado (3 moléculas) y el título, sin poder cambiarlo')
  ok(vista.runs.length === 3 && vista.runs.some(r => /^MR-\d{3}/.test(r)), `las ejecuciones con su batch, como en una propia (${vista.runs.join(', ')})`)
  ok(vista.chips === 4 && vista.pestanas.includes('Datos de reacción') && vista.pestanas.includes('Scope'), `chips (Reacción + 3 moléculas) y pestañas (${vista.pestanas.join(', ')})`)
  ok(!vista.editar, 'sin botones de editar (estructura, ⋯, añadir pestaña, etiquetas, nueva ejecución)')
  ok(!/extraFields|#2|The scheme has no saved image|El esquema no tiene imagen|Page not found|Página no encontrada/.test(vista.texto), 'nada de lista de datos, «#2», «extraFields» ni «no saved image»')

  await tab.evaluar(`[...document.querySelectorAll('.page-readonly .panel-tab')].find(t => t.innerText.trim() === 'Scope').click() || true`)
  await tab.esperar(`document.querySelectorAll('.page-readonly .scope-card').length === 20`, 10000, 'las 20 entradas del Scope')
  ok(true, 'el Scope, con sus 20 entradas')
  // Ejecuciones: se puede mirar otra (solo en memoria)
  await tab.evaluar(`[...document.querySelectorAll('.page-readonly .panel-tab')].find(t => t.innerText.trim() === 'Datos de reacción').click() || true`)
  await tab.esperar(`document.querySelector('.page-readonly .panel-content input')`, 10000, 'datos de reacción')
  await tab.evaluar(`document.querySelectorAll('.page-readonly .cv-run')[0].click() || true`)
  await sleep(300)
  ok(await tab.evaluar(`document.querySelectorAll('.page-readonly .cv-run')[0].classList.contains('active')`), 'se puede mirar otra ejecución')
  const campos = await tab.evaluar(`[...document.querySelectorAll('.page-readonly .panel-content input:not([type]), .page-readonly .panel-content input[type=text], .page-readonly .panel-content textarea')].map(e => e.readOnly)`)
  ok(campos.length > 0 && campos.every(Boolean), `los campos se ven pero no se pueden cambiar (${campos.length} campos, todos de solo lectura)`)
  // Producto 3a: su RMN con el espectro
  await tab.evaluar(`document.querySelectorAll('.page-readonly .panel-frag-chip')[3].click() || true`)
  await tab.esperar(`[...document.querySelectorAll('.page-readonly .panel-tab')].some(t => /RMN/.test(t.innerText))`, 10000, 'pestañas del producto')
  await tab.evaluar(`[...document.querySelectorAll('.page-readonly .panel-tab')].find(t => /RMN/.test(t.innerText)).click() || true`)
  await tab.esperar(`[...document.querySelectorAll('.page-readonly .file-name')].some(e => e.innerText.endsWith('.jdx'))`, 10000, 'espectro del producto')
  ok(await tab.evaluar(`[...document.querySelectorAll('.page-readonly .panel-content .fa-btn, .page-readonly .panel-content .fa-icon-btn.danger')].every(b => b.offsetParent === null) && !!document.querySelector('.page-readonly .file-card .fa-icon-btn[aria-label^="Descargar"]')`), 'el espectro del producto (se puede descargar o abrir; no se puede subir ni borrar)')

  // Escribir no hace nada y no se guarda nada
  await tab.evaluar(`(() => { const t = document.querySelector('.page-readonly .rmn-text'); t.focus(); return true })()`)
  await tab.escribir('.page-readonly .rmn-text', 'texto nuevo').catch(() => {})
  await sleep(1500)
  const despues = JSON.stringify((await marta.api('GET', `/paginas/${idRx}`)).body)
  ok(despues === antes, 'la página de Marta no ha cambiado (no se guarda nada)')
  ok(nav.errores.length === 0, `sin errores de JavaScript${nav.errores.length ? ': ' + nav.errores.join(' | ') : ''}`)
  console.log(`\nOK (${ok.total()} comprobaciones)`)
} finally {
  await nav.cerrar()
  await srv.parar()
  limpiar(carpeta.tmp, KEEP)
}
