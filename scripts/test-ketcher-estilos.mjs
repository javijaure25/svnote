#!/usr/bin/env node
/**
 * Estilos de Ketcher aislados: abrir y cerrar el editor químico NO cambia los colores
 * de la app. Antes, el CSS de Ketcher redefinía en :root --color-text-secondary (y
 * --color-background-primary): los textos grises se volvían azules hasta recargar.
 *   node scripts/test-ketcher-estilos.mjs [--dejar]
 */
import fs from 'node:fs'
import path from 'node:path'
import { contador, limpiar, invitarYEntrar, ROOT } from './lib/servidor-prueba.mjs'
import { abrirNavegador } from './lib/navegador.mjs'
import { servidorConApp, abrirApp } from './lib/app-prueba.mjs'
import { scopeKetcherCss, KETCHER_SCOPE } from '../src/lib/ketcherStyles.js'

const ok = contador()
const KEEP = process.argv.includes('--dejar')
const sleep = (ms) => new Promise(r => setTimeout(r, ms))

const css = fs.readFileSync(path.join(ROOT, 'node_modules/ketcher-react/dist/index.css'), 'utf8')
const appVars = new Set(['--color-text-secondary', '--color-background-primary'])
const out = scopeKetcherCss(css, (n) => appVars.has(n))
const rootBlocks = [...out.matchAll(/:root\{([^}]*)\}/g)].map(m => m[1]).join(';')
ok(!/--color-text-secondary\s*:/.test(rootBlocks) && !/--color-background-primary\s*:/.test(rootBlocks), 'las variables que la app ya tiene salen de :root')
ok(new RegExp(`\\.${KETCHER_SCOPE}\\{[^}]*--color-text-secondary:#167782`).test(out), `y pasan a valer solo dentro del editor (.${KETCHER_SCOPE})`)
ok(/:root\{[^}]*--color-background-canvas/.test(out), 'las demás variables de Ketcher siguen donde estaban (las usan sus menús)')
const src = fs.readFileSync(path.join(ROOT, 'src/components/ChemEditor.jsx'), 'utf8')
ok(!/import ['"]ketcher-react\/dist\/index\.css['"]/.test(src) && /index\.css\?inline/.test(src), 'el CSS de Ketcher ya no se carga tal cual en la página')

const nav = await abrirNavegador()
if (!nav) {
  console.log('  – SALTADA la parte del navegador: no hay Chrome ni Edge en este PC.')
  console.log(`\nOK (${ok.total()} comprobaciones)`)
  process.exit(0)
}

// Variables CSS que usa o define la app
const nombres = new Set()
;(function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (/\.(css|jsx?)$/.test(f)) for (const m of fs.readFileSync(p, 'utf8').matchAll(/(--color-[\w-]+)/g)) nombres.add(m[1]) } })(path.join(ROOT, 'src'))

const { carpeta, srv } = await servidorConApp('svnote-ketcher-css-')
try {
  const ada = srv.cliente()
  await ada.api('POST', '/auth/primer-admin', { email: 'ada.lovelace@example.org', password: 'example-pass-ada', full_name: 'Ada Lovelace' }, { expect: 200 })
  const marta = await invitarYEntrar(srv, ada, { email: 'marta@lab.es', nombre: 'Marta Ruiz' })
  await marta.db({ table: 'pages', op: 'insert', values: { title: 'Reacción colores' }, returning: true })
  const tab = await abrirApp(nav, srv, marta)
  await tab.esperar(`[...document.querySelectorAll('.sidebar .tree-row')].some(r => r.innerText.includes('Reacción colores'))`, 15000, 'página en la barra lateral')
  await tab.evaluar(`[...document.querySelectorAll('.sidebar .tree-row')].find(r => r.innerText.includes('Reacción colores')).click() || true`)
  await tab.esperar(`document.querySelector('.cv-edit-btn')`, 10000, 'página abierta')
  await sleep(800)

  // Foto de los colores: variables de la app y color calculado de lo que se ve
  const foto = () => tab.evaluar(`(() => {
    const cs = getComputedStyle(document.documentElement)
    const vars = Object.fromEntries(${JSON.stringify([...nombres])}.map(n => [n, cs.getPropertyValue(n).trim()]))
    const els = [...document.querySelectorAll('body *')].filter(e => e.offsetParent !== null && !e.closest('.chem-editor-overlay')).slice(0, 1500)
    const colores = els.map(e => { const s = getComputedStyle(e); return (e.className && typeof e.className === 'string' ? e.className.split(' ')[0] : e.tagName) + '|' + s.color + '|' + s.backgroundColor + '|' + s.borderColor })
    return { vars, colores }
  })()`)
  const antes = await foto()
  ok(antes.vars['--color-text-secondary'] && antes.colores.length > 50, `foto de antes: ${Object.keys(antes.vars).length} variables y ${antes.colores.length} elementos (texto secundario = ${antes.vars['--color-text-secondary']})`)

  await tab.pulsarSel('.cv-edit-btn')
  await tab.esperar(`window.ketcher && document.querySelector('.chem-editor-overlay')`, 60000, 'Ketcher cargado')
  await sleep(800)
  const dentro = await tab.evaluar(`getComputedStyle(document.querySelector('.chem-editor-overlay')).getPropertyValue('--color-text-secondary').trim()`)
  ok(dentro.toLowerCase() === '#167782', `dentro del editor, Ketcher sigue con sus colores (${dentro})`)
  const durante = await tab.evaluar(`getComputedStyle(document.documentElement).getPropertyValue('--color-text-secondary').trim()`)
  ok(durante === antes.vars['--color-text-secondary'], `con el editor abierto, la app no cambia (${durante})`)
  await tab.evaluar(`[...document.querySelectorAll('.chem-editor-actions .btn-secondary')].pop().click() || true`)
  await tab.esperar(`!document.querySelector('.chem-editor-overlay')`, 10000, 'editor cerrado')
  await sleep(800)

  const despues = await foto()
  const varsCambiadas = Object.keys(antes.vars).filter(k => antes.vars[k] !== despues.vars[k])
  ok(varsCambiadas.length === 0, `tras abrir y cerrar Ketcher, ninguna variable de color de la app cambia${varsCambiadas.length ? ': ' + varsCambiadas.map(k => `${k} ${antes.vars[k]} → ${despues.vars[k]}`).join(', ') : ''}`)
  const distintos = antes.colores.filter((c, i) => despues.colores[i] !== undefined && despues.colores[i] !== c)
  ok(antes.colores.length === despues.colores.length && distintos.length === 0, `ni el color calculado de ningún texto, fondo o borde (${antes.colores.length} elementos)${distintos.length ? ': ' + distintos.slice(0, 5).join(' ; ') : ''}`)
  ok(nav.errores.length === 0, `sin errores de JavaScript${nav.errores.length ? ': ' + nav.errores.join(' | ') : ''}`)
} finally {
  await nav.cerrar()
  await srv.parar()
  limpiar(carpeta.tmp, KEEP)
}
console.log(`\nOK (${ok.total()} comprobaciones)`)
