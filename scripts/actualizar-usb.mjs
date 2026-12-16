#!/usr/bin/env node
/**
 * npm run actualizar-usb -- E:
 *
 * Actualiza la versión portátil del disco (E:\SVNote) con la de portable/SVNote (npm run empaquetar):
 *   1. comprueba que SVNote del disco está CERRADO (ningún programa usa E:\SVNote\node\node.exe);
 *   2. copia E:\SVNote\datos a E:\SVNote\copias\antes-de-actualizar-<fecha>\ y comprueba la copia;
 *   3. sustituye SOLO E:\SVNote\app y E:\SVNote\node (primero copia lo nuevo al lado y luego cambia
 *      los nombres, así nunca queda a medias);
 *   4. pone el único icono, E:\SVNote\SVNote.exe (o SVNote.bat si la versión nueva no
 *      trae .exe), y aparta los lanzadores viejos que hubiera a la vista («Iniciar SVNote.bat»,
 *      «Cerrar SVNote.bat» y, con el .exe, el SVNote.bat de antes) en copias\lanzadores-antiguos-<fecha>\.
 * NUNCA borra ni cambia nada de datos\ ni de copias\ (solo añade la copia nueva en copias\).
 *
 * Opciones: --desde <carpeta> (por defecto portable/SVNote) · el destino puede ser «E:» o «E:\SVNote».
 */
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args.splice(i, 2)[1] : null }
const DESDE = path.resolve(opt('--desde') || path.join(ROOT, 'portable', 'SVNote'))
const destinoArg = args.find(a => !a.startsWith('--'))

function salir(msg) { console.error(`\n  ✗ ${msg}\n`); process.exit(1) }

if (!destinoArg) salir('Falta el disco. Ejemplo: npm run actualizar-usb -- E:')
let DESTINO = /^[A-Za-z]:\\?$/.test(destinoArg) ? path.join(destinoArg.slice(0, 2) + '\\', 'SVNote') : path.resolve(destinoArg)
if (path.basename(DESTINO).toLowerCase() !== 'svnote' && fs.existsSync(path.join(DESTINO, 'SVNote'))) DESTINO = path.join(DESTINO, 'SVNote')

const DATOS = path.join(DESTINO, 'datos')
const COPIAS = path.join(DESTINO, 'copias')

const LANZADOR = ['SVNote.exe', 'SVNote.bat'].find(f => fs.existsSync(path.join(DESDE, f))) || 'SVNote.exe'
for (const d of ['app', 'node', LANZADOR]) {
  if (!fs.existsSync(path.join(DESDE, d))) salir(`No está la versión nueva (${path.join(DESDE, d)}). Primero: npm run empaquetar`)
}
if (!fs.existsSync(path.join(DESDE, 'app', 'server', 'index.mjs')) || !fs.existsSync(path.join(DESDE, 'app', 'dist', 'index.html'))) {
  salir(`La versión nueva está incompleta (${DESDE}). Vuelve a hacer: npm run empaquetar`)
}
if (!fs.existsSync(DESTINO)) salir(`No existe ${DESTINO}.`)
if (!fs.existsSync(DATOS) || !fs.statSync(DATOS).isDirectory()) {
  salir(`${DESTINO} no tiene la estructura nueva (falta datos\\). Prepara antes el disco como dice docs/INSTALL.md («Make the drive»).`)
}
if (path.resolve(DESDE).toLowerCase() === path.resolve(DESTINO).toLowerCase()) salir('El origen y el destino son la misma carpeta.')

/** Programas abiertos desde la carpeta del disco (su node.exe u otro ejecutable de dentro) */
function abiertosDesde(carpeta) {
  if (process.platform !== 'win32') {
    const r = spawnSync('ps', ['-eo', 'pid=,args='], { encoding: 'utf8' })
    return (r.stdout || '').split('\n').filter(l => l.includes(carpeta) && !l.includes(String(process.pid)) && !l.includes('actualizar-usb'))
  }
  const ps = `Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.ToLower().StartsWith('${carpeta.toLowerCase().replace(/'/g, "''")}\\') } | ForEach-Object { "$($_.ProcessId) $($_.ExecutablePath)" }`
  const r = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps], { encoding: 'utf8' })
  if (r.status !== 0) salir(`No se pudo comprobar si SVNote está abierto:\n${r.stderr}`)
  return r.stdout.split(/\r?\n/).map(s => s.trim()).filter(Boolean)
}
const abiertos = abiertosDesde(DESTINO)
if (abiertos.length) {
  salir(`SVNote del disco está ABIERTO. Ciérralo (en la app: menú del usuario → «Cerrar SVNote») y vuelve a intentarlo.\n    ${abiertos.join('\n    ')}`)
}
console.log(`· SVNote de ${DESTINO} está cerrado`)

function contar(p) {
  let n = 0, bytes = 0
  for (const f of fs.readdirSync(p, { withFileTypes: true })) {
    const q = path.join(p, f.name)
    if (f.isDirectory()) { const c = contar(q); n += c.n; bytes += c.bytes } else { n++; bytes += fs.statSync(q).size }
  }
  return { n, bytes }
}
const fecha = new Date().toISOString().slice(0, 19).replace('T', '_').replace(/:/g, '-')
const copia = path.join(COPIAS, `antes-de-actualizar-${fecha}`)
fs.mkdirSync(COPIAS, { recursive: true })
if (fs.existsSync(copia)) salir(`Ya existe ${copia}; espera un segundo y vuelve a intentarlo.`)
fs.cpSync(DATOS, copia, { recursive: true, errorOnExist: true, force: false, preserveTimestamps: true })
const a = contar(DATOS), b = contar(copia)
if (a.n !== b.n || a.bytes !== b.bytes) salir(`La copia de datos no cuadra (${a.n} archivos/${a.bytes} bytes frente a ${b.n}/${b.bytes}). No se ha cambiado nada más.`)
console.log(`· Copia de datos\\ en ${copia} (${a.n} archivos, ${(a.bytes / 1024 / 1024).toFixed(1)} MB)`)

for (const d of ['app', 'node']) {
  const nuevo = path.join(DESTINO, `${d}.nuevo`)
  const viejo = path.join(DESTINO, `${d}.viejo`)
  const final = path.join(DESTINO, d)
  for (const p of [nuevo, viejo]) if (fs.existsSync(p)) fs.rmSync(p, { recursive: true, force: true })
  fs.cpSync(path.join(DESDE, d), nuevo, { recursive: true })
  if (fs.existsSync(final)) fs.renameSync(final, viejo)
  fs.renameSync(nuevo, final)
  if (fs.existsSync(viejo)) fs.rmSync(viejo, { recursive: true, force: true })
  console.log(`· ${d}\\ sustituida`)
}

fs.copyFileSync(path.join(DESDE, LANZADOR), path.join(DESTINO, LANZADOR))
const viejos = ['Iniciar SVNote.bat', 'Cerrar SVNote.bat', ...(LANZADOR === 'SVNote.exe' ? ['SVNote.bat'] : [])].filter(f => fs.existsSync(path.join(DESTINO, f)))
if (viejos.length) {
  const aparte = path.join(COPIAS, `lanzadores-antiguos-${fecha}`)
  fs.mkdirSync(aparte, { recursive: true })
  for (const f of viejos) fs.renameSync(path.join(DESTINO, f), path.join(aparte, f))
  console.log(`· Lanzadores viejos apartados en ${aparte}: ${viejos.join(', ')}`)
}
console.log(`· Icono: ${LANZADOR}${LANZADOR === 'SVNote.exe' ? ' (si un antivirus lo bloquea: app\\SVNote.bat)' : ''}`)

const c = contar(DATOS)
if (c.n !== a.n || c.bytes !== a.bytes) salir('¡datos\\ ha cambiado durante la actualización! Revisa la copia en copias\\.')
console.log(`\n  ✓ ${DESTINO} actualizado. datos\\ y copias\\ no se han tocado (${c.n} archivos en datos\\).\n`)
