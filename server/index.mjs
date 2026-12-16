#!/usr/bin/env node
/**
 * Servidor local de SVNote: guarda y sirve la carpeta datos/.
 *
 *   npm run server                 → http://localhost:3001/api (solo este PC)
 *   npm run server -- --host 0.0.0.0   → también desde la red del laboratorio
 *   npm start                      → este servidor + Vite (la app en http://localhost:5173/)
 *
 * SVNote se sigue usando desde el navegador; este servidor NO abre ventanas.
 * Solo usa módulos de Node: http, fs, path y crypto.
 *
 * API (todo bajo /api, JSON; las peticiones que cambian algo llevan la cabecera X-SVNote: 1):
 *   GET  /salud                           estado, carpeta de datos, ¿falta crear el admin?
 *   POST /auth/primer-admin               {email, password} — solo si no hay usuarios
 *   POST /auth/entrar  /auth/salir  /auth/registro  /auth/contrasena
 *   GET  /auth/sesion                     usuario de la cookie
 *   POST /db                              operaciones sobre las «tablas virtuales»
 *   GET  /paginas            POST /paginas
 *   GET  /paginas/:id        PUT  /paginas/:id       DELETE /paginas/:id  (borrar para siempre)
 *   POST /paginas/:id/papelera            POST /paginas/:id/restaurar
 *   GET|PUT /compuestos/:smiles
 *   GET|POST /inventario     PUT|DELETE /inventario/:id
 *   GET|POST /ubicaciones    PUT|DELETE /ubicaciones/:id
 *   GET|POST /catalogo       PUT|DELETE /catalogo/:id
 *   GET|PUT /perfil
 *   POST /adjuntos?carpeta=<idPagina|inventario/idContenedor>&nombre=<archivo>   (cuerpo = el archivo)
 *   GET  /adjuntos/<carpeta>/<archivo>[?descargar=1]   DELETE /adjuntos/<carpeta>/<archivo>
 *   GET|POST /copias                      copias de seguridad de datos/ en datos_copias/<fecha>/
 *   GET /usuarios   PATCH /usuarios/:id   (solo admin)
 *   GET  /paginas?alcance=lab              cabeceras de TODO el laboratorio, con su autor
 *   POST /paginas/:id/autor  {autor, hijas} (solo admin) reasignar el autor
 *   GET  /laboratorio                      nombre, fecha de creación y personas (sin emails para invitados)
 *   GET  /invitacion/:token   POST /invitacion/:token/aceptar {nombre, password, password2}   (sin sesión)
 *   GET|POST /invitaciones   POST /invitaciones/:id/reenviar   DELETE /invitaciones/:id   GET /red   (solo admin)
 *   (Ya no hay registro libre; solo se entra con una invitación)
 *   POST /usuarios/:id/baja                (solo admin) quita el acceso al momento; queda como ex-miembro
 *   POST /usuarios/:id/reasignar {a, paginas?}  (solo admin) pasa sus páginas (todas o esas) a otra persona
 *   GET  /exportar/datos?usuario=&proyectos=a,b      sus páginas completas (para PDF, Word, Excel y .svn)
 *   GET  /exportar/zip?usuario=&proyectos=&lang=     .zip con JSON, adjuntos, índice y LEEME
 *        (cada uno lo suyo; el admin, de cualquiera)
 *   GET  /paginas/:id/historial            cambios de la página (todos los que la pueden ver)
 *   GET  /paginas/:id/historial/:n         la página tal y como quedó tras el cambio n
 *   POST /paginas/:id/historial/:n/restaurar   volver a esa versión (solo el autor; queda anotado)
 *   GET/POST /paginas/:id/comentarios             leer / escribir (cualquiera que la vea, invitados incluidos)
 *   PATCH/DELETE /paginas/:id/comentarios/:c       editar (solo el suyo) / borrar (el suyo; el admin, cualquiera)
 *   POST /paginas/:id/ejecuciones/:run/cerrar     cerrar y firmar (SHA-256); nadie la cambia ya
 *   POST /paginas/:id/ejecuciones/:run/reabrir    { motivo } (obligatorio; queda en el historial)
 *   GET  /paginas/:id/ejecuciones/:run/verificar  ¿la huella cuadra con el contenido?
 *
 * Permisos: todos ven todo lo del laboratorio; cada uno cambia SOLO lo suyo;
 * los invitados no cambian nada. Se comprueba aquí, en el servidor, en cada petición.
 */
import http from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import fsp from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { createAlmacen, safeSegment, uniqueName } from './almacen.mjs'
import { createAuth, httpError, COOKIE } from './auth.mjs'
import { createTablas } from './tablas.mjs'
import { createLaboratorio, puedeEditar, puedeCrear, autorDe, normRole, nombreLaboratorio } from './laboratorio.mjs'
import { createBatch } from './batch.mjs'
import { usarComoBase } from './usarBase.mjs'
import { createDemo } from './demo.mjs'
import { migrarEstados, estadoGuardable } from './estados.mjs'
import { migrarCarpetas } from './carpetas.mjs'
import { migrarDatosMoleculas } from './moleculas.mjs'
import { traducirError, idiomaPeticion } from './textos.mjs'
import { createInvitaciones, ipsLocales, esLoopback } from './invitaciones.mjs'
import { createExportar } from './exportar.mjs'
import { createHistorial } from './historial.mjs'
import { createComentarios } from './comentarios.mjs'
import { comprobarCerradas, comprobarBorrable, cerrar, reabrir, buscarEjecucion, verificar } from './cierre.mjs'
import { contexto } from './contexto.mjs'
import { createAbrir, esPeticionLocal } from './abrir.mjs'
import { archivosEstropeados, mensajeEstropeados, mensajeConfig, copiaBuena } from './estropeados.mjs'
import { createApagado, limpiarTmpHuerfanos } from './apagado.mjs'

// fileURLToPath: también vale si la carpeta tiene espacios o tildes (p. ej. «Mis documentos»)
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

// ── Opciones ──
const argv = process.argv.slice(2)
const argValue = (name) => {
  const i = argv.findIndex(a => a === name || a.startsWith(`${name}=`))
  if (i < 0) return null
  return argv[i].includes('=') ? argv[i].split('=').slice(1).join('=') : (argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : '')
}
const HOST = argValue('--host') ?? process.env.SVNOTE_HOST ?? '127.0.0.1'
const PORT = Number(argValue('--port') || process.env.SVNOTE_PORT || 3001)
// config.json (opcional, local, NO va en git): solo cambia los valores por defecto.
// Si falta, valores de serie. Si existe y no se puede leer, NO se arranca: con los de serie podría
// abrirse otra carpeta de datos y el cuaderno parecería vacío. (SVNOTE_CONFIG: otro archivo, para las pruebas)
const CONFIG_FILE = path.resolve(ROOT, process.env.SVNOTE_CONFIG || 'config.json')
let CONFIG = {}
{
  let texto = null
  try { texto = fs.readFileSync(CONFIG_FILE, 'utf8') } catch (e) {
    if (e.code !== 'ENOENT') { console.error(`\n${mensajeConfig(CONFIG_FILE, e.code || e.message)}\n`); process.exit(1) }
  }
  if (texto !== null) {
    try {
      CONFIG = JSON.parse(texto)
      if (!CONFIG || typeof CONFIG !== 'object' || Array.isArray(CONFIG)) throw new Error('no es un objeto JSON')
    } catch (e) { console.error(`\n${mensajeConfig(CONFIG_FILE, e.message, texto)}\n`); process.exit(1) }
  }
}
const DATA_DIR = path.resolve(ROOT, argValue('--datos') || process.env.SVNOTE_DATOS || CONFIG.datos || 'datos')
const BACKUP_DIR = path.resolve(ROOT, process.env.SVNOTE_COPIAS || CONFIG.copias || path.join(path.dirname(DATA_DIR), 'datos_copias'))
// Modo desarrollo: datos de prueba (carpeta «datos-prueba» o "desarrollo": true en config.json)
const DESARROLLO = CONFIG.desarrollo === true || path.basename(DATA_DIR) === 'datos-prueba'
// La app compilada (SVNOTE_DIST: otra carpeta, p. ej. la de una prueba)
const DIST_DIR = path.resolve(process.env.SVNOTE_DIST || path.join(ROOT, 'dist'))
const MAX_JSON = 60 * 1024 * 1024
const MAX_FILE = 250 * 1024 * 1024

// Lo primero, antes de escribir nada: un archivo principal que existe y no se puede leer para el
// arranque (si se tomara por vacío, se escribiría encima). Uno que falta es normal: se crea.
{
  const mal = archivosEstropeados(DATA_DIR)
  if (mal.length) {
    console.error(`\n${mensajeEstropeados(mal, { datosDir: DATA_DIR, copiasDir: BACKUP_DIR })}\n`)
    process.exit(1)
  }
}

// .tmp que dejó una escritura cortada (apagón, cierre a la fuerza): fuera, antes de cargar
limpiarTmpHuerfanos(DATA_DIR)
const almacen = createAlmacen(DATA_DIR)
const auth = createAuth(almacen)
// Historial: se engancha ANTES de la migración para que también quede anotada
const historial = createHistorial(almacen, auth)
const comentarios = createComentarios(almacen, auth)
almacen.onSavePage.fn = (p) => historial.registrar(p)
const laboratorio = createLaboratorio(almacen)
const tablas = createTablas(almacen, auth)
const batch = createBatch(almacen)
const invitaciones = createInvitaciones(almacen, auth)
const exportar = createExportar({ almacen, auth, laboratorio })
const demo = createDemo({ almacen, batch })
// «Abrir con…» (solo desde este ordenador; se apaga con "abrirProgramas": false)
const abrir = createAbrir({
  dataDir: DATA_DIR, adjuntosDir: almacen.adjuntosDir, writeAtomic: almacen.writeAtomic,
  activo: CONFIG.abrirProgramas !== false && process.env.SVNOTE_ABRIR !== '0',
  ordenador: process.env.SVNOTE_ORDENADOR || undefined,
  simulado: process.env.SVNOTE_ABRIR_SIMULADO === '1',
})
abrir.limpiar().then(n => { if (n) console.log(`[abrir] ${n} opened copy(ies) older than 7 days deleted.`) }).catch(() => {})
const { state, save } = almacen
laboratorio.migrarAutores()
// Cada página dice si es carpeta (is_folder); las antiguas se marcan una vez
{ const n = migrarCarpetas(almacen); if (n) console.log(`[carpetas] ${n} page(s) checked (is_folder; orphans moved to the root).`) }
// Estados guardados como texto → código (una vez; si ya están bien, no hace nada)
migrarEstados(almacen).then(m => {
  if (m) console.log(`[estados] ${m.paginas} page(s) had their status as text: now stored as a code (the old value is kept in status_antes).`)
})
// Los datos de cada molécula, con su SMILES; los mal colocados (por HRMS) a su molécula
migrarDatosMoleculas(almacen, { copiasDir: BACKUP_DIR }).then(m => {
  if (m?.movidas?.length) console.log(`[moleculas] Data moved to its molecule in ${m.movidas.length} case(s); copy of the previous data in ${m.copia}`)
  if (m?.dudosas?.length) console.log(`[moleculas] ${m.dudosas.length} doubtful case(s) left untouched (see laboratorio.json → migraciones_moleculas)`)
}).catch(e => console.error('[moleculas] Could not check the molecule data:', e))
// El prefijo «SV» de serie pasa a las iniciales de cada uno (una vez)
batch.migrarPrefijos().then(m => {
  if (m?.cambios.length) console.log(`[batch] Prefixes from initials: ${m.cambios.map(c => `${c.antes || '—'} → ${c.ahora}`).join(', ')} (the ${m.batches_sv_existentes} existing SV-… batches are not renumbered)`)
})

// ── Utilidades HTTP ──
function send(res, status, body, headers = {}) {
  const json = body === undefined ? '' : JSON.stringify(body)
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers })
  res.end(json)
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (c) => {
      size += c.length
      if (size > limit) { reject(httpError(413, 'Demasiado grande.')); req.destroy(); return }
      chunks.push(c)
    })
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

async function readJson(req) {
  const buf = await readBody(req, MAX_JSON)
  if (!buf.length) return {}
  try { return JSON.parse(buf.toString('utf8')) } catch { throw httpError(400, 'JSON no válido.') }
}

function cookies(req) {
  const out = {}
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=')
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim())
  }
  return out
}

function sessionCookie(token, expires) {
  const attrs = [`${COOKIE}=${token}`, 'Path=/', 'HttpOnly', 'SameSite=Lax']
  attrs.push(expires ? `Expires=${new Date(expires).toUTCString()}` : 'Max-Age=0')
  return attrs.join('; ')
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
  '.pdf': 'application/pdf', '.txt': 'text/plain; charset=utf-8', '.csv': 'text/csv; charset=utf-8',
  '.wasm': 'application/wasm', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.zip': 'application/zip',
  '.jdx': 'chemical/x-jcamp-dx', '.dx': 'chemical/x-jcamp-dx', '.cif': 'chemical/x-cif',
}
const mimeOf = (file) => MIME[path.extname(file).toLowerCase()] || 'application/octet-stream'

/** Ruta dentro de `base` (o error si intenta salirse con «..») */
function inside(base, ...parts) {
  const p = path.resolve(base, ...parts)
  if (p !== base && !p.startsWith(base + path.sep)) throw httpError(400, 'Ruta no válida.')
  return p
}

function sendFile(res, file, { download = false, name } = {}) {
  const stat = fs.statSync(file)
  const fname = name || path.basename(file)
  res.writeHead(200, {
    'Content-Type': mimeOf(file),
    'Content-Length': stat.size,
    'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(fname)}`,
    'Cache-Control': 'private, max-age=0',
    'X-Content-Type-Options': 'nosniff',
  })
  fs.createReadStream(file).pipe(res)
}

// ── Páginas (API REST) ──
const pageOut = (p) => ({ ...p, autor: autorDe(p) })
function viewPageOr404(id) {
  const p = state.pages.get(id)
  if (!p) throw httpError(404, 'Página no encontrada.')
  return p
}
/** Una página que este usuario puede cambiar: si existe pero no es suya → 403 */
function ownPageOr404(id, user) {
  const p = viewPageOr404(id)
  if (!puedeEditar(user, p)) throw httpError(403, user.role === 'guest' ? 'Tu cuenta es de invitado: solo puedes ver.' : 'Esta página no es tuya: solo puedes cambiar las tuyas.')
  return p
}
const soloLectura = (user) => { if (!puedeCrear(user)) throw httpError(403, 'Tu cuenta es de invitado: solo puedes ver.') }
function descendantsOf(id) {
  const out = []
  const walk = (pid) => {
    for (const p of state.pages.values()) if (p.parent_id === pid) { out.push(p.id); walk(p.id) }
  }
  walk(id)
  return out
}

// ── Ubicaciones ──
const ubic = () => state.ubicaciones.ubicaciones
function locationPath(id) {
  const names = []
  const seen = new Set()
  let cur = ubic().find(u => u.id === id)
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id)
    names.unshift(cur.name)
    cur = ubic().find(u => u.id === cur.parent)
  }
  return names.join(' > ')
}
function refreshLocationTexts() {
  let changed = false
  for (const c of state.inventario.contenedores) {
    if (!c.location_id) continue
    const p = locationPath(c.location_id)
    if (p && c.location !== p) { c.location = p; changed = true }
  }
  if (changed) save.inventario()
}

// ── Copias de seguridad ──
// Mientras se copia, la carpeta lleva este final: un corte a mitad no deja nada que parezca una copia buena
const INCOMPLETA = '.incompleta'
// Tipos de copia que se borran solas (se guardan las COPIAS_AUTOMATICAS más recientes).
// «diaria» es de la versión antigua del disco. Las manuales, y las que no dicen su tipo, no se borran nunca.
const AUTOMATICAS = ['cierre', 'diaria']
const COPIAS_AUTOMATICAS = 10
// Si la copia al cerrar tarda más, SVNote se cierra igual (y lo avisa)
const COPIA_CIERRE_MAX_MS = Number(process.env.SVNOTE_COPIA_MAX_MS) || 5 * 60_000

function listBackups() {
  if (!fs.existsSync(BACKUP_DIR)) return []
  return fs.readdirSync(BACKUP_DIR, { withFileTypes: true })
    .filter(d => d.isDirectory() && !d.name.endsWith(INCOMPLETA))
    .map(d => {
      const info = path.join(BACKUP_DIR, d.name, '_copia.json')
      let fecha = null, tipo = null
      try { ({ fecha, tipo = null } = JSON.parse(fs.readFileSync(info, 'utf8'))) } catch { fecha = fs.statSync(path.join(BACKUP_DIR, d.name)).mtime.toISOString() }
      return { nombre: d.name, fecha, tipo }
    })
    .sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)))
}

async function makeBackup(user, { tipo = 'manual' } = {}) {
  await almacen.flush()
  const stamp = new Date().toISOString().replace(/:/g, '-').replace(/\..+$/, '') + (tipo === 'cierre' ? '_cierre' : '')
  await fsp.mkdir(BACKUP_DIR, { recursive: true })
  let nombre = stamp
  for (let n = 2; fs.existsSync(path.join(BACKUP_DIR, nombre)) || fs.existsSync(path.join(BACKUP_DIR, nombre + INCOMPLETA)); n++) nombre = `${stamp}_${n}`
  const dest = path.join(BACKUP_DIR, nombre)
  const temporal = dest + INCOMPLETA
  await fsp.cp(DATA_DIR, temporal, {
    recursive: true,
    // Fuera: temporales, sesiones abiertas y exportaciones (ya son una copia)
    filter: (src) => {
      const rel = path.relative(DATA_DIR, src)
      return !rel.endsWith('.tmp') && rel !== '_sesiones.json' && !rel.startsWith('_export_supabase_') && rel !== 'abiertos' && !rel.startsWith(`abiertos${path.sep}`)
    },
  })
  const fecha = new Date().toISOString()
  await fsp.writeFile(path.join(temporal, '_copia.json'), JSON.stringify({ fecha, tipo, por: user?.email || 'SVNote', origen: DATA_DIR }, null, 2))
  await fsp.rename(temporal, dest)
  return { nombre, fecha, ruta: dest }
}

// Errores de las copias: en un archivo junto a la carpeta de copias que solo crece (el registro
// de la versión portátil, app\registro.txt, se vacía en cada arranque). Las copias buenas no se apuntan.
const ERRORES_COPIAS = path.join(path.dirname(BACKUP_DIR), 'errores-copias.txt')
function apuntarErrorCopia(que, e) {
  const msg = `[copias] ${que}: ${e?.message || e}`
  console.error(msg)
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  const fecha = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
  try { fs.appendFileSync(ERRORES_COPIAS, `${fecha} · ${que} · ${BACKUP_DIR} · ${e?.message || e}${os.EOL}`) } catch (e2) { console.error(`[copias] Could not record it in ${ERRORES_COPIAS} either: ${e2.message}`) }
}

/** Deja solo las COPIAS_AUTOMATICAS más recientes. Solo borra carpetas cuyo _copia.json dice que son automáticas. */
async function rotarCopias() {
  // La copia buena más reciente de cada página dañada no se borra nunca (es de donde se recupera)
  const necesarias = new Set([...state.danadas.values()].map(d => copiaBuena(BACKUP_DIR, d.archivo)).filter(Boolean))
  const viejas = listBackups().filter(b => AUTOMATICAS.includes(b.tipo) && !necesarias.has(b.nombre)).slice(COPIAS_AUTOMATICAS)
  for (const b of viejas) await fsp.rm(path.join(BACKUP_DIR, b.nombre), { recursive: true, force: true })
  return viejas.length
}

/**
 * Copia al cerrar desde el menú del usuario. Nunca lanza un error ni se queda esperando más de
 * COPIA_CIERRE_MAX_MS: si falla, lo apunta en el registro y devuelve { ok: false, error }.
 */
let copiandoAlCerrar = null
function copiaAlCerrar(user) {
  if (copiandoAlCerrar) return copiandoAlCerrar
  copiandoAlCerrar = (async () => {
    const t0 = Date.now()
    let limite
    const tiempo = new Promise((_, mal) => { limite = setTimeout(() => mal(new Error(`la copia tardaba más de ${Math.round(COPIA_CIERRE_MAX_MS / 1000)} s`)), COPIA_CIERRE_MAX_MS) })
    try {
      const trabajo = makeBackup(user, { tipo: 'cierre' })
      trabajo.catch(() => {}) // si ya pasó el tiempo, su error llega tarde: que no tumbe el servidor
      const c = await Promise.race([trabajo, tiempo])
      let borradas = 0
      try { borradas = await rotarCopias() } catch (e) { apuntarErrorCopia('Could not remove the old automatic backups', e) }
      console.log(`[copias] Backup on close in ${c.ruta} (${Date.now() - t0} ms)${borradas ? ` · ${borradas} old one(s) removed` : ''}`)
      return { ok: true, nombre: c.nombre, borradas }
    } catch (e) {
      apuntarErrorCopia('Could not make the backup on close', e)
      return { ok: false, error: e.message }
    } finally {
      clearTimeout(limite)
    }
  })()
  return copiandoAlCerrar
}

// Al arrancar: fuera las copias que se cortaron a medias (solo carpetas «….incompleta» de SVNote)
try {
  for (const d of fs.existsSync(BACKUP_DIR) ? fs.readdirSync(BACKUP_DIR, { withFileTypes: true }) : []) {
    if (d.isDirectory() && d.name.endsWith(INCOMPLETA)) {
      fs.rmSync(path.join(BACKUP_DIR, d.name), { recursive: true, force: true })
      console.log(`[copias] Removed a half-finished backup: ${d.name}`)
    }
  }
} catch (e) { apuntarErrorCopia('Could not check for half-finished backups', e) }

// ── Rutas ──
async function handleApi(req, res, url, user) {
  const method = req.method
  const parts = url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean).map(decodeURIComponent)
  const [a, b, c] = parts

  // Salud (sin sesión)
  if (a === 'salud' && method === 'GET') {
    return send(res, 200, { ok: true, servidor: 'svnote-local', desarrollo: DESARROLLO, datos: DATA_DIR, copias: BACKUP_DIR, needsSetup: auth.users().length === 0, desdeEstePC: esPeticionLocal(req) })
  }

  // ── Autenticación ──
  if (a === 'auth') {
    if (b === 'sesion' && method === 'GET') {
      return send(res, 200, { user: auth.publicUser(user), needsSetup: auth.users().length === 0 })
    }
    if (b === 'primer-admin' && method === 'POST') {
      if (auth.users().length > 0) throw httpError(403, 'Ya hay usuarios: el administrador ya está creado.')
      // Solo desde el ordenador donde está SVNote (como «Cerrar SVNote»): en un servidor abierto a la
      // red, nadie de fuera puede adelantarse y quedarse de administrador
      if (!esPeticionLocal(req)) throw httpError(403, 'El administrador solo se puede crear desde el ordenador donde está SVNote.')
      const body = await readJson(req)
      const nombre = String(body.full_name ?? '').trim()
      if (!nombre) throw httpError(400, 'Escribe tu nombre.')
      const nombreLab = nombreLaboratorio(body.laboratorio, { obligatorio: false })
      const u = await auth.createUser({ email: body.email, password: body.password, role: 'admin', perfil: { full_name: nombre } })
      const s = auth.newSession(u.id)
      console.log(`[auth] Administrator created: ${u.email}`)
      if (nombreLab) { state.laboratorio.nombre = nombreLab; await save.laboratorio() }
      laboratorio.migrarAutores()
      return send(res, 200, { user: auth.publicUser(u) }, { 'Set-Cookie': sessionCookie(s.token, s.expires) })
    }
    if (b === 'entrar' && method === 'POST') {
      const body = await readJson(req)
      const u = await auth.login(body.email, body.password)
      const s = auth.newSession(u.id)
      return send(res, 200, { user: auth.publicUser(u) }, { 'Set-Cookie': sessionCookie(s.token, s.expires) })
    }
    if (b === 'registro' && method === 'POST') {
      // El laboratorio es compartido (todos ven lo de todos): solo se entra con invitación
      throw httpError(403, 'Para entrar en SVNote hace falta una invitación del administrador del laboratorio.')
    }
    if (b === 'salir' && method === 'POST') {
      auth.endSession(cookies(req)[COOKIE])
      return send(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie('', 0) })
    }
    if (b === 'contrasena' && method === 'POST') {
      if (!user) throw httpError(401, 'Inicia sesión.')
      const body = await readJson(req)
      await auth.setPassword(user, body.password)
      return send(res, 200, { ok: true })
    }
    throw httpError(404, 'No existe.')
  }

  // ── Invitación (sin sesión: la abre quien todavía no tiene cuenta) ──
  if (a === 'invitacion' && b) {
    if (!c && method === 'GET') {
      const inv = invitaciones.porToken(b)
      return send(res, 200, { email: inv.email, role: inv.role, caduca: inv.caduca, idioma: invitaciones.publica(inv).idioma, laboratorio: laboratorio.get().nombre })
    }
    if (c === 'aceptar' && method === 'POST') {
      const body = await readJson(req)
      const u = await invitaciones.aceptar(b, body)
      const s = auth.newSession(u.id)
      console.log(`[lab] ${u.email} accepted the invitation (${u.role})`)
      return send(res, 200, { user: auth.publicUser(u) }, { 'Set-Cookie': sessionCookie(s.token, s.expires) })
    }
  }

  // A partir de aquí, todo pide sesión (y no estar bloqueado: lo mira userFromToken)
  if (!user) throw httpError(401, 'Inicia sesión.')

  // ── Pestañas abiertas y «Cerrar SVNote» ──
  if (a === 'presencia') {
    if (!b && method === 'POST') {
      const body = await readJson(req)
      apagado.latido(body.pestana, user.id)
      return send(res, 200, { otros: apagado.otros(user.id) })
    }
    if (!b && method === 'GET') return send(res, 200, { otros: apagado.otros(user.id), pestanas: apagado.pestanasAbiertas() })
    if (b === 'salir' && method === 'POST') {
      const body = await readJson(req)
      apagado.salirPestana(body.pestana)
      return send(res, 200, { ok: true })
    }
  }
  if (a === 'apagar' && method === 'POST') {
    // Desde este mismo PC, cualquiera con sesión; desde otro equipo de la red, solo el administrador
    if (!esPeticionLocal(req) && user.role !== 'admin') throw httpError(403, 'Solo el administrador puede cerrar SVNote desde otro equipo.')
    console.log(`[apagar] ${user.email} is closing SVNote`)
    // Primero la copia de seguridad (siempre; si falla, se cierra igual y la app lo avisa)
    const copia = await copiaAlCerrar(user)
    res.on('finish', () => { apagado.apagar(`requested by ${user.email}`) })
    return send(res, 200, { ok: true, copia })
  }

  // ── Tablas virtuales (lo que usa la app) ──
  if (a === 'db' && method === 'POST') {
    const q = await readJson(req)
    const out = await tablas.run(q, user)
    // Se responde cuando lo cambiado ya está escrito en disco
    if (q.op !== 'select') await almacen.flush()
    return send(res, 200, out)
  }

  // ── Páginas ──
  if (a === 'paginas') {
    if (!b && method === 'GET') {
      const lab = url.searchParams.get('alcance') === 'lab'
      const list = [...state.pages.values()].filter(p => lab || autorDe(p) === user.id)
        .map(({ canvas, tabs, ...head }) => ({ ...head, autor: autorDe(head), tiene_canvas: !!canvas, pestanas: tabs.length, comentarios: comentarios.contar(head.id) }))
      return send(res, 200, list)
    }
    if (!b && method === 'POST') {
      soloLectura(user)
      const body = await readJson(req)
      const head = await tablas.T.pages.insert(body, user)
      const p = state.pages.get(head.id)
      if (body.canvas) { p.canvas = { molfile: body.canvas.molfile ?? '', ketcher_svg: body.canvas.ketcher_svg ?? null } }
      if (Array.isArray(body.tabs)) for (const t of body.tabs) tablas.T.tabs_data.insert({ ...t, page_id: p.id }, user)
      await save.page(p)
      return send(res, 201, pageOut(p))
    }
    if (b && !c && method === 'GET') return send(res, 200, pageOut(viewPageOr404(b)))
    if (b && !c && method === 'PUT') {
      const p = ownPageOr404(b, user)
      const body = await readJson(req)
      const { canvas, tabs, ...head } = body
      Object.assign(p, Object.fromEntries(Object.entries(head).filter(([k]) => !['id', 'user_id', 'autor', 'formato', 'version', 'created_at'].includes(k))))
      if ('status' in head) p.status = estadoGuardable(p.status)
      if (canvas !== undefined) p.canvas = canvas ? { molfile: canvas.molfile ?? '', ketcher_svg: canvas.ketcher_svg ?? null } : null
      if (Array.isArray(tabs)) {
        const nuevas = tabs.map((t, i) => ({ id: t.id || crypto.randomUUID(), frag_idx: t.frag_idx ?? -1, tab_type: t.tab_type, tab_order: t.tab_order ?? i, data: t.data ?? {}, deleted_at: t.deleted_at ?? null, created_at: t.created_at || new Date().toISOString() }))
        comprobarCerradas(p.tabs, nuevas)
        p.tabs.forEach(t => almacen.tabIndex.delete(t.id))
        p.tabs = nuevas
        p.tabs.forEach(t => almacen.tabIndex.set(t.id, p.id))
      }
      await save.page(p)
      return send(res, 200, pageOut(p))
    }
    if (b && c === 'papelera' && method === 'POST') {
      const p = ownPageOr404(b, user)
      p.deleted_at = new Date().toISOString()
      await save.page(p)
      return send(res, 200, pageOut(p))
    }
    if (b && c === 'restaurar' && method === 'POST') {
      const p = ownPageOr404(b, user)
      p.deleted_at = null
      await save.page(p)
      return send(res, 200, pageOut(p))
    }
    if (b && !c && method === 'DELETE') {
      ownPageOr404(b, user)
      const ids = [b, ...descendantsOf(b)]
      // Nada se borra si alguna lleva ejecuciones cerradas y firmadas
      for (const id of ids) { const p = state.pages.get(id); if (p && puedeEditar(user, p)) comprobarBorrable(p) }
      for (const id of ids) {
        const p = state.pages.get(id)
        if (p && puedeEditar(user, p)) await tablas.T.pages.remove({ id })
      }
      return send(res, 200, { borradas: ids.length })
    }
    // Historial de cambios
    if (b && c === 'historial' && method === 'GET' && !parts[3]) {
      viewPageOr404(b)
      return send(res, 200, historial.lista(b))
    }
    if (b && c === 'historial' && parts[3] && !parts[4] && method === 'GET') {
      viewPageOr404(b)
      const v = historial.version(b, Number(parts[3]))
      if (!v) throw httpError(404, 'Esa versión no existe.')
      return send(res, 200, pageOut(v))
    }
    if (b && c === 'historial' && parts[3] && parts[4] === 'restaurar' && method === 'POST') {
      const p = ownPageOr404(b, user)
      const n = Number(parts[3])
      const v = historial.version(b, n)
      if (!v) throw httpError(404, 'Esa versión no existe.')
      const entrada = historial.entradas(b).find(e => e.n === n)
      // Se recupera el contenido (no el sitio en el árbol, la papelera ni el autor)
      comprobarCerradas(p.tabs, v.tabs || [])
      for (const k of ['title', 'status', 'tags', 'batch_id']) p[k] = v[k] ?? null
      p.status = estadoGuardable(p.status)
      p.canvas = v.canvas ?? null
      p.tabs.forEach(t => almacen.tabIndex.delete(t.id))
      p.tabs = v.tabs || []
      p.tabs.forEach(t => almacen.tabIndex.set(t.id, p.id))
      const store = contexto.getStore()
      if (store) store.restaura = { n, fecha: entrada?.fin || entrada?.fecha }
      await save.page(p)
      if (store) delete store.restaura
      return send(res, 200, pageOut(p))
    }
    // Comentarios: cualquiera que vea la página, también un invitado
    if (b && c === 'comentarios' && !parts[3]) {
      viewPageOr404(b)
      if (method === 'GET') return send(res, 200, comentarios.lista(b))
      if (method === 'POST') return send(res, 201, await comentarios.crear(b, user, (await readJson(req)).texto))
    }
    if (b && c === 'comentarios' && parts[3] && !parts[4]) {
      viewPageOr404(b)
      if (method === 'PATCH') return send(res, 200, await comentarios.editar(b, parts[3], user, (await readJson(req)).texto))
      if (method === 'DELETE') { await comentarios.borrar(b, parts[3], user); return send(res, 200, { ok: true }) }
    }
    // Cerrar y firmar / reabrir una ejecución
    if (b && c === 'ejecuciones' && parts[3] && ['cerrar', 'reabrir'].includes(parts[4]) && method === 'POST') {
      const p = ownPageOr404(b, user)
      const body = await readJson(req)
      if (parts[4] === 'cerrar') cerrar(p, parts[3], user)
      else reabrir(p, parts[3], user, body.motivo)
      await save.page(p)
      return send(res, 200, pageOut(p))
    }
    if (b && c === 'ejecuciones' && parts[3] && parts[4] === 'verificar' && method === 'GET') {
      const p = viewPageOr404(b)
      const found = buscarEjecucion(p, parts[3])
      if (!found) throw httpError(404, 'Esa ejecución no existe.')
      return send(res, 200, { cerrada: !!found.run.cierre, valida: verificar(p.id, found.run), cierre: found.run.cierre || null })
    }
    // «Usar como base»: página NUEVA del usuario a partir de esta
    if (b && c === 'base' && method === 'POST') {
      soloLectura(user)
      const src = viewPageOr404(b)
      const body = await readJson(req)
      if (body.proyecto) {
        const proj = state.pages.get(body.proyecto)
        if (!proj) throw httpError(400, 'Ese proyecto no existe.')
        if (!puedeEditar(user, proj)) throw httpError(403, 'Solo puedes crear páginas en tus proyectos.')
      }
      const p = await usarComoBase({ almacen, auth, batch, src, user, opciones: body })
      const { canvas, tabs, ...head } = p
      return send(res, 201, { ...head, tiene_canvas: !!canvas, pestanas: tabs.length, next_batch_number: user.perfil?.next_batch_number })
    }
    // Reasignar el autor (solo admin): la página y, si se pide, todo lo que cuelga de ella
    if (b && c === 'autor' && method === 'POST') {
      if (user.role !== 'admin') throw httpError(403, 'Solo un administrador puede reasignar autores.')
      const p = viewPageOr404(b)
      const body = await readJson(req)
      const nuevo = auth.findById(body.autor)
      if (!nuevo || nuevo.baja) throw httpError(400, 'Esa persona no existe o está de baja.')
      if (nuevo.role === 'guest') throw httpError(400, 'Un invitado no puede ser autor.')
      const ids = [p.id, ...(body.hijas === false ? [] : descendantsOf(p.id))]
      for (const id of ids) {
        const q = state.pages.get(id)
        q.autor = nuevo.id
        q.user_id = nuevo.id
        save.page(q, { keepDate: true })
      }
      console.log(`[lab] ${user.email} reassigns ${ids.length} page(s) to ${nuevo.email}`)
      return send(res, 200, { reasignadas: ids.length, autor: nuevo.id })
    }
  }

  // ── Proyecto de demo: se convierte UNA vez en páginas reales del usuario ──
  if (a === 'demo' && b === 'convertir' && method === 'POST') {
    return send(res, 200, await demo.convertir(user))
  }

  // ── Batch: el siguiente de esta persona (lo reparte el servidor, nunca se repite) ──
  if (a === 'batch' && b === 'siguiente' && method === 'POST') {
    soloLectura(user)
    const id = await batch.siguiente(user)
    return send(res, 200, { batch: id, next_batch_number: user.perfil.next_batch_number })
  }

  // ── Exportar los datos de una persona (los propios; el admin, de cualquiera) ──
  if (a === 'exportar' && method === 'GET' && (b === 'datos' || b === 'zip')) {
    const id = url.searchParams.get('usuario') || user.id
    if (id !== user.id && user.role !== 'admin') throw httpError(403, 'Solo puedes exportar tus datos.')
    const persona = auth.findById(id)
    if (!persona) throw httpError(404, 'Usuario no encontrado.')
    const proyectos = (url.searchParams.get('proyectos') || '').split(',').map(s => s.trim()).filter(Boolean)
    if (b === 'datos') return send(res, 200, exportar.bundle(persona, proyectos))
    await almacen.flush()
    const { buffer, nombre } = exportar.zip(persona, proyectos, url.searchParams.get('lang') === 'en' ? 'en' : 'es')
    res.writeHead(200, {
      'Content-Type': 'application/zip', 'Content-Length': buffer.length, 'Cache-Control': 'no-store',
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(nombre)}`,
    })
    return res.end(buffer)
  }

  // ── Laboratorio: nombre y personas (para mostrar autores) ──
  if (a === 'laboratorio' && !b && method === 'GET') {
    const lab = laboratorio.get()
    return send(res, 200, {
      id: lab.id, nombre: lab.nombre, creado: lab.creado,
      personas: auth.users().map(u => ({
        id: u.id, nombre: u.perfil?.full_name || u.email.split('@')[0], role: normRole(u.role),
        baja: !!u.baja, ...(user.role === 'admin' ? { email: u.email } : {}),
      })),
    })
  }

  // ── Compuestos ──
  if (a === 'compuestos' && b) {
    const cs = b
    const byUser = state.compounds.compuestos[cs] || {}
    if (method === 'GET') return send(res, 200, byUser[user.id] ? { ...byUser[user.id], canonical_smiles: cs } : null)
    if (method === 'PUT') {
      const body = await readJson(req)
      const out = await tablas.run({ table: 'compound_data', op: 'upsert', values: { ...body, canonical_smiles: cs }, onConflict: 'user_id,canonical_smiles', returning: true }, user)
      return send(res, 200, out.data[0])
    }
  }

  // ── Inventario y catálogo (listas con id) ──
  const listRoutes = { inventario: 'lab_inventory', catalogo: 'reagent_catalog' }
  if (listRoutes[a]) {
    const table = listRoutes[a]
    if (!b && method === 'GET') return send(res, 200, (await tablas.run({ table, op: 'select' }, user)).data)
    if (!b && method === 'POST') {
      const body = await readJson(req)
      if (table === 'lab_inventory' && body.location_id) body.location = locationPath(body.location_id)
      return send(res, 201, (await tablas.run({ table, op: 'insert', values: body, returning: true }, user)).data[0])
    }
    if (b && method === 'PUT') {
      const body = await readJson(req)
      if (table === 'lab_inventory' && body.location_id) body.location = locationPath(body.location_id)
      const out = await tablas.run({ table, op: 'update', values: body, filters: [{ col: 'id', op: 'eq', val: b }], returning: true }, user)
      if (!out.data.length) throw httpError(404, 'No encontrado.')
      return send(res, 200, out.data[0])
    }
    if (b && method === 'DELETE') {
      await tablas.run({ table, op: 'delete', filters: [{ col: 'id', op: 'eq', val: b }] }, user)
      return send(res, 200, { ok: true })
    }
  }

  // ── Ubicaciones (árbol compartido por el laboratorio) ──
  if (a === 'ubicaciones') {
    if (method !== 'GET') soloLectura(user)
    if (!b && method === 'GET') {
      const counts = {}
      for (const ct of state.inventario.contenedores) if (ct.location_id) counts[ct.location_id] = (counts[ct.location_id] || 0) + 1
      return send(res, 200, ubic().map(u => ({ ...u, ruta: locationPath(u.id), contenedores: counts[u.id] || 0 })))
    }
    if (!b && method === 'POST') {
      const body = await readJson(req)
      const name = String(body.name || '').trim()
      if (!name) throw httpError(400, 'Falta el nombre.')
      if (body.parent && !ubic().some(u => u.id === body.parent)) throw httpError(400, 'La ubicación padre no existe.')
      const u = { id: crypto.randomUUID(), parent: body.parent || null, name }
      ubic().push(u)
      await save.ubicaciones()
      return send(res, 201, { ...u, ruta: locationPath(u.id) })
    }
    if (b && method === 'PUT') {
      const u = ubic().find(x => x.id === b)
      if (!u) throw httpError(404, 'Ubicación no encontrada.')
      const body = await readJson(req)
      if (body.name !== undefined) {
        const name = String(body.name).trim()
        if (!name) throw httpError(400, 'Falta el nombre.')
        u.name = name
      }
      if (body.parent !== undefined) {
        const np = body.parent || null
        // No se puede mover dentro de sí misma ni de una de sus hijas
        for (let cur = np; cur; cur = ubic().find(x => x.id === cur)?.parent) {
          if (cur === u.id) throw httpError(400, 'No se puede mover una ubicación dentro de sí misma.')
        }
        if (np && !ubic().some(x => x.id === np)) throw httpError(400, 'La ubicación padre no existe.')
        u.parent = np
      }
      await save.ubicaciones()
      refreshLocationTexts()
      return send(res, 200, { ...u, ruta: locationPath(u.id) })
    }
    if (b && method === 'DELETE') {
      if (ubic().some(x => x.parent === b)) throw httpError(400, 'Tiene ubicaciones dentro: muévelas o bórralas antes.')
      if (state.inventario.contenedores.some(ct => ct.location_id === b)) throw httpError(400, 'Tiene contenedores: muévelos antes.')
      state.ubicaciones.ubicaciones = ubic().filter(x => x.id !== b)
      await save.ubicaciones()
      return send(res, 200, { ok: true })
    }
  }

  // ── Perfil ──
  if (a === 'perfil') {
    if (method === 'GET') return send(res, 200, (await tablas.run({ table: 'profiles', op: 'select', filters: [{ col: 'id', op: 'eq', val: user.id }], single: 'single' }, user)).data)
    if (method === 'PUT') {
      const body = await readJson(req)
      return send(res, 200, (await tablas.run({ table: 'profiles', op: 'update', values: body, filters: [{ col: 'id', op: 'eq', val: user.id }], returning: true }, user)).data[0])
    }
  }

  // ── Adjuntos ──
  if (a === 'adjuntos') {
    if (!b && method === 'POST') {
      const carpeta = String(url.searchParams.get('carpeta') || '')
      const nombre = String(url.searchParams.get('nombre') || 'archivo')
      const segs = carpeta.split('/').filter(Boolean)
      checkAttachmentFolder(segs, user, true)
      const dir = inside(almacen.adjuntosDir, ...segs.map(safeSegment))
      await fsp.mkdir(dir, { recursive: true })
      const buf = await readBody(req, MAX_FILE)
      const final = uniqueName(dir, nombre)
      await almacen.writeAtomic(path.join(dir, final), buf).catch(async () => {
        await fsp.writeFile(path.join(dir, final), buf)
      })
      const rel = ['adjuntos', ...segs.map(safeSegment), final].join('/')
      return send(res, 201, {
        name: final, size: buf.length, type: req.headers['content-type'] || mimeOf(final),
        path: rel, dataUrl: `/api/${rel.split('/').map(encodeURIComponent).join('/')}`,
      })
    }
    if (b && (method === 'GET' || method === 'DELETE')) {
      const segs = parts.slice(1)
      checkAttachmentFolder(segs.slice(0, -1), user, method === 'DELETE')
      const file = inside(almacen.adjuntosDir, ...segs.map(safeSegment))
      if (!fs.existsSync(file) || !fs.statSync(file).isFile()) throw httpError(404, 'Archivo no encontrado.')
      if (method === 'DELETE') { await fsp.rm(file, { force: true }); return send(res, 200, { ok: true }) }
      return sendFile(res, file, { download: url.searchParams.has('descargar') })
    }
  }

  // ── Abrir con… ──
  if (a === 'abrir') {
    if (!b && method === 'GET') return send(res, 200, await abrir.estado(req))
    if (!b && method === 'POST') {
      const body = await readJson(req)
      checkAttachmentFolder(String(body.archivo || '').split('/').filter(Boolean).slice(1, -1), user, false)
      return send(res, 200, await abrir.abrir(req, body))
    }
    if (b === 'programas' && !c && method === 'POST') return send(res, 201, await abrir.registrar(req, (await readJson(req)).ruta))
    if (b === 'programas' && c && method === 'DELETE') return send(res, 200, await abrir.quitar(req, c))
    if (b === 'buscar' && method === 'POST') { await abrir.detectar({ otraVez: true }); return send(res, 200, await abrir.estado(req)) }
    if (b === 'preferencias' && method === 'PUT') { const body = await readJson(req); return send(res, 200, await abrir.preferir(req, body.grupo, body.programa || null)) }
    if (b === 'abiertos' && c && method === 'GET') return send(res, 200, abrir.cambiado(req, c))
    if (b === 'abiertos' && c && method === 'POST') {
      const accion = parts[3]
      if (accion === 'guardar') {
        soloLectura(user)
        const info = abrir.cambiado(req, c)
        checkAttachmentFolder(info.original.split('/').slice(1, -1), user, true)
        return send(res, 201, await abrir.guardarVersion(req, c, uniqueName))
      }
      if (accion === 'olvidar') return send(res, 200, await abrir.olvidar(req, c))
    }
  }

  // ── Páginas dañadas (no se pudieron leer al arrancar): las de uno; el admin, todas ──
  if (a === 'paginas-danadas' && method === 'GET') {
    const paginas = [...state.danadas.values()]
      .filter(d => user.role === 'admin' || d.user_id === user.id || d.autor === user.id)
      .map(d => {
        const copia = copiaBuena(BACKUP_DIR, d.archivo)
        return {
          id: d.id, title: d.title, user_id: d.user_id, parent_id: d.parent_id, position: d.position,
          is_folder: d.is_folder, deleted_at: d.deleted_at, motivo: d.motivo,
          archivo: d.ruta, copia: copia ? path.join(BACKUP_DIR, copia, d.archivo) : null,
          nombreArchivo: path.basename(d.archivo),
        }
      })
    return send(res, 200, { datos: DATA_DIR, paginasDir: almacen.paginasDir, copias: BACKUP_DIR, paginas })
  }

  // ── Copias de seguridad ──
  if (a === 'copias') {
    if (method === 'GET') {
      const copias = listBackups()
      return send(res, 200, { datos: DATA_DIR, carpeta: BACKUP_DIR, copias, ultima: copias[0]?.fecha || null })
    }
    if (method === 'POST') {
      soloLectura(user)
      let copia
      try { copia = await makeBackup(user) } catch (e) { apuntarErrorCopia(`No se pudo hacer la copia a mano (${user.email})`, e); throw e }
      console.log(`[copias] Backup made by ${user.email} in ${copia.ruta}`)
      return send(res, 201, copia)
    }
  }

  // ── Invitaciones y red (solo admin) ──
  if (a === 'invitaciones' || a === 'red') {
    if (user.role !== 'admin') throw httpError(403, 'Solo para administradores.')
    if (a === 'red' && method === 'GET') return send(res, 200, { modoRed: !esLoopback(HOST), host: HOST, puerto: PORT, ips: ipsLocales() })
    if (!b && method === 'GET') return send(res, 200, invitaciones.pendientes())
    if (!b && method === 'POST') return send(res, 201, await invitaciones.crear(await readJson(req), user))
    if (b && c === 'reenviar' && method === 'POST') return send(res, 200, await invitaciones.reenviar(b, await readJson(req)))
    if (b && !c && method === 'DELETE') return send(res, 200, await invitaciones.anular(b))
  }

  // ── Usuarios (solo admin) ──
  if (a === 'usuarios') {
    if (user.role !== 'admin') throw httpError(403, 'Solo para administradores.')
    if (!b && method === 'GET') {
      const cuenta = {}
      for (const p of state.pages.values()) if (!p.deleted_at) cuenta[autorDe(p)] = (cuenta[autorDe(p)] || 0) + 1
      return send(res, 200, auth.users().map(u => ({ ...auth.publicUser(u), full_name: u.perfil?.full_name || '', baja_info: u.baja || null, paginas: cuenta[u.id] || 0 })))
    }
    // Dar de baja: sin borrar nada; se cierran sus sesiones en el servidor y ya no entra
    if (b && c === 'baja' && method === 'POST') {
      const u = auth.findById(b)
      if (!u) throw httpError(404, 'Usuario no encontrado.')
      if (u.id === user.id) throw httpError(400, 'No puedes darte de baja a ti mismo.')
      if (u.baja) return send(res, 200, auth.publicUser(u))
      if (u.role === 'admin' && !auth.users().some(x => x.id !== u.id && x.role === 'admin' && !x.baja)) throw httpError(400, 'Es el único administrador.')
      u.baja = { fecha: new Date().toISOString(), por: user.id }
      auth.endAllSessionsOf(u.id)
      await save.usuarios()
      console.log(`[lab] ${user.email} removes ${u.email} from the lab`)
      return send(res, 200, auth.publicUser(u))
    }
    // Reasignar las páginas de una persona (todas, o solo las indicadas) a otra
    if (b && c === 'reasignar' && method === 'POST') {
      const de = auth.findById(b)
      if (!de) throw httpError(404, 'Usuario no encontrado.')
      const body = await readJson(req)
      const a2 = auth.findById(body.a)
      if (!a2 || a2.baja) throw httpError(400, 'Esa persona no existe o está de baja.')
      if (a2.role === 'guest') throw httpError(400, 'Un invitado no puede ser autor.')
      const solo = Array.isArray(body.paginas) ? new Set(body.paginas) : null
      let n = 0
      for (const p of state.pages.values()) {
        if (autorDe(p) !== de.id || (solo && !solo.has(p.id))) continue
        p.autor = a2.id
        p.user_id = a2.id
        save.page(p, { keepDate: true })
        n++
      }
      console.log(`[lab] ${user.email} reassigns ${n} page(s) from ${de.email} to ${a2.email}`)
      return send(res, 200, { reasignadas: n })
    }
    if (b && method === 'PATCH') {
      const u = auth.findById(b)
      if (!u) throw httpError(404, 'Usuario no encontrado.')
      const body = await readJson(req)
      if (body.blocked !== undefined) {
        if (u.id === user.id && body.blocked) throw httpError(400, 'No puedes bloquearte a ti mismo.')
        u.blocked = !!body.blocked
        if (u.blocked) auth.endAllSessionsOf(u.id)
      }
      if (body.role !== undefined) {
        if (u.id === user.id && normRole(body.role) !== 'admin') throw httpError(400, 'No puedes quitarte el rol de administrador a ti mismo.')
        u.role = normRole(body.role)
      }
      if (body.password) await auth.setPassword(u, body.password)
      await save.usuarios()
      return send(res, 200, auth.publicUser(u))
    }
  }

  throw httpError(404, 'No existe esa ruta de la API.')
}

/**
 * ¿Puede este usuario usar esta carpeta de adjuntos?
 * Leer: los de cualquier página del laboratorio (y el inventario propio).
 * Escribir o borrar: solo en páginas propias y su inventario; nunca un invitado.
 */
function checkAttachmentFolder(segs, user, write = false) {
  if (!segs.length) throw httpError(400, 'Falta la carpeta.')
  if (write) soloLectura(user)
  if (segs[0] === 'inventario') {
    const id = segs[1]
    const ct = state.inventario.contenedores.find(x => x.id === id)
    if (id && ct && ct.user_id !== user.id) throw httpError(403, 'No es tuyo.')
    return
  }
  const p = state.pages.get(segs[0])
  if (p && write && !puedeEditar(user, p)) throw httpError(403, 'Esta página no es tuya: solo puedes cambiar las tuyas.')
}

// ── Archivos de la app ya compilada (npm run build) — útil en el servidor del laboratorio ──
// Comprimidos con gzip (una vez por archivo y fecha; se guardan en memoria)
const COMPRIMIBLE = /\.(html|m?js|css|json|svg|wasm|txt|map)$/i
const gzipCache = new Map()   // ruta → { mtime, promesa del Buffer comprimido }
function gzipDe(file, stat) {
  const hit = gzipCache.get(file)
  if (hit && hit.mtime === stat.mtimeMs) return hit.zip
  const zip = fsp.readFile(file).then(buf => new Promise((ok, ko) =>
    zlib.gzip(buf, { level: 6 }, (err, out) => err ? ko(err) : ok(out))))
  gzipCache.set(file, { mtime: stat.mtimeMs, zip })
  zip.catch(() => gzipCache.delete(file))
  return zip
}

function serveStatic(req, res, url) {
  if (!fs.existsSync(DIST_DIR)) return false
  let file
  try { file = inside(DIST_DIR, '.' + decodeURIComponent(url.pathname)) } catch { return false }
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(DIST_DIR, 'index.html')
  if (!fs.existsSync(file)) return false
  const stat = fs.statSync(file)
  // Lo de assets/ lleva un hash en el nombre: no cambia nunca → caché de un año.
  // El resto (index.html, iconos…) se vuelve a comprobar cada vez (304 si no ha cambiado).
  const enAssets = path.relative(DIST_DIR, file).split(path.sep)[0] === 'assets'
  const etag = `"${stat.size.toString(36)}-${Math.floor(stat.mtimeMs).toString(36)}"`
  const headers = {
    'Content-Type': mimeOf(file),
    'Cache-Control': enAssets ? 'public, max-age=31536000, immutable' : 'no-cache',
    'ETag': etag,
    'Vary': 'Accept-Encoding',
  }
  if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers); res.end(); return true }
  const quiereGzip = /\bgzip\b/.test(req.headers['accept-encoding'] || '')
  if (quiereGzip && COMPRIMIBLE.test(file) && stat.size > 1024) {
    gzipDe(file, stat).then(zip => {
      res.writeHead(200, { ...headers, 'Content-Encoding': 'gzip', 'Content-Length': zip.length })
      res.end(zip)
    }, () => {
      res.writeHead(200, { ...headers, 'Content-Length': stat.size })
      fs.createReadStream(file).pipe(res)
    })
    return true
  }
  res.writeHead(200, { ...headers, 'Content-Length': stat.size })
  fs.createReadStream(file).pipe(res)
  return true
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost')
  let user = null
  try {
    if (apagado.apagando) return send(res, 503, { error: 'SVNote se está cerrando.' })
    if (!url.pathname.startsWith('/api/') && url.pathname !== '/api') {
      if (req.method === 'GET' && serveStatic(req, res, url)) return
      return send(res, 404, { error: 'Esto es la API de SVNote. Abre la app en http://localhost:5173/' })
    }
    // Defensa CSRF: lo que cambia datos tiene que venir de la app (cabecera propia)
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.headers['x-svnote'] !== '1') {
      throw httpError(403, 'Falta la cabecera X-SVNote.')
    }
    apagado.peticion(res)
    user = auth.userFromToken(cookies(req)[COOKIE])
    if (req.method !== 'GET') {
      // Las respuestas de escritura salen cuando los archivos ya están en disco
      const end = res.end.bind(res)
      res.end = (...args) => { almacen.flush().catch(() => {}).finally(() => end(...args)); return res }
    }
    // Contexto de la petición: el historial sabe así quién hace cada cambio
    await contexto.run({ user }, () => handleApi(req, res, url, user))
  } catch (err) {
    const status = err.status || 500
    if (status >= 500) console.error(`[api] ${req.method} ${url.pathname}:`, err)
    // El error, en el idioma de quien lo pide (la app manda X-SVNote-Lang)
    if (!res.headersSent) send(res, status, { error: traducirError(err.message || 'Error interno', idiomaPeticion(req, user)) })
    else res.end()
  }
})

// Cierre limpio («Cerrar SVNote», Ctrl+C o sin pestañas abiertas)
const MINUTOS_SIN_PESTANAS = Number(process.env.SVNOTE_APAGAR_SIN_PESTANAS ?? CONFIG.apagarSinPestanasMinutos ?? 0) || 0
const apagado = createApagado({ server, almacen, auth, minutosSinPestanas: MINUTOS_SIN_PESTANAS })

// Se abre el puerto cuando lo del arranque (migraciones) ya está escrito en disco
await almacen.flush()
server.listen(PORT, HOST, () => {
  // Lo que lee la persona: en inglés y en castellano (inglés primero), como el LEEME de la portátil
  const where = HOST === '0.0.0.0' || HOST === '::' ? `all network interfaces, port ${PORT}` : `http://${HOST}:${PORT}`
  console.log(`SVNote · local server on ${where}`)
  console.log(`  Data:    ${DATA_DIR}${DESARROLLO ? "  (DEVELOPMENT MODE · test data)" : ""}`)
  console.log(`  Backups: ${BACKUP_DIR}`)
  console.log(`  ${state.pages.size} pages · ${state.inventario.contenedores.length} containers · ${auth.users().length} users`)
  if (MINUTOS_SIN_PESTANAS > 0) {
    console.log(`  It closes by itself after ${MINUTOS_SIN_PESTANAS} min with no SVNote tab open.`)
    console.log(`  Se cierra solo tras ${MINUTOS_SIN_PESTANAS} min sin ninguna pestaña de SVNote abierta.`)
  }
  if (auth.users().length === 0) {
    console.log('\n  ⚠ No users yet: open the app in the browser and create the administrator.')
    console.log('    Aún no hay usuarios: abre la app en el navegador y crea el administrador.\n')
  }
  if (HOST !== '127.0.0.1' && HOST !== 'localhost' && HOST !== '::1') {
    console.warn('\n  ⚠ WARNING: the server accepts connections from OTHER computers.')
    console.warn('    Use it only on the lab network (never open to the Internet).')
    console.warn('    ATENCIÓN: el servidor acepta conexiones de OTROS equipos.')
    console.warn('    Úsalo solo en la red del laboratorio (nunca abierto a Internet).\n')
  }
  precomprimir()
})

// Tras arrancar, comprime en segundo plano (uno detrás de otro) lo grande de assets/, para que
// la primera vez que se abre Ketcher no haya que esperar a comprimir 16 MB.
async function precomprimir() {
  const dir = path.join(DIST_DIR, 'assets')
  let files = []
  try { files = await fsp.readdir(dir) } catch { return }
  for (const f of files) {
    const file = path.join(dir, f)
    try {
      const stat = await fsp.stat(file)
      if (stat.isFile() && stat.size > 100 * 1024 && COMPRIMIBLE.test(f)) await gzipDe(file, stat)
    } catch { /* se comprimirá cuando se pida */ }
  }
}

// Al cerrar (Ctrl+C), termina de escribir lo pendiente (como «Cerrar SVNote»)
for (const sig of ['SIGINT', 'SIGTERM', 'SIGBREAK']) {
  process.on(sig, () => { apagado.apagar(sig).catch(() => process.exit(1)) })
}
