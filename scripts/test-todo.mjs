#!/usr/bin/env node
/**
 * Lanza TODAS las pruebas automáticas (scripts/test-*.mjs) una tras otra.
 *   node scripts/test-todo.mjs
 *
 * Cada prueba tiene un tiempo máximo (5 minutos, o SVNOTE_TEST_MAX en segundos).
 * Si se pasa, se marca como fallida («colgada»), se cierran ella y TODOS los procesos que
 * abrió (su servidor, su Chrome…) y se sigue con la siguiente. Se ve el tiempo de cada una.
 *
 * Opciones:
 *   --rapido          solo las pruebas sin navegador (unos segundos)
 *   --solo a,b        solo esas pruebas (test-a.mjs, test-b.mjs; vale con o sin «test-» y «.mjs»)
 *   --a-la-vez N      cuántas a la vez (por defecto: la mitad de los núcleos; las de navegador, de 2 en 2)
 * La app se compila UNA vez antes (y no se recompila si src/ no ha cambiado desde la última vez).
 */
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { compilarApp } from './lib/app-prueba.mjs'

const DIR = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))
const MAX_MS = (Number(process.env.SVNOTE_TEST_MAX) || 300) * 1000
// Las que recorren la app entera en un navegador tardan más (no están colgadas): su propio máximo
const MAX_PROPIO = { 'test-app-idioma.mjs': 600 }

const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null }
const RAPIDO = process.argv.includes('--rapido')
const SOLO = (arg('--solo') || '').split(',').map(s => s.trim()).filter(Boolean)
  .map(s => `test-${s.replace(/^test-/, '').replace(/\.mjs$/, '')}.mjs`)
const A_LA_VEZ = Math.max(1, Number(arg('--a-la-vez')) || Math.ceil(os.cpus().length / 2))
const NAV_A_LA_VEZ = Math.min(2, A_LA_VEZ)

const usaNavegador = (f) => /lib\/(navegador|app-prueba)\.mjs/.test(fs.readFileSync(path.join(DIR, f), 'utf8'))
let tests = fs.readdirSync(DIR).filter(f => /^test-.*\.mjs$/.test(f) && f !== 'test-todo.mjs').sort()
if (SOLO.length) {
  const faltan = SOLO.filter(s => !tests.includes(s))
  if (faltan.length) { console.error(`No existen: ${faltan.join(', ')}`); process.exit(2) }
  tests = SOLO
}
if (RAPIDO) tests = tests.filter(t => !usaNavegador(t))

/** Cierra un proceso y todos sus hijos (solo ese árbol, nada más) */
function cerrarArbol(child) {
  if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
  else { try { process.kill(-child.pid, 'SIGKILL') } catch { child.kill('SIGKILL') } }
}

function lanzar(t, maxMs) {
  return new Promise((resolve) => {
    const t0 = Date.now()
    const child = spawn(process.execPath, [path.join(DIR, t)], { detached: process.platform !== 'win32' })
    let salida = ''
    child.stdout.on('data', d => { salida += d })
    child.stderr.on('data', d => { salida += d })
    let colgada = false
    const timer = setTimeout(() => { colgada = true; cerrarArbol(child) }, maxMs)
    child.on('close', (code) => {
      clearTimeout(timer)
      resolve({ code: colgada ? null : code, colgada, salida, segundos: (Date.now() - t0) / 1000 })
    })
  })
}

let fallos = 0
const t0 = Date.now()
const conNav = tests.filter(usaNavegador)
if (conNav.length) {
  const tc = Date.now()
  compilarApp()
  console.log(`  (app compilada o reutilizada en ${((Date.now() - tc) / 1000).toFixed(0)} s)`)
}

function mostrar(t, maxMs, r) {
  const lineas = r.salida.trim().split('\n')
  const bien = r.code === 0
  if (!bien) fallos++
  const resumen = r.colgada
    ? `COLGADA: más de ${maxMs / 1000} s; cerrada junto con sus procesos`
    : (bien ? lineas.at(-1) : (lineas.find(l => /FALLO/.test(l)) || lineas.at(-1)))
  console.log(`${bien ? '✓' : '✗'} ${t.padEnd(28)} ${`${r.segundos.toFixed(0)} s`.padStart(6)}  ${resumen}`)
  if (!bien) console.log(lineas.slice(-15).join('\n'))
}

// Dos colas: las de navegador (como mucho NAV_A_LA_VEZ a la vez) y el resto; en total A_LA_VEZ
const colaNav = [...conNav], colaRest = tests.filter(t => !conNav.includes(t))
let enMarchaNav = 0
async function trabajador() {
  for (;;) {
    let t
    if (colaNav.length && enMarchaNav < NAV_A_LA_VEZ) { t = colaNav.shift(); enMarchaNav++ }
    else if (colaRest.length) t = colaRest.shift()
    else if (colaNav.length) { await new Promise(r => setTimeout(r, 200)); continue }
    else return
    const nav = conNav.includes(t)
    const maxMs = (MAX_PROPIO[t] ? MAX_PROPIO[t] * 1000 : 0) || MAX_MS
    const r = await lanzar(t, maxMs)
    if (nav) enMarchaNav--
    mostrar(t, maxMs, r)
  }
}
await Promise.all(Array.from({ length: Math.min(A_LA_VEZ, tests.length) }, trabajador))

const total = ((Date.now() - t0) / 1000).toFixed(0)
console.log(fallos ? `\n${fallos} prueba(s) con fallos (${total} s)` : `\nTodas las pruebas OK (${tests.length}, ${total} s)`)
process.exit(fallos ? 1 : 0)
