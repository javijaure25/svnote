#!/usr/bin/env node
/**
 * Caracterización, en la página de reacción y en la ficha del Scope:
 *   - Rf, Ion, Fórmula del ion, Calc., Encontrado, p.f.… son campos de UNA línea (unos 32 px), no
 *     cuadros de 160 px; las etiquetas a la izquierda y centradas en altura;
 *   - «Aparece en» va DEBAJO y a todo el ancho, en los dos sitios;
 *   - «Fórmula del ion» tiene un ejemplo gris genérico y «Calcular» la rellena con la de ESTA
 *     molécula y el «Calc.» con su masa exacta;
 *   - la ficha del Scope tiene una sola barra de scroll.
 *   node scripts/test-caracterizacion.mjs [--dejar]
 */
import { contador, limpiar, invitarYEntrar } from './lib/servidor-prueba.mjs'
import { abrirNavegador } from './lib/navegador.mjs'
import { servidorConApp, abrirApp } from './lib/app-prueba.mjs'
import { ionMass, ionFormula } from '../src/lib/formula.js'

const ok = contador()
const KEEP = process.argv.includes('--dejar')
const sleep = (ms) => new Promise(r => setTimeout(r, ms))

ok(ionMass('C11H15NO2', '[M+H]⁺') === '194.1176' && ionMass('C11H15NO2', '[M+Na]+') === '216.0995', 'masa exacta del ion: [M+H]⁺ 194.1176 y [M+Na]⁺ 216.0995')
ok(ionMass('C11H15NO2', '[M–H]⁻') === '192.1030' && ionMass('C11H15NO2', '[M+2H]2+') === '97.5624', '[M–H]⁻ 192.1030 y [M+2H]²⁺ 97.5624 (m/z)')
ok(ionFormula('C11H15NO2', '[M+2H]²⁺') === 'C₁₁H₁₇NO₂²⁺' && ionMass('', '[M+H]+') === '' && ionMass('C11H15NO2', 'raro') === '', 'carga 2+ y, si no se entiende, vacío')

const nav = await abrirNavegador()
if (!nav) {
  console.log('  – SALTADA la parte del navegador: no hay Chrome ni Edge en este PC.')
  console.log(`\nOK (${ok.total()} comprobaciones)`)
  process.exit(0)
}

// Medidas de la caracterización dentro de `raiz`
const medir = (raiz) => `(() => {
  const r = document.querySelector(${JSON.stringify(raiz)})
  const split = r?.querySelector('.charz-split')
  if (!split) return null
  const inputs = [...split.querySelectorAll('.charz-table input.charz-td-input, .charz-table select')]
  const cols = split.querySelectorAll(':scope > .charz-col')
  const a = cols[0].getBoundingClientRect(), b = cols[1].getBoundingClientRect()
  const etiquetas = [...split.querySelectorAll('.charz-td-label')].map(td => getComputedStyle(td))
  return {
    altos: inputs.map(i => Math.round(i.getBoundingClientRect().height)),
    textareas: split.querySelectorAll('.charz-table textarea').length,
    debajo: b.top >= a.bottom - 1, mismoAncho: Math.abs(a.width - b.width) < 2 && Math.abs(a.left - b.left) < 2,
    titulo: cols[1].querySelector('.charz-col-title')?.innerText || '',
    etiquetas: etiquetas.every(s => s.textAlign === 'left' || s.textAlign === 'start') && etiquetas.every(s => s.verticalAlign === 'middle'),
    ejemplo: split.querySelector('.charz-with-btn input')?.placeholder || '',
  }
})()`

const { carpeta, srv } = await servidorConApp('svnote-caracterizacion-')
try {
  const ada = srv.cliente()
  await ada.api('POST', '/auth/primer-admin', { email: 'ada.lovelace@example.org', password: 'example-pass-ada', full_name: 'Ada Lovelace' }, { expect: 200 })
  const marta = await invitarYEntrar(srv, ada, { email: 'marta@lab.es', nombre: 'Marta Ruiz' })
  const tab = await abrirApp(nav, srv, marta)

  await tab.esperar(`[...document.querySelectorAll('.sidebar .tree-row')].some(r => r.innerText.includes('Buchwald'))`, 20000, 'proyecto de ejemplo')
  const filaRx = `[...document.querySelectorAll('.sidebar .tree-row')].find(r => r.innerText.includes('morfolina'))`
  if (!(await tab.evaluar(`!!${filaRx}`))) await tab.evaluar(`[...document.querySelectorAll('.sidebar .tree-row')].find(r => r.innerText.includes('Buchwald')).querySelector('.chevron, .tree-chevron')?.click() || true`)
  await tab.esperar(`!!${filaRx}`, 5000, 'reacción de ejemplo')
  await tab.evaluar(`${filaRx}.click() || true`)
  await tab.esperar(`document.querySelectorAll('.cv-mol').length === 3`, 15000, 'esquema')
  await tab.evaluar(`document.querySelectorAll('.cv-mol')[2].click() || true`)
  await tab.esperar(`document.querySelectorAll('.panel-frag-chip').length >= 4`, 15000, 'chips')

  const panelTab = (re) => `[...document.querySelectorAll('.panel-tab')].find(t => ${re}.test(t.innerText))`
  await tab.evaluar(`document.querySelectorAll('.panel-frag-chip')[3].click() || true`)
  await tab.esperar(`!!${panelTab('/Caracteriz|Characteriz/')}`, 10000, 'pestaña Caracterización')
  await tab.evaluar(`${panelTab('/Caracteriz|Characteriz/')}.click() || true`)
  await tab.esperar(`document.querySelector('.charz-split')`, 10000, 'caracterización abierta')
  await sleep(400)
  const m1 = await tab.evaluar(medir('body'))
  ok(m1.textareas === 0 && m1.altos.length >= 6 && m1.altos.every(h => h >= 28 && h <= 36), `página de reacción: campos de una línea (${m1.altos.join(', ')} px), sin cuadros grandes`)
  ok(m1.etiquetas, 'las etiquetas, a la izquierda y centradas en altura con su campo')
  ok(m1.debajo && m1.mismoAncho && /Aparece en|Reported in/i.test(m1.titulo), '«Aparece en» va debajo y a todo el ancho')
  ok(/\[M\+H\]⁺ → C₁₁H₁₆NO₂⁺/.test(m1.ejemplo), `«Fórmula del ion» con ejemplo gris genérico («${m1.ejemplo}»)`)

  // «Calcular»: con [M+Na]⁺
  await tab.escribir('.charz-split tr:nth-child(5) input', '[M+Na]⁺')
  await tab.pulsarSel('.charz-calc-btn')
  await tab.esperar(`document.querySelector('.charz-with-btn input').value !== ''`, 5000, 'fórmula calculada')
  const calc = await tab.evaluar(`(() => { const ins = [...document.querySelectorAll('.charz-split .charz-table input.charz-td-input')]; return { formula: document.querySelector('.charz-with-btn input').value, calc: ins[ins.indexOf(document.querySelector('.charz-with-btn input')) + 1].value } })()`)
  ok(calc.formula === 'C₁₁H₁₅NNaO₂⁺' && calc.calc === '216.0995', `«Calcular» rellena la fórmula de ESTA molécula para el ion elegido (${calc.formula}) y su masa exacta (${calc.calc})`)

  await tab.evaluar(`document.querySelectorAll('.panel-frag-chip')[0].click() || true`)
  await tab.esperar(`!!${panelTab('/Scope/')}`, 10000, 'pestaña Scope')
  await tab.evaluar(`${panelTab('/Scope/')}.click() || true`)
  await tab.esperar(`document.querySelector('.scope-card')`, 10000, 'tarjetas del Scope')
  await tab.evaluar(`document.querySelector('.scope-card').click() || true`)
  await tab.esperar(`[...document.querySelectorAll('.smod-tab')].some(t => /Caracteriz|Characteriz/.test(t.innerText))`, 10000, 'ficha del Scope')
  await tab.evaluar(`[...document.querySelectorAll('.smod-tab')].find(t => /Caracteriz|Characteriz/.test(t.innerText)).click() || true`)
  await tab.esperar(`document.querySelector('.smod-modal .charz-split')`, 10000, 'caracterización en la ficha')
  await tab.evaluar(`[...document.querySelectorAll('.smod-modal .charz-chip')].slice(0, 3).forEach(b => b.click()) || true`) // p.f., p.eb., [α]D
  await sleep(500)
  const m2 = await tab.evaluar(medir('.smod-modal'))
  ok(m2.textareas === 0 && m2.altos.length >= 9 && m2.altos.every(h => h >= 28 && h <= 36), `ficha del Scope: también de una línea, con p.f. y los demás (${m2.altos.join(', ')} px)`)
  ok(m2.debajo && m2.mismoAncho && m2.etiquetas, 'y «Aparece en» debajo, con el mismo componente')
  const barras = await tab.evaluar(`[...document.querySelectorAll('.smod-modal, .smod-modal *')].filter(e => { const s = getComputedStyle(e); return /(auto|scroll)/.test(s.overflowY) && e.offsetParent !== null && !e.closest('.charz-table') }).map(e => e.className)`)
  ok(barras.length <= 1, `una sola zona con barra de scroll vertical en la ficha (${barras.join(' | ') || 'ninguna'})`)
  ok(nav.errores.length === 0, `sin errores de JavaScript (${nav.errores.slice(0, 2).join(' | ')})`)
} finally {
  await nav.cerrar()
  await srv.parar()
  limpiar(carpeta.tmp, KEEP)
}
console.log(`\nOK (${ok.total()} comprobaciones)`)
process.exit(0)
