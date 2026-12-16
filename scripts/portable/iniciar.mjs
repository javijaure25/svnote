/**
 * Lanzador de la versión portátil de SVNote (un solo icono).
 * Va en SVNote\app\iniciar.mjs y lo abre «SVNote.exe» (en SVNote\) con SVNote\node\node.exe,
 * o la alternativa app\SVNote.bat si un antivirus bloquea el .exe.
 *
 *   SVNote\
 *     SVNote.exe  el ÚNICO icono que se usa (sin consola; los .bat, dentro de app\)
 *     app\      la app compilada (dist\), el servidor (server\index.mjs), este lanzador, el LEEME
 *               y «SVNote (network).bat» (para el servidor del laboratorio)
 *     node\     node.exe
 *     datos\    los datos (páginas, adjuntos…)   ← NUNCA lo cambian las actualizaciones
 *     copias\   copias de seguridad              ← tampoco
 *
 * Normal (SVNote.exe o app\SVNote.bat): si SVNote ya está en marcha, solo abre una pestaña. Si no, arranca el
 * servidor EN SEGUNDO PLANO (sin ventana negra; lo que escribe va a app\registro.txt), abre el
 * navegador y termina. SVNote se cierra desde la app (menú del usuario → «Cerrar SVNote») o solo,
 * a los 5 minutos sin ninguna pestaña abierta.
 *
 * --red («SVNote (network).bat», servidor del laboratorio): el servidor se queda en ESTA ventana,
 * acepta otros equipos de la red y no se apaga solo.
 *
 * No compila ni instala nada.
 */
import fs from 'node:fs'
import path from 'node:path'
import http from 'node:http'
import { spawn } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'

const APP = path.dirname(fileURLToPath(import.meta.url))
const BASE = path.resolve(APP, '..')
const enRed = process.argv.includes('--red')
const PUERTO = Number(process.env.SVNOTE_PORT) || 3001
const MINUTOS = process.env.SVNOTE_APAGAR_SIN_PESTANAS ?? '5'
const url = `http://127.0.0.1:${PUERTO}/`
const espera = (ms) => new Promise(r => setTimeout(r, ms))

function preguntar(ruta) {
  return new Promise((ok) => {
    const req = http.get(url.replace(/\/$/, '') + ruta, { timeout: 1500 }, (res) => {
      let body = ''
      res.on('data', d => { body += d })
      res.on('end', () => ok({ status: res.statusCode, body }))
    })
    req.on('timeout', () => { req.destroy(); ok(null) })
    req.on('error', () => ok(null))
  })
}
const esSVNote = (r) => r && /^\s*[{[]/.test(r.body) && (r.status === 503 || /svnote-local/.test(r.body))

function abrirNavegador() {
  if (process.env.SVNOTE_SIN_NAVEGADOR) return
  if (process.platform === 'win32') spawn('cmd', ['/c', 'start', '""', url], { stdio: 'ignore', detached: true, windowsHide: true }).unref()
  else spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], { stdio: 'ignore', detached: true }).unref()
}

// ¿Ya está en marcha en este PC?
let antes = await preguntar('/api/salud')
if (esSVNote(antes) && antes.status === 503) {
  // Se está cerrando ahora mismo: se espera a que termine y se abre de nuevo
  for (let i = 0; i < 80 && antes; i++) { await espera(250); antes = await preguntar('/api/salud') }
}
if (esSVNote(antes) && antes.status === 200) {
  console.log(`SVNote is already open · SVNote ya estaba abierto: ${url}`)
  abrirNavegador()
  process.exit(0)
}
if (antes) {
  console.error(`\n  Port ${PUERTO} is being used by another program.`)
  console.error('  Close that program or restart the computer, then open SVNote again.')
  console.error(`\n  El puerto ${PUERTO} lo está usando otro programa.`)
  console.error('  Cierra ese programa o reinicia el PC y vuelve a abrir SVNote.\n')
  process.exit(1)
}

const datos = path.join(BASE, 'datos')
const copias = path.join(BASE, 'copias')
fs.mkdirSync(datos, { recursive: true })
fs.mkdirSync(copias, { recursive: true })
const env = {
  ...process.env,
  SVNOTE_DATOS: datos,
  SVNOTE_COPIAS: copias,
  SVNOTE_DIST: path.join(APP, 'dist'),
  SVNOTE_PORT: String(PUERTO),
}
const servidor = path.join(APP, 'server', 'index.mjs')

if (enRed) {
  // Servidor del laboratorio: en esta ventana, para todos los equipos de la red, sin apagado solo
  Object.assign(process.env, env, { SVNOTE_HOST: '0.0.0.0', SVNOTE_APAGAR_SIN_PESTANAS: '0' })
  console.log('SVNote · lab server · servidor del laboratorio')
  console.log('  Keep this window open. To close SVNote: user menu → «Close SVNote» (or Ctrl+C here).')
  console.log('  Deja esta ventana abierta. Para cerrar SVNote: menú del usuario → «Cerrar SVNote» (o Ctrl+C aquí).\n')
  await import(pathToFileURL(servidor).href)
  for (let i = 0; i < 60; i++) {
    if (await preguntar('/api/salud')) { abrirNavegador(); break }
    await espera(250)
  }
} else {
  // Normal: el servidor, en segundo plano y sin ventana; lo que escribe, a app\registro.txt
  const registro = path.join(APP, 'registro.txt')
  const fd = fs.openSync(registro, 'w')
  const hijo = spawn(process.execPath, [servidor], {
    env: { ...env, SVNOTE_APAGAR_SIN_PESTANAS: MINUTOS },
    cwd: APP,
    detached: true,
    windowsHide: true,
    stdio: ['ignore', fd, fd],
  })
  let salio = null
  hijo.on('exit', (code) => { salio = code ?? 0 })
  hijo.unref()
  fs.closeSync(fd)
  console.log('Opening SVNote… · Abriendo SVNote…')
  for (let i = 0; i < 120 && salio === null; i++) {
    const r = await preguntar('/api/salud')
    if (esSVNote(r)) {
      abrirNavegador()
      process.exit(0)
    }
    await espera(250)
  }
  // 30 líneas: si hay archivos estropeados, el aviso (qué archivo, dónde, cómo recuperarlo) cabe entero
  console.error('\n  SVNote could not start. The last lines it wrote:\n  SVNote no ha podido arrancar. Lo último que escribió:\n')
  try { console.error(fs.readFileSync(registro, 'utf8').trimEnd().split(/\r?\n/).slice(-30).map(l => '    ' + l).join('\n')) } catch { /* nada */ }
  process.exit(1)
}
