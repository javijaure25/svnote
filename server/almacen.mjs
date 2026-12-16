/**
 * Almacén de SVNote en la carpeta datos/.
 *
 * - Lo carga todo en memoria al arrancar y escribe cada archivo de forma ATÓMICA
 *   (archivo.tmp → rename), con una cola por archivo: nunca hay dos escrituras
 *   del mismo archivo a la vez y la última siempre gana.
 * - Formato: ver docs/data-format.md.
 * Solo usa fs, path y crypto.
 */
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'

export const PAGE_SUFFIX = '.svnote.json'

export function createAlmacen(dataDir) {
  const dir = path.resolve(dataDir)
  const paginasDir = path.join(dir, 'paginas')
  const adjuntosDir = path.join(dir, 'adjuntos')
  fs.mkdirSync(paginasDir, { recursive: true })
  fs.mkdirSync(adjuntosDir, { recursive: true })

  const queues = new Map()        // ruta → Promise de la última escritura
  // Archivos que existen pero no se pudieron leer: NUNCA se escriben ni se borran
  // (hay que recuperarlos desde copias\). Ver proteger().
  const protegidos = new Set()
  const proteger = (file) => protegidos.add(path.resolve(file))
  const protegido = (file) => protegidos.has(path.resolve(file))
  const pendingContent = new Map() // ruta → contenido más reciente aún sin escribir

  async function writeAtomic(file, content) {
    const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`
    await fsp.mkdir(path.dirname(file), { recursive: true })
    await fsp.writeFile(tmp, content, 'utf8')
    // En Windows el antivirus puede bloquear el archivo un instante: se reintenta
    for (let i = 0; ; i++) {
      try { await fsp.rename(tmp, file); return } catch (e) {
        if (i >= 5 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) {
          await fsp.rm(tmp, { force: true })
          throw e
        }
        await new Promise(r => setTimeout(r, 50 * (i + 1)))
      }
    }
  }

  /** Encola la escritura de `file`. Si ya hay una esperando, solo se escribe la última versión. */
  function queueWrite(file, content) {
    // Última red: quien escribe ya lo comprueba antes; aquí solo se evita pisar el archivo
    if (protegido(file)) {
      console.error(`[datos] Not writing ${path.relative(dir, file)}: it could not be read and is kept as it is, so it can be recovered.`)
      return Promise.resolve()
    }
    const alreadyQueued = pendingContent.has(file)
    pendingContent.set(file, content)
    if (alreadyQueued) return queues.get(file)
    const prev = queues.get(file) || Promise.resolve()
    const next = prev.catch(() => {}).then(async () => {
      const latest = pendingContent.get(file)
      pendingContent.delete(file)
      await writeAtomic(file, latest)
    })
    queues.set(file, next)
    next.finally(() => { if (queues.get(file) === next) queues.delete(file) }).catch(() => {})
    return next
  }

  const writeJson = (file, obj) => queueWrite(file, JSON.stringify(obj, null, 2) + '\n')
  const onSavePage = { fn: null }

  function readJson(file, fallback) {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch (e) {
      if (e.code !== 'ENOENT') console.error(`[datos] Could not read ${path.relative(dir, file)}: ${e.message}`)
      return fallback
    }
  }

  async function flush() {
    while (queues.size) await Promise.allSettled([...queues.values()])
  }

  const files = {
    compounds: path.join(dir, 'compounds.json'),
    inventario: path.join(dir, 'inventario.json'),
    ubicaciones: path.join(dir, 'ubicaciones.json'),
    catalogo: path.join(dir, 'catalogo.json'),
    usuarios: path.join(dir, 'usuarios.json'),
    sesiones: path.join(dir, '_sesiones.json'),
  }

  const state = {
    pages: new Map(), // id → página completa (con canvas y tabs)
    compounds: readJson(files.compounds, { formato: 'svnote-compuestos', version: 1, compuestos: {} }),
    inventario: readJson(files.inventario, { formato: 'svnote-inventario', version: 1, contenedores: [] }),
    ubicaciones: readJson(files.ubicaciones, { formato: 'svnote-ubicaciones', version: 1, ubicaciones: [] }),
    catalogo: readJson(files.catalogo, { formato: 'svnote-catalogo', version: 1, reactivos: [] }),
    usuarios: readJson(files.usuarios, { formato: 'svnote-usuarios', version: 1, laboratorio: { id: 'local', name: 'Mi laboratorio' }, usuarios: [] }),
    sesiones: readJson(files.sesiones, { sesiones: {} }),
    // Páginas que no se pudieron leer: id → { id, title, user_id, parent_id…, archivo, ruta, motivo }
    danadas: new Map(),
  }
  state.compounds.compuestos ||= {}
  state.inventario.contenedores ||= []
  state.ubicaciones.ubicaciones ||= []
  state.catalogo.reactivos ||= []
  state.usuarios.usuarios ||= []
  state.usuarios.laboratorio ||= { id: 'local', name: 'Mi laboratorio' }
  state.sesiones.sesiones ||= {}

  // Una página que no se puede leer NO para el arranque: se aparta (state.danadas), se protege
  // (nunca se escribe ni se borra) y el árbol la enseña marcada para recuperarla desde copias\.
  for (const name of fs.readdirSync(paginasDir)) {
    if (!name.endsWith(PAGE_SUFFIX)) continue
    const ruta = path.join(paginasDir, name)
    let texto = '', page = null, motivo = null
    try { texto = fs.readFileSync(ruta, 'utf8') } catch (e) {
      if (e.code === 'ENOENT') continue
      motivo = e.code || e.message
    }
    if (!motivo) {
      try {
        page = JSON.parse(texto)
        if (!page || typeof page !== 'object' || Array.isArray(page) || !page.id) { page = null; motivo = 'no es una página de SVNote' }
      } catch (e) { motivo = e.message }
    }
    if (page) {
      page.tabs ||= []
      state.pages.set(page.id, page)
      continue
    }
    const d = cabeceraDePagina(texto, name)
    state.danadas.set(d.id, { ...d, archivo: `paginas/${name}`, ruta, motivo })
    proteger(ruta)
    console.error(`[datos] Damaged page: paginas/${name} (${motivo}). It has not been touched and will not be written over; it can be recovered from the backups folder.`)
  }
  const errorDanada = () => Object.assign(new Error('Esa página está dañada: no se puede cambiar. Se puede recuperar desde la carpeta de copias.'), { status: 409 })
  // Índice pestaña → página (para actualizar una pestaña sin buscar en todas)
  const tabIndex = new Map()
  for (const p of state.pages.values()) for (const t of p.tabs) tabIndex.set(t.id, p.id)

  const pageFile = (id) => path.join(paginasDir, `${safeSegment(id)}${PAGE_SUFFIX}`)

  const save = {
    page: (page, { keepDate = false } = {}) => {
      if (state.danadas.has(page.id) || protegido(pageFile(page.id))) throw errorDanada()
      if (!keepDate) page.updated_at = new Date().toISOString()
      // Historial de cambios (lo engancha server/index.mjs)
      if (onSavePage.fn) onSavePage.fn(page)
      return writeJson(pageFile(page.id), page)
    },
    compounds: () => writeJson(files.compounds, state.compounds),
    inventario: () => writeJson(files.inventario, state.inventario),
    ubicaciones: () => writeJson(files.ubicaciones, state.ubicaciones),
    catalogo: () => writeJson(files.catalogo, state.catalogo),
    usuarios: () => writeJson(files.usuarios, state.usuarios),
    sesiones: () => writeJson(files.sesiones, state.sesiones),
  }

  async function removePageFile(id) {
    const file = pageFile(id)
    if (state.danadas.has(id) || protegido(file)) throw errorDanada()
    await (queues.get(file) || Promise.resolve()).catch(() => {})
    pendingContent.delete(file)
    await fsp.rm(file, { force: true })
    // Sus adjuntos también (borrar para siempre = de verdad)
    await fsp.rm(path.join(adjuntosDir, safeSegment(id)), { recursive: true, force: true })
  }

  return { dir, paginasDir, adjuntosDir, state, tabIndex, save, removePageFile, writeAtomic, writeJson, readJson, queueWrite, flush, files, onSavePage, proteger, protegido }
}

/**
 * Lo que se pueda sacar de una página que no se lee (para ponerla en su sitio del árbol).
 * La cabecera (id, dueño, título, carpeta) va al principio del archivo, así que suele salvarse
 * aunque el final esté cortado. Solo se fía de ella si el id coincide con el nombre del archivo.
 */
export function cabeceraDePagina(texto, nombreArchivo) {
  const idArchivo = nombreArchivo.slice(0, -PAGE_SUFFIX.length)
  const campo = (k) => {
    const m = String(texto || '').match(new RegExp(`"${k}"\\s*:\\s*("(?:[^"\\\\]|\\\\.)*"|-?\\d+(?:\\.\\d+)?|true|false|null)`))
    if (!m) return undefined
    try { return JSON.parse(m[1]) } catch { return undefined }
  }
  const id = campo('id')
  const fiable = typeof id === 'string' && safeSegment(id) === idArchivo
  const d = { id: fiable ? id : idArchivo, title: null, user_id: null, autor: null, parent_id: null, position: null, is_folder: null, deleted_at: null }
  if (!fiable) return d
  for (const k of ['title', 'user_id', 'autor', 'parent_id', 'position', 'is_folder', 'deleted_at']) {
    const v = campo(k)
    if (v !== undefined) d[k] = v
  }
  return d
}

export function safeSegment(s) {
  const clean = String(s ?? '').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/^\.+/, '_').trim()
  return clean.slice(0, 150) || '_'
}

/** Nombre de archivo que no pisa a otro en `dir`: «foto.png», «foto (2).png»… */
export function uniqueName(dir, name) {
  const safe = safeSegment(name)
  const ext = path.extname(safe)
  const base = safe.slice(0, safe.length - ext.length)
  let final = safe, n = 1
  while (fs.existsSync(path.join(dir, final))) final = `${base} (${++n})${ext}`
  return final
}
