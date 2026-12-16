#!/usr/bin/env node
/**
 * npm run empaquetar → crea portable/SVNote/ con SOLO lo necesario para usar
 * SVNote sin instalar nada (por ejemplo, desde un disco USB):
 *
 *   portable/SVNote/
 *     SVNote.exe  el único icono (con el icono de SVNote y sin consola; si no hay csc.exe,
 *                 SVNote.bat en su lugar). SVNote.bat, la alternativa, va en app/
 *     app/     dist/ (la app compilada), server/index.mjs (el servidor en un solo archivo, con lo
 *              que usa de src/ y OpenChemLib dentro), iniciar.mjs, SVNote.bat, «SVNote (network).bat»,
 *              svnote.ico y LEEME.txt
 *     node/    node.exe (el de este PC; sin npm)
 *     datos/   vacía
 *
 * Sin node_modules, sin git y sin código fuente. Los lanzadores no compilan ni instalan nada.
 * Solo borra y escribe dentro de portable/SVNote/ (nunca datos/ ni las copias).
 *   npm run empaquetar
 *   node scripts/empaquetar.mjs --salida <carpeta vacía o nueva>/SVNote   (para las pruebas)
 */
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const iSal = process.argv.indexOf('--salida')
const OUT = iSal > 0 ? path.resolve(process.argv[iSal + 1]) : path.join(ROOT, 'portable', 'SVNote')
const APP = path.join(OUT, 'app')
const t0 = Date.now()
const paso = (m) => console.log(`· ${m}`)

// Seguridad: solo se borra una carpeta que se llame SVNote y sea una versión portátil (o esté vacía)
if (path.basename(OUT) !== 'SVNote') throw new Error('La carpeta de salida tiene que llamarse SVNote')
if (fs.existsSync(OUT)) {
  const dentro = fs.readdirSync(OUT)
  if (dentro.some(f => !['SVNote.exe', 'SVNote.bat', 'app', 'node', 'datos'].includes(f)) || (fs.existsSync(path.join(OUT, 'datos')) && fs.readdirSync(path.join(OUT, 'datos')).length)) {
    throw new Error(`${OUT} no parece una versión portátil vacía (tiene otras cosas o datos): no se borra`)
  }
  paso('Borrando la versión portátil anterior (portable/SVNote)')
  fs.rmSync(OUT, { recursive: true, force: true })
}
fs.mkdirSync(APP, { recursive: true })

paso('Compilando la app')
const vite = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js')
let r = spawnSync(process.execPath, [vite, 'build', '--outDir', path.join(APP, 'dist'), '--emptyOutDir', '--logLevel', 'error'], { cwd: ROOT, stdio: 'inherit' })
if (r.status !== 0) throw new Error('No se pudo compilar la app')

paso('Juntando el servidor en un solo archivo')
const { build } = await import('vite')
await build({
  configFile: false,
  root: ROOT,
  logLevel: 'error',
  ssr: { noExternal: true, target: 'node' },
  build: {
    ssr: path.join(ROOT, 'server', 'index.mjs'),
    outDir: path.join(APP, 'server'),
    emptyOutDir: true,
    target: 'node20',
    minify: false,
    sourcemap: false,
    copyPublicDir: false,
    rolldownOptions: { output: { format: 'es', entryFileNames: 'index.mjs', codeSplitting: false } },
  },
})
for (const f of fs.readdirSync(path.join(APP, 'server'))) {
  if (f !== 'index.mjs') throw new Error(`El servidor no ha quedado en un solo archivo (sobra ${f})`)
}

paso('Lanzadores y LEEME')
fs.copyFileSync(path.join(ROOT, 'scripts', 'portable', 'iniciar.mjs'), path.join(APP, 'iniciar.mjs'))
fs.copyFileSync(path.join(ROOT, 'scripts', 'portable', 'svnote.ico'), path.join(APP, 'svnote.ico')) // icono (node scripts/hacer-icono.mjs)
// Licencia de SVNote y avisos de terceros (las licencias Apache-2.0 piden que viajen con la copia)
for (const f of ['LICENSE', 'THIRD_PARTY_NOTICES.md']) fs.copyFileSync(path.join(ROOT, f), path.join(APP, f))
// Un solo icono a la vista. Es SVNote\SVNote.exe; los .bat van dentro de app\.
const bat = (node, iniciar, extra = '') => [
  '@echo off',
  'chcp 65001 >nul',
  'title SVNote',
  `"%~dp0${node}" "%~dp0${iniciar}" ${extra}`.trim(),
  'if errorlevel 1 pause',
  '',
].join('\r\n')
fs.writeFileSync(path.join(APP, 'SVNote.bat'), bat('..\\node\\node.exe', 'iniciar.mjs')) // alternativa (antivirus que bloquee el .exe)
// SVNote.exe: compilado con el csc.exe que ya trae Windows (.NET Framework 4); nada que instalar
const csc = [process.env.WINDIR || 'C:\\Windows'].flatMap(w => ['Framework64', 'Framework'].map(f => path.join(w, 'Microsoft.NET', f, 'v4.0.30319', 'csc.exe')))
  .find(f => process.platform === 'win32' && fs.existsSync(f))
let lanzador = 'SVNote.bat'
if (csc) {
  paso('Compilando SVNote.exe (con su icono)')
  const r = spawnSync(csc, ['/nologo', '/target:winexe', '/codepage:65001', '/optimize',
    `/win32icon:${path.join(ROOT, 'scripts', 'portable', 'svnote.ico')}`, '/r:System.Windows.Forms.dll',
    `/out:${path.join(OUT, 'SVNote.exe')}`, path.join(ROOT, 'scripts', 'portable', 'SVNote.cs')], { encoding: 'latin1' })
  if (r.status !== 0) throw new Error(`No se pudo compilar SVNote.exe:\n${r.stdout}${r.stderr}`)
  lanzador = 'SVNote.exe'
} else {
  console.warn('  ⚠ Sin csc.exe (no es Windows): el icono a la vista será SVNote.bat')
  fs.writeFileSync(path.join(OUT, 'SVNote.bat'), bat('node\\node.exe', 'app\\iniciar.mjs'))
}
fs.writeFileSync(path.join(APP, 'SVNote (network).bat'), bat('..\\node\\node.exe', 'iniciar.mjs', '--red'))
const version = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version
const commit = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).stdout?.trim() || '?'
// LEEME.txt en los dos idiomas: primero inglés, luego castellano
fs.writeFileSync(path.join(APP, 'LEEME.txt'), [
  'SVNote · portable version',
  '=========================',
  '',
  `To open it: double-click «${lanzador}» (in the SVNote folder, next to app).`,
  'Your browser opens with SVNote. If it was already open, it just opens another tab.',
  '',
  'To close it: user menu (top right) → «Close SVNote».',
  'It saves everything, makes a backup and stops. If you only close the browser, SVNote stops by itself after 5 minutes.',
  '',
  'If an antivirus blocks SVNote.exe: open «SVNote.bat», in this folder (app). It does the same,',
  'but a black window shows for a moment.',
  '',
  'Lab server: «SVNote (network).bat» (in this folder, app) lets other computers on the network in',
  'and does not stop by itself. Use it only on the lab network, never open to the Internet.',
  '',
  'Folders (next to this one):',
  '  app\\     the program. Updates replace it completely.',
  '  node\\    what runs the program. Also replaced on updates.',
  '  datos\\   YOUR DATA. Updates never touch it.',
  '  copias\\  backups. Updates never touch it.',
  '',
  'Nothing needs to be installed, and no Internet connection is needed (except to look up names in PubChem).',
  '',
  `Version ${version} (${commit}), packaged on ${new Date().toISOString().slice(0, 10)}.`,
  '',
  '',
  'SVNote · versión portátil',
  '=========================',
  '',
  `Para abrirlo: doble clic en «${lanzador}» (en la carpeta SVNote, junto a app).`,
  'Se abre el navegador con SVNote. Si ya estaba abierto, solo abre otra pestaña.',
  '',
  'Para cerrarlo: menú del usuario (arriba a la derecha) → «Cerrar SVNote».',
  'Guarda todo, hace una copia de seguridad y se apaga. Si solo cierras el navegador, SVNote se apaga solo a los 5 minutos.',
  '',
  'Si un antivirus bloquea SVNote.exe: abre «SVNote.bat», en esta carpeta (app). Hace lo mismo,',
  'pero se ve un momento una ventana negra.',
  '',
  'Servidor del laboratorio: «SVNote (network).bat» (en esta carpeta, app) deja entrar a otros',
  'equipos de la red y no se apaga solo. Úsalo solo en la red del laboratorio, nunca abierto a Internet.',
  '',
  'Carpetas (junto a esta):',
  '  app\\     el programa. Las actualizaciones lo sustituyen entero.',
  '  node\\    lo que hace funcionar el programa. También se sustituye al actualizar.',
  '  datos\\   TUS DATOS. Las actualizaciones no lo tocan nunca.',
  '  copias\\  copias de seguridad. Las actualizaciones no lo tocan nunca.',
  '',
  'No hace falta instalar nada, ni conexión a Internet (salvo para buscar nombres en PubChem).',
  '',
  `Versión ${version} (${commit}), empaquetada el ${new Date().toISOString().slice(0, 10)}.`,
  '',
].join('\r\n'))

paso('Copiando node.exe')
fs.mkdirSync(path.join(OUT, 'node'), { recursive: true })
fs.copyFileSync(process.execPath, path.join(OUT, 'node', process.platform === 'win32' ? 'node.exe' : 'node'))

fs.mkdirSync(path.join(OUT, 'datos'), { recursive: true })

function medir(p) {
  const st = fs.statSync(p)
  if (!st.isDirectory()) return { bytes: st.size, n: 1 }
  let bytes = 0, n = 0
  for (const f of fs.readdirSync(p)) { const m = medir(path.join(p, f)); bytes += m.bytes; n += m.n }
  return { bytes, n }
}
const prohibido = []
;(function revisar(p) {
  for (const f of fs.readdirSync(p)) {
    const q = path.join(p, f)
    if (['node_modules', '.git', 'src'].includes(f) || /\.(map|jsx)$/.test(f)) prohibido.push(path.relative(OUT, q))
    if (fs.statSync(q).isDirectory()) revisar(q)
  }
})(OUT)
if (prohibido.length) throw new Error(`Sobra en la versión portátil: ${prohibido.join(', ')}`)

const mb = (b) => `${(b / 1024 / 1024).toFixed(1)} MB`
console.log('\nportable/SVNote listo:')
for (const d of ['app', 'app/dist', 'app/server', 'node', 'datos']) {
  const m = medir(path.join(OUT, d))
  console.log(`  ${d.padEnd(12)} ${mb(m.bytes).padStart(9)}  (${m.n} archivos)`)
}
const total = medir(OUT)
console.log(`  ${'TOTAL'.padEnd(12)} ${mb(total.bytes).padStart(9)}  (${total.n} archivos) · ${((Date.now() - t0) / 1000).toFixed(0)} s`)
if (total.bytes > 200 * 1024 * 1024) console.warn('  ⚠ Ocupa más de 200 MB')
