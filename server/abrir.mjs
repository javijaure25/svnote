/**
 * «Abrir con…»: abre un adjunto con un programa de ESTE ordenador.
 *
 * Seguridad:
 *   - solo si la petición viene del mismo ordenador (127.0.0.1 / ::1); desde otro PC, nada;
 *   - solo programas de la lista guardada (los que encuentra el servidor en las rutas
 *     habituales de Windows y los que el usuario añade a mano), con spawn y SIN shell;
 *   - solo archivos de dentro de datos/adjuntos; nunca se abre el original: se abre una copia
 *     en datos/abiertos/<id>/ (los .zip de RMN se descomprimen ahí). Se borra a los 7 días;
 *   - la primera vez que se usa un programa hay que confirmarlo;
 *   - se puede apagar: "abrirProgramas": false en config.json (o SVNOTE_ABRIR=0).
 * Preferencias y programas: datos/programas.json, por ORDENADOR (nombre del equipo) y por tipo.
 * SVNOTE_ABRIR_SIMULADO=1 (pruebas): hace todo menos lanzar el programa.
 */
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawn } from 'node:child_process'
import { readZip, makeZip } from './zip.mjs'
import { httpError } from './auth.mjs'

export const GRUPOS = ['nmr', 'ir', 'ms', 'pdf', 'image', 'other']
const SIETE_DIAS = 7 * 24 * 3600 * 1000

const PF = process.env.ProgramFiles || 'C:\\Program Files'
const PF86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)'
export const CONOCIDOS = [
  { clave: 'mnova', nombre: 'MestReNova', raices: [`${PF}\\Mestrelab Research S.L`, `${PF86}\\Mestrelab Research S.L`], exe: /^MestReNova\.exe$/i, grupos: ['nmr', 'ms', 'ir'] },
  { clave: 'topspin', nombre: 'TopSpin', raices: ['C:\\Bruker'], exe: /^topspin.*\.exe$/i, grupos: ['nmr'] },
  { clave: 'vnmrj', nombre: 'VnmrJ', raices: [`${PF}\\Agilent`, `${PF86}\\Agilent`, 'C:\\VnmrJ'], exe: /^vnmrj.*\.exe$/i, grupos: ['nmr'] },
  { clave: 'spectra-manager', nombre: 'Spectra Manager', raices: [`${PF}\\JASCO`, `${PF86}\\JASCO`, 'C:\\JASCO'], exe: /^(?:spmgr|spectra.?manager|jwsmgr).*\.exe$/i, grupos: ['ir'] },
  { clave: 'freestyle', nombre: 'FreeStyle', raices: [`${PF}\\Thermo`, `${PF86}\\Thermo`, `${PF}\\Thermo Scientific`], exe: /^freestyle\.exe$/i, grupos: ['ms'] },
  { clave: 'qualbrowser', nombre: 'Qual Browser', raices: ['C:\\Xcalibur', `${PF}\\Thermo`, `${PF86}\\Thermo`, `${PF}\\Xcalibur`, `${PF86}\\Xcalibur`], exe: /^qualbrowser\.exe$/i, grupos: ['ms'] },
  { clave: 'origin', nombre: 'Origin', raices: [`${PF}\\OriginLab`, `${PF86}\\OriginLab`], exe: /^origin\d*(?:_64)?\.exe$/i, grupos: ['ir', 'nmr', 'ms', 'other'] },
  { clave: 'excel', nombre: 'Excel', raices: [`${PF}\\Microsoft Office`, `${PF86}\\Microsoft Office`], exe: /^excel\.exe$/i, grupos: ['ir', 'ms', 'other'] },
]

function buscarExe(raiz, re, nivel = 0) {
  if (nivel > 4) return null
  let entradas
  try { entradas = fs.readdirSync(raiz, { withFileTypes: true }) } catch { return null }
  for (const e of entradas) if (e.isFile() && re.test(e.name)) return path.join(raiz, e.name)
  for (const e of entradas) {
    if (!e.isDirectory() || e.isSymbolicLink()) continue
    const r = buscarExe(path.join(raiz, e.name), re, nivel + 1)
    if (r) return r
  }
  return null
}

export function esPeticionLocal(req) {
  const ip = String(req.socket?.remoteAddress || '')
  return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1'
}

/** Huella de un archivo o carpeta (para saber si alguien lo cambió fuera) */
function huella(p) {
  let total = 0, ultima = 0, n = 0
  const ver = (q) => {
    let st
    try { st = fs.statSync(q) } catch { return }
    if (st.isDirectory()) { for (const x of fs.readdirSync(q)) if (x !== '.svnote-abierto.json') ver(path.join(q, x)) }
    else { total += st.size; ultima = Math.max(ultima, st.mtimeMs); n++ }
  }
  ver(p)
  return `${n}:${total}:${Math.round(ultima)}`
}

/** Archivos de una carpeta, con su ruta relativa (para volver a hacer el .zip) */
function archivosDe(dir, base = dir, acc = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === '.svnote-abierto.json') continue
    const p = path.join(dir, e.name)
    if (e.isDirectory()) archivosDe(p, base, acc)
    else acc.push({ name: path.relative(base, p).split(path.sep).join('/'), data: fs.readFileSync(p), date: fs.statSync(p).mtime })
  }
  return acc
}

export function createAbrir({ dataDir, adjuntosDir, activo = true, ordenador = os.hostname(), simulado = false, writeAtomic = null }) {
  const archivo = path.join(dataDir, 'programas.json')
  const abiertosDir = path.join(dataDir, 'abiertos')
  const guardarJson = async (obj) => {
    const txt = JSON.stringify(obj, null, 2)
    if (writeAtomic) await writeAtomic(archivo, txt)
    else await fsp.writeFile(archivo, txt)
  }
  // Si falta, vacío. Si existe y no se puede leer, error: nunca se escribe encima de él
  const leer = () => {
    let texto
    try { texto = fs.readFileSync(archivo, 'utf8') } catch (e) {
      if (e.code === 'ENOENT') return { formato: 'svnote-programas', version: 1, ordenadores: {} }
      throw new Error(`No se puede leer programas.json (${e.code || e.message}); no se ha cambiado nada.`)
    }
    try { return JSON.parse(texto) } catch (e) { throw new Error(`programas.json está estropeado (${e.message}); no se ha cambiado nada.`) }
  }
  const delEquipo = (todo) => {
    const o = (todo.ordenadores ||= {})
    const e = (o[ordenador] ||= { programas: [], preferencias: {} })
    e.programas ||= []; e.preferencias ||= {}
    return e
  }

  let detectadosCache = null
  async function detectar({ otraVez = false } = {}) {
    if (detectadosCache && !otraVez) return detectadosCache
    const encontrados = []
    if (process.platform === 'win32') {
      for (const k of CONOCIDOS) {
        for (const r of k.raices) {
          const exe = buscarExe(r, k.exe)
          if (exe) { encontrados.push({ ...k, ruta: exe }); break }
        }
      }
    }
    const todo = leer()
    const eq = delEquipo(todo)
    let cambio = false
    for (const f of encontrados) {
      if (eq.programas.some(p => p.ruta.toLowerCase() === f.ruta.toLowerCase())) continue
      eq.programas.push({ id: crypto.randomUUID(), nombre: f.nombre, ruta: f.ruta, grupos: f.grupos, detectado: true, confirmado: false })
      cambio = true
    }
    if (cambio) await guardarJson(todo)
    detectadosCache = encontrados
    return encontrados
  }

  /** Lo que ve la app: si se puede abrir aquí, programas y preferencias de este ordenador */
  async function estado(req) {
    const local = esPeticionLocal(req)
    if (!activo || !local) return { activo, local, ordenador: local ? ordenador : null, programas: [], preferencias: {} }
    await detectar()
    const eq = delEquipo(leer())
    return { activo, local, ordenador, programas: eq.programas, preferencias: eq.preferencias }
  }

  const permitido = (req) => {
    if (!activo) throw httpError(403, 'Abrir con programas está desactivado en este ordenador.')
    if (!esPeticionLocal(req)) throw httpError(403, 'Solo se pueden abrir programas desde el propio ordenador del servidor.')
  }

  async function registrar(req, ruta) {
    permitido(req)
    const r = String(ruta || '').trim().replace(/^"|"$/g, '')
    if (!path.isAbsolute(r) || !/\.exe$/i.test(r)) throw httpError(400, 'Indica la ruta completa a un programa (.exe).')
    let st
    try { st = fs.statSync(r) } catch { st = null }
    if (!st?.isFile()) throw httpError(400, 'Ese programa no existe en este ordenador.')
    const todo = leer()
    const eq = delEquipo(todo)
    let p = eq.programas.find(x => x.ruta.toLowerCase() === r.toLowerCase())
    if (!p) {
      p = { id: crypto.randomUUID(), nombre: path.basename(r, path.extname(r)), ruta: r, grupos: GRUPOS, detectado: false, confirmado: false }
      eq.programas.push(p)
      await guardarJson(todo)
    }
    return p
  }

  async function quitar(req, id) {
    permitido(req)
    const todo = leer()
    const eq = delEquipo(todo)
    eq.programas = eq.programas.filter(p => p.id !== id)
    for (const [g, v] of Object.entries(eq.preferencias)) if (v === id) delete eq.preferencias[g]
    await guardarJson(todo)
    return { ok: true }
  }

  /** Preferencia de un tipo en este ordenador: id de programa, 'predeterminado' o null (preguntar) */
  async function preferir(req, grupo, programa) {
    permitido(req)
    if (!GRUPOS.includes(grupo)) throw httpError(400, 'Tipo de archivo desconocido.')
    const todo = leer()
    const eq = delEquipo(todo)
    if (programa && programa !== 'predeterminado' && !eq.programas.some(p => p.id === programa)) throw httpError(400, 'Ese programa no está en la lista de este ordenador.')
    if (programa) eq.preferencias[grupo] = programa
    else delete eq.preferencias[grupo]
    await guardarJson(todo)
    return { preferencias: eq.preferencias }
  }

  async function limpiar() {
    let n = 0
    let ids = []
    try { ids = await fsp.readdir(abiertosDir) } catch { return 0 }
    for (const id of ids) {
      const dir = path.join(abiertosDir, id)
      try {
        const st = await fsp.stat(dir)
        if (Date.now() - st.mtimeMs > SIETE_DIAS) { await fsp.rm(dir, { recursive: true, force: true }); n++ }
      } catch { /* ya no está */ }
    }
    return n
  }

  /**
   * Abre un adjunto. rel = 'adjuntos/<carpeta>/<archivo>'. programa = id o 'predeterminado'.
   * Devuelve { id, objetivo } o, si el programa aún no se ha confirmado, { necesitaConfirmar, programa }.
   */
  async function abrir(req, { archivo: rel, programa, confirmar = false }) {
    permitido(req)
    const segs = String(rel || '').split('/').filter(Boolean)
    if (segs[0] !== 'adjuntos' || segs.length < 3 || segs.some(s => s === '..' || s.includes('\\') || s.includes(':'))) {
      throw httpError(400, 'Solo se pueden abrir adjuntos de SVNote.')
    }
    const origen = path.resolve(adjuntosDir, ...segs.slice(1))
    if (!origen.startsWith(path.resolve(adjuntosDir) + path.sep)) throw httpError(400, 'Solo se pueden abrir adjuntos de SVNote.')
    if (!fs.existsSync(origen) || !fs.statSync(origen).isFile()) throw httpError(404, 'Archivo no encontrado.')

    const todo = leer()
    const eq = delEquipo(todo)
    let prog = null
    if (programa !== 'predeterminado') {
      prog = eq.programas.find(p => p.id === programa)
      if (!prog) throw httpError(403, 'Ese programa no está en la lista de este ordenador.')
      if (!fs.existsSync(prog.ruta)) throw httpError(404, 'Ese programa ya no está en este ordenador.')
      if (!prog.confirmado) {
        if (!confirmar) return { necesitaConfirmar: true, programa: { id: prog.id, nombre: prog.nombre, ruta: prog.ruta } }
        prog.confirmado = true
        await guardarJson(todo)
      }
    }

    await limpiar()
    // Copia (o .zip descomprimido) en datos/abiertos/<id>/: el adjunto original no se toca
    const id = crypto.randomUUID()
    const dir = path.join(abiertosDir, id)
    await fsp.mkdir(dir, { recursive: true })
    const nombre = path.basename(origen)
    let objetivo, carpeta = false
    if (/\.zip$/i.test(nombre)) {
      const entradas = readZip(await fsp.readFile(origen))
      const destino = path.join(dir, nombre.replace(/\.zip$/i, ''))
      for (const e of entradas) {
        if (e.name.endsWith('/')) continue
        const p = path.resolve(destino, ...e.name.split('/'))
        if (!p.startsWith(path.resolve(destino) + path.sep)) continue
        await fsp.mkdir(path.dirname(p), { recursive: true })
        await fsp.writeFile(p, e.data)
      }
      carpeta = true
      // RMN: se pasa el «fid» de la carpeta del experimento (Bruker: junto a acqus; Varian: junto a procpar)
      const nombres = entradas.map(e => e.name)
      const exp = nombres.find(n => /(^|\/)acqus$/i.test(n)) || nombres.find(n => /(^|\/)procpar$/i.test(n))
      if (exp) {
        const base = exp.split('/').slice(0, -1)
        const fid = nombres.find(n => n.split('/').slice(0, -1).join('/') === base.join('/') && /^(fid|ser)$/i.test(n.split('/').pop()))
        objetivo = fid ? path.join(destino, ...fid.split('/')) : path.join(destino, ...base)
      } else objetivo = destino
    } else {
      objetivo = path.join(dir, nombre)
      await fsp.copyFile(origen, objetivo)
    }
    const raiz = carpeta ? path.join(dir, nombre.replace(/\.zip$/i, '')) : objetivo
    const info = { id, original: segs.join('/'), objetivo, raiz, carpeta, nombre, programa: prog?.id || 'predeterminado', fecha: new Date().toISOString(), huella: huella(raiz) }
    await fsp.writeFile(path.join(dir, '.svnote-abierto.json'), JSON.stringify(info, null, 2))

    const exe = prog ? prog.ruta : 'explorer.exe'
    if (!simulado) {
      const child = spawn(exe, [objetivo], { detached: true, stdio: 'ignore', shell: false, windowsHide: false })
      child.on('error', (e) => console.error(`[abrir] Could not open ${exe}:`, e.message))
      child.unref()
    }
    return { id, objetivo, ...(simulado ? { simulado: true, comando: [exe, objetivo] } : {}) }
  }

  const infoDe = (id) => {
    if (!/^[0-9a-f-]{36}$/i.test(String(id || ''))) throw httpError(404, 'No encontrado.')
    try { return JSON.parse(fs.readFileSync(path.join(abiertosDir, id, '.svnote-abierto.json'), 'utf8')) } catch { throw httpError(404, 'No encontrado.') }
  }

  /** ¿Se ha cambiado fuera (p. ej. guardado en Mnova)? */
  function cambiado(req, id) {
    permitido(req)
    const info = infoDe(id)
    return { cambiado: huella(info.raiz) !== info.huella, nombre: info.nombre, original: info.original }
  }

  /** Ya no preguntar por estos cambios (se toma la huella de ahora) */
  async function olvidar(req, id) {
    permitido(req)
    const info = infoDe(id)
    info.huella = huella(info.raiz)
    await fsp.writeFile(path.join(abiertosDir, id, '.svnote-abierto.json'), JSON.stringify(info, null, 2))
    return { ok: true }
  }

  /**
   * Guarda la versión cambiada como un adjunto NUEVO en la misma carpeta (el anterior se queda).
   * uniqueName: (dir, nombre) → nombre libre. Devuelve lo mismo que una subida.
   */
  async function guardarVersion(req, id, uniqueName) {
    permitido(req)
    const info = infoDe(id)
    const segs = info.original.split('/')
    const dirAdj = path.resolve(adjuntosDir, ...segs.slice(1, -1))
    const ext = path.extname(info.nombre)
    const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ').replace(':', '.')
    const nuevo = uniqueName(dirAdj, `${path.basename(info.nombre, ext)} (${stamp})${ext}`)
    const buf = info.carpeta ? makeZip(archivosDe(info.raiz)) : await fsp.readFile(info.raiz)
    await fsp.writeFile(path.join(dirAdj, nuevo), buf)
    info.huella = huella(info.raiz)
    await fsp.writeFile(path.join(abiertosDir, id, '.svnote-abierto.json'), JSON.stringify(info, null, 2))
    const relNuevo = [...segs.slice(0, -1), nuevo].join('/')
    return { name: nuevo, size: buf.length, path: relNuevo, dataUrl: `/api/${relNuevo.split('/').map(encodeURIComponent).join('/')}` }
  }

  return { estado, registrar, quitar, preferir, abrir, cambiado, olvidar, guardarVersion, limpiar, detectar, ordenador }
}
