#!/usr/bin/env node
/**
 * Espectros.
 *   - La pestaña RMN de una molécula y la ficha del Scope enseñan sus adjuntos, también los
 *     guardados con la forma antigua (files: [...], nmrText: 'texto'), que antes no se veían
 *     aunque la lista de Espectros sí los encontraba.
 *   - ya no hay visor. «Espectros» es una lista de archivos (nombre, tipo, fecha,
 *     reacción o molécula) con «Abrir con…», «Ir a la reacción» y «Descargar»; «Ir a la
 *     reacción» enseña su pestaña, con su núcleo y el archivo resaltado.
 *   - tras recargar, la lista sale llena sin abrir ninguna reacción.
 * Con el proyecto de ejemplo (que guarda el RMN de 3a y del Scope con la forma antigua).
 *   node scripts/test-espectros.mjs [--dejar]
 */
import { contador, limpiar, invitarYEntrar } from './lib/servidor-prueba.mjs'
import { abrirNavegador } from './lib/navegador.mjs'
import { servidorConApp, abrirApp } from './lib/app-prueba.mjs'
import { normalizeNmrData, nmrHasData, nucleusFromName, nucleusOfFile } from '../src/lib/nmrData.js'

const ok = contador()
const KEEP = process.argv.includes('--dejar')
const sleep = (ms) => new Promise(r => setTimeout(r, ms))

const f1 = { id: 'a', name: '1H_prod.jdx' }, f2 = { id: 'b', name: 'prod_13C.jdx' }, f3 = { id: 'c', name: 'F19-prod.mnova' }
const viejo = normalizeNmrData({ files: [f1, f2, f3], nmrText: 'δ 7.2 (d, 2H)' })
ok(viejo.attachments['¹H'][0] === f1 && viejo.attachments['¹³C'][0] === f2 && viejo.attachments['¹⁹F'][0] === f3, 'forma antigua files: [...]: cada archivo a su núcleo (por el nombre; si no dice, ¹H)')
ok(viejo.nmrText['¹H'] === 'δ 7.2 (d, 2H)' && viejo.manualNuclei.join() === '¹H,¹³C,¹⁹F', 'nmrText como texto → ¹H; y se ven los núcleos que tienen algo')
ok(normalizeNmrData({ text: 'Scope antiguo' }).nmrText['¹H'] === 'Scope antiguo', 'Scope antiguo (text) → ¹H')
const nuevo = { attachments: { '¹H': [f1] }, nmrText: { '¹H': 'x' }, files: [f1] }
ok(normalizeNmrData(nuevo).attachments['¹H'].length === 1, 'la forma actual no cambia y no se duplica nada')
ok(nmrHasData({ files: [f1] }) && nmrHasData({ nmrText: 'x' }) && !nmrHasData({ text: '', files: [] }) && !nmrHasData(null), 'nmrHasData: hay RMN en cualquier forma')
ok(nucleusFromName('31P{1H}.jdx') === '³¹P' && nucleusFromName('espectro.jdx') === '¹H' && nucleusOfFile({ files: [f2] }, 'b') === '¹³C', 'núcleo por el nombre del archivo y núcleo de un archivo')

const nav = await abrirNavegador()
if (!nav) {
  console.log('  – SALTADA la parte del navegador: no hay Chrome ni Edge en este PC.')
  console.log(`\nOK (${ok.total()} comprobaciones)`)
  process.exit(0)
}

const { carpeta, srv } = await servidorConApp('svnote-espectros-')
try {
  const ada = srv.cliente()
  await ada.api('POST', '/auth/primer-admin', { email: 'ada.lovelace@example.org', password: 'example-pass-ada', full_name: 'Ada Lovelace' }, { expect: 200 })
  const marta = await invitarYEntrar(srv, ada, { email: 'marta@lab.es', nombre: 'Marta Ruiz' })
  const tab = await abrirApp(nav, srv, marta)
  const JDX = '1H_NMR_4-methoxyphenylmorpholine.jdx'

  await tab.esperar(`[...document.querySelectorAll('.sidebar .tree-row')].some(r => r.innerText.includes('Buchwald'))`, 20000, 'proyecto de ejemplo en la barra lateral')
  const filaRx = `[...document.querySelectorAll('.sidebar .tree-row')].find(r => r.innerText.includes('morfolina'))`
  if (!(await tab.evaluar(`!!${filaRx}`))) await tab.evaluar(`[...document.querySelectorAll('.sidebar .tree-row')].find(r => r.innerText.includes('Buchwald')).querySelector('.chevron, .tree-chevron')?.click() || true`)
  await tab.esperar(`!!${filaRx}`, 5000, 'reacción de ejemplo')
  await tab.evaluar(`${filaRx}.click() || true`)
  await tab.esperar(`document.querySelectorAll('.cv-mol').length === 3`, 15000, 'esquema con 3 moléculas')
  await tab.evaluar(`document.querySelectorAll('.cv-mol')[2].click() || true`)
  await tab.esperar(`document.querySelectorAll('.panel-frag-chip').length >= 4`, 15000, 'chips de las moléculas')

  const panelTab = (re) => `[...document.querySelectorAll('.panel-tab')].find(t => ${re}.test(t.innerText))`
  await tab.evaluar(`document.querySelectorAll('.panel-frag-chip')[3].click() || true`) // 3a
  await tab.esperar(`!!${panelTab('/RMN|NMR/')}`, 10000, 'pestaña RMN del producto')
  await tab.evaluar(`${panelTab('/RMN|NMR/')}.click() || true`)
  await tab.esperar(`document.querySelector('.rmn-wrapper')`, 10000, 'pestaña RMN abierta')
  const rmn = await tab.evaluar(`({ files: [...document.querySelectorAll('.rmn-wrapper .file-name')].map(e => e.innerText), text: document.querySelector('.rmn-text')?.value || '', nuc: document.querySelector('.rmn-tab-item.active')?.innerText || '' })`)
  ok(rmn.files.includes(JDX), `la pestaña RMN de la molécula enseña su espectro (${rmn.files.join(', ') || 'ninguno'})`)
  ok(rmn.text.length > 20 && rmn.nuc.startsWith('¹H'), 'y su texto de RMN, en ¹H')
  const tarjeta = await tab.evaluar(`(() => { const r = [...document.querySelectorAll('.rmn-wrapper .file-card')].find(c => c.querySelector('.file-name')?.innerText === ${JSON.stringify(JDX)}); return r ? { tipo: r.dataset.ftype, meta: r.querySelector('.file-meta').innerText, visor: !!document.querySelector('.stab-root, .sv-jdx-bar') } : null })()`)
  ok(tarjeta?.tipo === 'jcamp' && /JCAMP-DX/.test(tarjeta.meta) && !tarjeta.visor, `cada archivo es una tarjeta con su tipo (${tarjeta?.meta || '—'}) y ya no hay visor`)
  ok(await tab.evaluar(`[...document.querySelectorAll('.rmn-wrapper .file-card')].every(c => c.querySelector('.fa-icon-btn[aria-label^="Descargar"], .fa-icon-btn[aria-label^="Download"]'))`), 'y todas tienen «Descargar»')

  await tab.evaluar(`document.querySelectorAll('.panel-frag-chip')[0].click() || true`)
  await tab.esperar(`!!${panelTab('/Scope/')}`, 10000, 'pestaña Scope')
  await tab.evaluar(`${panelTab('/Scope/')}.click() || true`)
  await tab.esperar(`document.querySelector('.scope-card')`, 10000, 'tarjetas del Scope')
  const chip = await tab.evaluar(`document.querySelector('.scope-card')?.innerText || ''`)
  ok(!/Falta RMN|Missing NMR/.test(chip), 'la tarjeta del Scope no dice que le falta el RMN (lo tiene)')
  await tab.evaluar(`document.querySelector('.scope-card').click() || true`)
  await tab.esperar(`[...document.querySelectorAll('.smod-tab')].some(t => /RMN|NMR/.test(t.innerText))`, 10000, 'la ficha abre con su pestaña RMN')
  await tab.evaluar(`[...document.querySelectorAll('.smod-tab')].find(t => /RMN|NMR/.test(t.innerText)).click() || true`)
  await tab.esperar(`[...document.querySelectorAll('.rmn-wrapper .file-name')].some(e => e.innerText === ${JSON.stringify(JDX)})`, 10000, 'adjunto en la ficha')
  ok(true, 'la ficha del Scope enseña su espectro adjunto')
  await tab.tecla('Escape')
  await sleep(300)

  await tab.evaluar(`[...document.querySelectorAll('.sidebar-nav-item')].find(b => /Espectros|Spectra/.test(b.innerText)).click() || true`)
  await tab.esperar(`document.querySelectorAll('.spectra-item').length >= 2`, 10000, 'lista de Espectros')
  const lista = await tab.evaluar(`[...document.querySelectorAll('.spectra-item')].map(e => e.innerText)`)
  const iRmn = lista.findIndex(t => t.includes(JDX) && /·\s*(RMN|NMR)\s*$/.test(t))
  ok(iRmn >= 0, 'la lista de Espectros tiene el de la pestaña RMN')
  const fila = await tab.evaluar(`(() => { const li = document.querySelectorAll('.spectra-item')[${iRmn}]; return { tipo: li.dataset.ftype, meta: li.querySelector('.trash-item-meta').innerText, ir: !!li.querySelector('.spectra-go'), bajar: !!li.querySelector('.fa-icon-btn[aria-label^="Descargar"], .fa-icon-btn[aria-label^="Download"]') } })()`)
  ok(fila.tipo === 'jcamp' && /JCAMP-DX/.test(fila.meta) && /morfolina/i.test(fila.meta) && fila.ir && fila.bajar, `cada fila: tipo, fecha y reacción o molécula, con «Ir a la reacción» y «Descargar» (${fila.meta})`)
  await tab.evaluar(`document.querySelectorAll('.spectra-item')[${iRmn}].querySelector('.spectra-go').click() || true`)
  await tab.esperar(`document.querySelector('.rmn-wrapper .file-row--focus')`, 10000, 'archivo resaltado')
  ok((await tab.evaluar(`document.querySelector('.file-row--focus .file-name').innerText`)) === JDX, 'y en la reacción sale su pestaña RMN con ESE archivo resaltado')

  await tab.ir(`${srv.base}/`)
  await tab.esperar(`document.querySelector('.sidebar') && [...document.querySelectorAll('.sidebar-nav-item')].some(b => /Espectros|Spectra/.test(b.innerText))`, 20000, 'app recargada')
  await tab.evaluar(`[...document.querySelectorAll('.sidebar-nav-item')].find(b => /Espectros|Spectra/.test(b.innerText)).click() || true`)
  await tab.esperar(`document.querySelectorAll('.spectra-item').length >= 2`, 10000, 'lista de Espectros tras recargar')
  const tras = await tab.evaluar(`[...document.querySelectorAll('.spectra-item')].map(e => e.innerText)`)
  ok(tras.length === lista.length && tras.some(t => t.includes(JDX)), `tras recargar, Espectros lista los archivos de TODAS las páginas (${tras.length}), pedidos al servidor`)
  ok(nav.errores.length === 0, `sin errores de JavaScript${nav.errores.length ? ': ' + nav.errores.join(' | ') : ''}`)
  console.log(`\nOK (${ok.total()} comprobaciones)`)
} finally {
  await nav.cerrar()
  await srv.parar()
  limpiar(carpeta.tmp, KEEP)
}
