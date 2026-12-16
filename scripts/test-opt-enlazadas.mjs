#!/usr/bin/env node
/**
 * Optimización con ejecuciones de OTRA reacción, en un navegador:
 * al recargar, la tabla carga las ejecuciones enlazadas aunque la reacción de origen no se
 * haya abierto. Antes decía «3 linked runs no longer exist» aunque existían.
 * Una ejecución que de verdad no existe sigue avisándose (con el texto ya traducido y bien escrito).
 *   node scripts/test-opt-enlazadas.mjs [--dejar]
 */
import { contador, limpiar, invitarYEntrar } from './lib/servidor-prueba.mjs'
import { abrirNavegador } from './lib/navegador.mjs'
import { servidorConApp, abrirApp } from './lib/app-prueba.mjs'
import { paginaEjemplo } from './lib/ejemplos.mjs'
import { getDemoCanvas } from '../src/store/demoData.js'
import { buildOptTable } from '../src/lib/optimization.js'

const ok = contador()
const KEEP = process.argv.includes('--dejar')

const d = { version: 2, source: 'multi', allRuns: false, refs: [{ pageId: 'A', runId: 'r1' }], manualRows: [], manualColumns: [] }
const sinCargar = buildOptTable(d, { pageId: 'B', pages: [{ id: 'A' }, { id: 'B' }], getTabsForFrag: () => [], isTabsReady: () => false })
ok(sinCargar.rows[0].pending && !sinCargar.rows[0].missing, 'buildOptTable: si la reacción aún no se ha cargado, la fila está «cargando», no «borrada»')
const cargada = buildOptTable(d, { pageId: 'B', pages: [{ id: 'A' }, { id: 'B' }], getTabsForFrag: () => [], isTabsReady: () => true })
ok(cargada.rows[0].missing, 'ya cargada y sin esa ejecución: sí falta')

const nav = await abrirNavegador()
if (!nav) {
  console.log('  – SALTADA la parte del navegador: no hay Chrome ni Edge en este PC.')
  console.log(`\nOK (${ok.total()} comprobaciones)`)
  process.exit(0)
}

const { carpeta, srv } = await servidorConApp('svnote-opt-')
try {
  const ada = srv.cliente()
  await ada.api('POST', '/auth/primer-admin', { email: 'ada.lovelace@example.org', password: 'example-pass-ada', full_name: 'Ada Lovelace' }, { expect: 200 })
  const marta = await invitarYEntrar(srv, ada, { email: 'marta@lab.es', nombre: 'Marta Ruiz' })
  const ins = async (table, values) => (await marta.db({ table, op: 'insert', values, returning: true })).data[0]
  const proy = (await ins('pages', { title: 'Proyecto opt' })).id
  const A = (await ins('pages', { title: 'Suzuki origen', parent_id: proy })).id
  const B = (await ins('pages', { title: 'Tabla de optimización', parent_id: proy, position: 1 })).id
  await ins('tabs_data', { page_id: A, frag_idx: -1, tab_type: 'reaction-data', data: paginaEjemplo().tabs[0].data })
  await ins('canvases', { page_id: B, molfile: getDemoCanvas() })
  await ins('tabs_data', { page_id: B, frag_idx: -1, tab_type: 'optimization', data: {
    version: 2, source: 'multi', allRuns: false, manualRows: [], manualColumns: [],
    refs: [{ pageId: A, runId: 'r1' }, { pageId: A, runId: 'r2' }, { pageId: A, runId: 'no-existe' }],
  } })

  // Se abre directamente la tabla (B), sin abrir la reacción de origen (A)
  const tab = await abrirApp(nav, srv, marta)
  await tab.esperar(`[...document.querySelectorAll('.sidebar .tree-row')].some(r => r.innerText.includes('Proyecto opt'))`, 15000, 'proyecto')
  const fila = `[...document.querySelectorAll('.sidebar .tree-row')].find(r => r.innerText.includes('Tabla de optimización'))`
  if (!(await tab.evaluar(`!!${fila}`))) await tab.evaluar(`[...document.querySelectorAll('.sidebar .tree-row')].find(r => r.innerText.includes('Proyecto opt')).querySelector('.chevron, .tree-chevron')?.click() || true`)
  await tab.esperar(`!!${fila}`, 5000, 'página de la tabla')
  await tab.evaluar(`${fila}.click() || true`)
  await tab.esperar(`document.querySelector('.cv-arrow')`, 15000, 'esquema de la reacción')
  await tab.evaluar(`document.querySelector('.cv-arrow').click() || true`)
  await tab.esperar(`[...document.querySelectorAll('.panel-tab')].some(t => /Optimi/.test(t.innerText))`, 10000, 'pestaña Optimización')
  await tab.evaluar(`[...document.querySelectorAll('.panel-tab')].find(t => /Optimi/.test(t.innerText)).click() || true`)
  await tab.esperar(`document.querySelectorAll('.opt-tr').length >= 3 && ![...document.querySelectorAll('.opt-tr')].some(r => /Cargando|Loading/.test(r.innerText))`, 15000, 'tabla cargada')
  const filas = await tab.evaluar(`[...document.querySelectorAll('.opt-tr')].map(r => r.innerText.replace(/\\s+/g, ' '))`)
  ok(filas.some(f => f.includes('MFG-001') && f.includes('77 %')) && filas.some(f => f.startsWith('Escala') && f.includes('100')), `las dos ejecuciones de la otra reacción salen con sus datos (MFG-001 con 77 %, Escala a 100 °C): ${filas.slice(0, 2).join(' | ')}`)
  const aviso = await tab.evaluar(`document.querySelector('.opt2-gone-banner')?.innerText || ''`)
  ok(/^1 ejecución enlazada ya no existe/.test(aviso), `solo avisa de la que de verdad no existe: «${aviso.split('\n')[0]}»`)
  ok(aviso.includes('(se borró la ejecución o su reacción).') && !aviso.includes('se borró o se borró'), 'el aviso está bien escrito')
  ok(await tab.evaluar(`[...document.querySelectorAll('.opt2-go')].every(b => b.innerText.trim() === 'ir') && document.querySelectorAll('.opt2-go').length === 2`), 'el botón «ir» de cada ejecución (traducido)')
  ok(nav.errores.length === 0, `sin errores de JavaScript${nav.errores.length ? ': ' + nav.errores.join(' | ') : ''}`)
  console.log(`\nOK (${ok.total()} comprobaciones)`)
} finally {
  await nav.cerrar()
  await srv.parar()
  limpiar(carpeta.tmp, KEEP)
}
