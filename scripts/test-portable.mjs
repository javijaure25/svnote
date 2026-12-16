#!/usr/bin/env node
/**
 * Versión portátil. Todo en carpetas temporales; no toca datos/ ni ningún disco.
 *   1. empaquetar: estructura (app, node, datos vacía), sin node_modules/git/src/.map, menos de 200 MB,
 *      y el servidor en un solo archivo que solo importa módulos de Node.
 *   2. Arranca la copia portátil FUERA del proyecto (sin node_modules cerca) con su node.exe y su
 *      lanzador: sirve la app y la API, y crea los datos en SVNote\datos.
 *   3. actualizar-usb sobre un «disco» falso: no actualiza si SVNote del disco está abierto; si está
 *      cerrado, copia datos\ a copias\antes-de-actualizar-…, cambia SOLO app\ y node\ y deja datos\
 *      y copias\ como estaban.
 *   node scripts/test-portable.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import http from 'node:http'
import { spawn, spawnSync } from 'node:child_process'
import { contador, carpetaTemporal, limpiar, puertoLibre, crearCliente, ROOT } from './lib/servidor-prueba.mjs'

const ok = contador()
const { tmp } = carpetaTemporal('svnote-portable-')
const OUT = path.join(tmp, 'empaquetado', 'SVNote')
const exe = process.platform === 'win32' ? 'node.exe' : 'node'

function tam(p) {
  const st = fs.statSync(p)
  if (!st.isDirectory()) return st.size
  return fs.readdirSync(p).reduce((s, f) => s + tam(path.join(p, f)), 0)
}
function todos(p, acc = []) {
  for (const f of fs.readdirSync(p)) { const q = path.join(p, f); acc.push(q); if (fs.statSync(q).isDirectory()) todos(q, acc) }
  return acc
}
const pedir = (url) => new Promise((res) => {
  http.get(url, { timeout: 2000 }, r => { let b = ''; r.on('data', d => { b += d }); r.on('end', () => res({ status: r.statusCode, body: b })) })
    .on('error', () => res(null)).on('timeout', function () { this.destroy(); res(null) })
})
/** Programas abiertos desde una carpeta (el node.exe de la copia portátil) */
function abiertosDesde(carpeta) {
  if (process.platform !== 'win32') return (spawnSync('ps', ['-eo', 'pid=,args='], { encoding: 'utf8' }).stdout || '').split('\n').filter(l => l.includes(carpeta)).map(l => l.trim().split(' ')[0])
  const ps = `Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.ToLower().StartsWith('${carpeta.toLowerCase().replace(/'/g, "''")}\\') } | ForEach-Object { $_.ProcessId }`
  return (spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps], { encoding: 'utf8' }).stdout || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean)
}
function cerrarArbol(child) {
  if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
  else child.kill('SIGKILL')
}

let servidor = null, bloqueo = null
try {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'empaquetar.mjs'), '--salida', OUT], { cwd: ROOT, encoding: 'utf8' })
  if (r.status !== 0) console.error(r.stdout, r.stderr)
  ok(r.status === 0, 'empaquetar termina bien')
  const LANZ = process.platform === 'win32' ? 'SVNote.exe' : 'SVNote.bat'
  ok(fs.readdirSync(OUT).sort().join() === `${LANZ},app,datos,node`, `SVNote tiene ${LANZ}, app, node y datos (y nada más): ${fs.readdirSync(OUT).join(', ')}`)
  ok(fs.readdirSync(path.join(OUT, 'datos')).length === 0, 'datos está vacía')
  ok(fs.readdirSync(path.join(OUT, 'node')).join() === exe, 'node solo tiene node.exe (sin npm)')
  const enApp = fs.readdirSync(path.join(OUT, 'app')).sort()
  ok(['LEEME.txt', 'SVNote.bat', 'SVNote (network).bat', 'dist', 'iniciar.mjs', 'server', 'svnote.ico'].every(f => enApp.includes(f)) && !enApp.some(f => /^(Iniciar|Cerrar) SVNote/.test(f)), `app tiene la app, el servidor, SVNote.bat (alternativa), el lanzador de red, el LEEME y el icono, sin «Iniciar/Cerrar SVNote.bat» (${enApp.join(', ')})`)
  const sobra = todos(OUT).filter(p => /[\\/](node_modules|\.git|src)([\\/]|$)|\.(map|jsx)$/.test(path.relative(OUT, p)))
  ok(sobra.length === 0, `sin node_modules, .git, src ni .map${sobra.length ? ': ' + sobra.slice(0, 3).join(', ') : ''}`)
  const srv = fs.readFileSync(path.join(OUT, 'app', 'server', 'index.mjs'), 'utf8')
  const imports = [...srv.matchAll(/(?:^|\n)\s*import\s+(?:[^'"]*?\s+from\s+)?["']([^"']+)["']/g)].map(m => m[1])
  const externos = imports.filter(m => !m.startsWith('node:') && !['fs', 'path', 'os', 'http', 'crypto', 'url', 'zlib', 'child_process', 'module'].includes(m))
  ok(fs.readdirSync(path.join(OUT, 'app', 'server')).join() === 'index.mjs' && externos.length === 0, `el servidor es un solo archivo que solo importa módulos de Node${externos.length ? ' (importa: ' + externos.join(', ') + ')' : ''}`)
  const bat = fs.readFileSync(path.join(OUT, 'app', 'SVNote.bat'), 'utf8')
  ok(/"%~dp0\.\.\\node\\node\.exe" "%~dp0iniciar\.mjs"/.test(bat) && !/npm|vite|build|install/i.test(bat), 'la alternativa (app\\SVNote.bat) solo arranca node con iniciar.mjs (no compila ni instala)')
  if (LANZ === 'SVNote.exe') {
    const exeB = fs.readFileSync(path.join(OUT, 'SVNote.exe'))
    const ico = fs.readFileSync(path.join(ROOT, 'scripts', 'portable', 'svnote.ico'))
    const imgs = Array.from({ length: ico.readUInt16LE(4) }, (_, i) => ico.subarray(ico.readUInt32LE(6 + 16 * i + 12), ico.readUInt32LE(6 + 16 * i + 12) + ico.readUInt32LE(6 + 16 * i + 8)))
    ok(exeB.subarray(0, 2).toString() === 'MZ' && imgs.every(b => exeB.includes(b)), `SVNote.exe lleva dentro el icono de SVNote en sus ${imgs.length} tamaños`)
  }
  const red = fs.readFileSync(path.join(OUT, 'app', 'SVNote (network).bat'), 'utf8')
  ok(/"%~dp0\.\.\\node\\node\.exe" "%~dp0iniciar\.mjs" --red/.test(red), 'el del servidor del laboratorio, dentro de app\\')
  const total = tam(OUT)
  ok(total < 200 * 1024 * 1024, `ocupa menos de 200 MB (${(total / 1024 / 1024).toFixed(1)} MB)`)

  const puerto = await puertoLibre()
  const base = `http://127.0.0.1:${puerto}`
  const envP = { ...process.env, SVNOTE_PORT: String(puerto), SVNOTE_SIN_NAVEGADOR: '1' }
  const lanzar = () => spawnSync(path.join(OUT, 'node', exe), [path.join(OUT, 'app', 'iniciar.mjs')], { cwd: tmp, env: envP, encoding: 'utf8', timeout: 40000 })
  // Primera vez, como el doble clic: con SVNote.exe (en Windows), desde otra carpeta
  const l1 = LANZ === 'SVNote.exe' ? spawnSync(path.join(OUT, 'SVNote.exe'), [], { cwd: tmp, env: envP, encoding: 'utf8', timeout: 40000 }) : lanzar()
  if (l1.status !== 0) console.error(l1.status, l1.error, l1.stdout, l1.stderr)
  ok(l1.status === 0, `${LANZ} arranca SVNote y termina: el servidor sigue en segundo plano, sin ventana negra`)
  servidor = OUT
  const html = await pedir(`${base}/`)
  ok(html?.status === 200 && /<div id="root">/.test(html.body), 'la copia portátil arranca con su node.exe y sirve la app')
  const salud = await pedir(`${base}/api/salud`)
  ok(salud && /svnote-local/.test(salud.body), 'y la API contesta')
  const registro = fs.readFileSync(path.join(OUT, 'app', 'registro.txt'), 'utf8')
  ok(registro.includes(path.join(OUT, 'datos')), 'usa SVNote\\datos como carpeta de datos (lo dice app\\registro.txt)')
  ok(/Se cierra solo tras 5 min sin ninguna pestaña/.test(registro), 'y se apagará solo a los 5 minutos sin pestañas abiertas')
  ok(fs.existsSync(path.join(OUT, 'copias')), 'y crea SVNote\\copias para las copias')
  // Uso real: crear el administrador y convertir la demo (usa OpenChemLib dentro del servidor)
  const admin = crearCliente(base)
  await admin.api('POST', '/auth/primer-admin', { email: 'admin@lab.es', password: 'secreta-larga', full_name: 'Admin' }, { expect: 200 })
  const demo = (await admin.api('POST', '/demo/convertir', {}, { expect: 200 })).body
  const enDisco = fs.readdirSync(path.join(OUT, 'datos', 'paginas')).filter(f => f.endsWith('.svnote.json'))
  ok(demo.convertida === true && enDisco.length >= 2, `se puede usar: administrador creado y demo convertida (${enDisco.length} páginas en SVNote\\datos)`)
  // Otra vez el icono: SVNote ya está abierto → no arranca otro servidor, solo abre la pestaña
  const l2 = lanzar()
  ok(l2.status === 0 && /ya estaba abierto/.test(l2.stdout), 'abrirlo dos veces no arranca otro servidor («ya estaba abierto»)')
  // «Cerrar SVNote» (lo que hace la app): el servidor guarda y se apaga
  await admin.api('POST', '/apagar', {}, { expect: 200 })
  let vivo = true
  for (let i = 0; i < 60 && vivo; i++) { await new Promise(r => setTimeout(r, 250)); vivo = !!(await pedir(`${base}/api/salud`)) }
  ok(!vivo && abiertosDesde(OUT).length === 0, '«Cerrar SVNote» apaga el servidor (no queda ningún node.exe de la copia)')
  servidor = null
  const archivos = todos(path.join(OUT, 'datos')).filter(p => fs.statSync(p).isFile())
  const malos = archivos.filter(p => p.endsWith('.json') && (() => { try { JSON.parse(fs.readFileSync(p, 'utf8')); return false } catch { return true } })())
  ok(!archivos.some(p => p.endsWith('.tmp')) && malos.length === 0, `tras cerrar: ningún .tmp y todos los JSON válidos (${archivos.length} archivos)`)

  const DISCO = path.join(tmp, 'disco', 'SVNote')
  fs.mkdirSync(path.join(DISCO, 'datos', 'paginas'), { recursive: true })
  fs.mkdirSync(path.join(DISCO, 'copias', 'diaria-1'), { recursive: true })
  fs.mkdirSync(path.join(DISCO, 'app'), { recursive: true })
  fs.mkdirSync(path.join(DISCO, 'node'), { recursive: true })
  fs.writeFileSync(path.join(DISCO, 'datos', 'paginas', 'p1.json'), '{"id":"p1","title":"Mi reacción"}')
  fs.writeFileSync(path.join(DISCO, 'datos', 'usuarios.json'), '[{"email":"a@b"}]')
  fs.writeFileSync(path.join(DISCO, 'copias', 'diaria-1', 'x.json'), 'copia vieja')
  fs.writeFileSync(path.join(DISCO, 'app', 'VIEJA.txt'), 'versión vieja')
  fs.writeFileSync(path.join(DISCO, 'Iniciar SVNote.bat'), '@echo viejo')
  fs.writeFileSync(path.join(DISCO, 'Cerrar SVNote.bat'), '@echo viejo')
  fs.writeFileSync(path.join(DISCO, 'SVNote.bat'), '@echo el de la ronda 16')
  fs.copyFileSync(path.join(OUT, 'node', exe), path.join(DISCO, 'node', exe))
  const foto = (d) => todos(d).filter(p => fs.statSync(p).isFile()).map(p => `${path.relative(d, p)}:${fs.readFileSync(p, 'utf8').length}`).sort().join('|')
  const datosAntes = foto(path.join(DISCO, 'datos'))
  const copiasAntes = foto(path.join(DISCO, 'copias'))
  const actualizar = () => spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'actualizar-usb.mjs'), '--desde', OUT, DISCO], { encoding: 'utf8' })

  // Abierto: un node.exe del disco en marcha
  bloqueo = spawn(path.join(DISCO, 'node', exe), ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore' })
  await new Promise(r => setTimeout(r, 800))
  const a1 = actualizar()
  ok(a1.status !== 0 && /ABIERTO/.test(a1.stderr), 'con SVNote del disco abierto, no actualiza (y lo dice)')
  ok(fs.existsSync(path.join(DISCO, 'app', 'VIEJA.txt')) && !fs.readdirSync(path.join(DISCO, 'copias')).some(f => f.startsWith('antes-de-actualizar')), 'y no ha cambiado nada')
  cerrarArbol(bloqueo); bloqueo = null
  await new Promise(r => setTimeout(r, 800))

  const a2 = actualizar()
  if (a2.status !== 0) console.error(a2.stdout, a2.stderr)
  ok(a2.status === 0, 'cerrado: actualiza')
  const copia = fs.readdirSync(path.join(DISCO, 'copias')).find(f => f.startsWith('antes-de-actualizar-'))
  ok(copia && foto(path.join(DISCO, 'copias', copia)) === datosAntes, `copia de datos en copias\\${copia}`)
  ok(foto(path.join(DISCO, 'datos')) === datosAntes, 'datos\\ sigue exactamente igual')
  ok(foto(path.join(DISCO, 'copias', 'diaria-1')) === copiasAntes.replace(/diaria-1[\\/]/g, ''), 'las copias que había siguen igual')
  ok(!fs.existsSync(path.join(DISCO, 'app', 'VIEJA.txt')) && fs.existsSync(path.join(DISCO, 'app', 'server', 'index.mjs')), 'app\\ es la nueva')
  ok(fs.readdirSync(DISCO).sort().join() === `${LANZ},app,copias,datos,node`, `a la vista solo ${LANZ}, app, copias, datos y node; sin restos (app.nuevo…) ni «Iniciar/Cerrar SVNote.bat» (${fs.readdirSync(DISCO).join(', ')})`)
  const aparte = fs.readdirSync(path.join(DISCO, 'copias')).find(f => f.startsWith('lanzadores-antiguos-'))
  ok(aparte && fs.readdirSync(path.join(DISCO, 'copias', aparte)).sort().join() === (LANZ === 'SVNote.exe' ? 'Cerrar SVNote.bat,Iniciar SVNote.bat,SVNote.bat' : 'Cerrar SVNote.bat,Iniciar SVNote.bat'), 'los lanzadores viejos quedan apartados en copias\\lanzadores-antiguos-… (no se borran)')

  const a3 = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'actualizar-usb.mjs'), '--desde', OUT, path.join(tmp, 'disco-sin-svnote')], { encoding: 'utf8' })
  ok(a3.status !== 0, 'si en el destino no hay SVNote con datos\\, no hace nada')
} finally {
  // Si algo falló a medias: se cierra el servidor de la copia de prueba (solo ese)
  if (servidor) for (const pid of abiertosDesde(servidor)) spawnSync('taskkill', ['/PID', pid, '/T', '/F'], { stdio: 'ignore' })
  if (bloqueo) cerrarArbol(bloqueo)
  await new Promise(r => setTimeout(r, 300))
  limpiar(tmp)
}
console.log(`\nOK (${ok.total()} comprobaciones)`)
