/**
 * Archivos de los equipos. SVNote NO lee ni procesa su contenido: el original
 * se guarda tal cual. Solo se mira el NOMBRE (y, en un .zip, los nombres de dentro) para
 * poner el icono y proponer el programa con el que abrirlo.
 *
 * Tipos: RMN Bruker (acqus + fid), RMN Varian (.fid con procpar), JCAMP, IR JASCO (.jws/.txt),
 * Thermo .raw, mzML, Mnova, PDF, imagen u otro.
 * Grupo: el tipo de archivo para «Abrir con…» y sus preferencias (nmr, ir, ms, pdf, image, other).
 * Módulo puro (sin React): lo usan las pestañas, la lista de archivos y las pruebas.
 */

export const FILE_TYPES = {
  'nmr-bruker': { name: 'Bruker NMR', group: 'nmr' },
  'nmr-varian': { name: 'Varian/Agilent NMR', group: 'nmr' },
  jcamp: { name: 'JCAMP-DX', group: null },          // su grupo lo da la pestaña (RMN, IR, EM)
  'ir-jasco': { name: 'JASCO IR', group: 'ir' },
  'thermo-raw': { name: 'Thermo RAW', group: 'ms' },
  mzml: { name: 'mzML', group: 'ms' },
  mnova: { name: 'Mnova', group: 'nmr' },
  pdf: { name: 'PDF', group: 'pdf' },
  image: { name: 'Image', group: 'image' },
  zip: { name: 'ZIP', group: 'other' },
  other: { name: 'Other', group: 'other' },
}

/** Ejemplo de ruta a un programa (igual en los dos idiomas) */
export const EXE_HINT = 'C:\\Program Files\\…\\program.exe'

/** Ejemplos de líneas pegadas (son datos de ejemplo: iguales en los dos idiomas) */
export const PASTE_HINTS = {
  ir: 'IR (ATR): ν = 3320, 1715, 1605, 1248 cm⁻¹',
  ms: 'HRMS (ESI) m/z: [M+H]+ calcd for C11H16NO2 194.1176; found 194.1179',
}

/** Nombre de cada grupo (clave en inglés para i18n) */
export const GROUP_LABELS = { nmr: 'NMR', ir: 'IR', ms: 'MS/HRMS', pdf: 'PDF', image: 'Images', other: 'Other files' }

/** Grupo de la pestaña: los JCAMP y los .txt dependen de dónde se suban */
const TAB_GROUP = { rmn: 'nmr', ir: 'ir', ms: 'ms' }

const ext = (name) => (String(name || '').match(/\.([^./\\]+)$/)?.[1] || '').toLowerCase()
const base = (p) => String(p || '').split(/[\\/]/).filter(Boolean).pop() || ''

/**
 * Tipo de un archivo. entries: nombres de dentro (si es .zip o carpeta). tab: tipo de pestaña.
 * Devuelve la clave de FILE_TYPES.
 */
export function detectFileType(name, { entries = null, tab = null } = {}) {
  const e = ext(name)
  const list = (entries || []).map(x => String(x).replace(/\\/g, '/'))
  if (list.length) {
    const names = list.map(base).map(s => s.toLowerCase())
    if (names.includes('acqus') && (names.includes('fid') || names.includes('ser') || list.some(x => /(^|\/)pdata\//i.test(x)))) return 'nmr-bruker'
    if (names.includes('procpar') && (names.includes('fid') || list.some(x => /\.fid(\/|$)/i.test(x)))) return 'nmr-varian'
    // Un .zip con un solo archivo «de verdad»: el tipo de ese archivo
    const real = list.filter(x => !x.endsWith('/') && !/(^|\/)(__MACOSX|\.DS_Store|Thumbs\.db)/i.test(x))
    if (real.length === 1) {
      const t = detectFileType(base(real[0]), { tab })
      if (t !== 'other') return t
    }
    if (e === 'zip' || !e) return 'zip'
  }
  if (['jdx', 'dx', 'jcamp'].includes(e)) return 'jcamp'
  if (e === 'jws') return 'ir-jasco'
  if ((e === 'txt' || e === 'csv') && tab === 'ir') return 'ir-jasco'
  if (e === 'raw') return 'thermo-raw'
  if (e === 'mzml' || e === 'mzxml') return 'mzml'
  if (e === 'mnova' || e === 'mnpub') return 'mnova'
  if (e === 'pdf') return 'pdf'
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'tif', 'tiff', 'bmp'].includes(e)) return 'image'
  if (e === 'zip') return 'zip'
  if (e === 'fid' && tab === 'rmn') return 'nmr-varian'
  return 'other'
}

/** Grupo para «Abrir con…»: el del tipo o, si depende, el de la pestaña */
export function groupOf(type, tab = null) {
  const g = FILE_TYPES[type]?.group
  if (g) return g
  return TAB_GROUP[tab] || 'other'
}

/** Tipo de un adjunto ya guardado (los antiguos no lo llevan: se deduce del nombre) */
export const typeOfFile = (file, tab = null) => (FILE_TYPES[file?.ftype] ? file.ftype : detectFileType(file?.name, { tab }))

/** Nombres de dentro de un .zip (su índice central). buf: ArrayBuffer o Uint8Array. [] si no es un zip */
export function zipEntryNames(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength)
  let eocd = -1
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break }
  if (eocd < 0) return []
  const count = dv.getUint16(eocd + 10, true)
  let p = dv.getUint32(eocd + 16, true)
  // Si solo tenemos el final del archivo, el índice central empieza antes del trozo
  const cdSize = dv.getUint32(eocd + 12, true)
  if (p + cdSize > eocd || p < 0) p = eocd - cdSize
  const out = []
  const dec = new TextDecoder()
  for (let i = 0; i < count && p >= 0 && p + 46 <= u8.length; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break
    const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true)
    out.push(dec.decode(u8.subarray(p + 46, p + 46 + nlen)))
    p += 46 + nlen + xlen + clen
  }
  return out
}

/** Nombres de dentro de un File .zip, leyendo solo su final (sirve también con zips grandes) */
export async function zipEntryNamesOfFile(file) {
  const tail = Math.min(file.size, 4 * 1024 * 1024)
  return zipEntryNames(await file.slice(file.size - tail).arrayBuffer())
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0 }
  return t
})()
function crc32(u8) {
  let c = 0xFFFFFFFF
  for (let i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 0xFF] ^ (c >>> 8)
  return (c ^ 0xFFFFFFFF) >>> 0
}

/**
 * .zip «guardado» (sin comprimir: los datos quedan tal cual). files: [{ name, data: Uint8Array, date? }]
 * Devuelve un Uint8Array.
 */
export function makeStoredZip(files) {
  const enc = new TextEncoder()
  const locals = [], centrals = []
  let offset = 0
  for (const f of files) {
    const name = enc.encode(f.name)
    const data = f.data
    const crc = crc32(data)
    const d = f.date || new Date()
    const time = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2)
    const date = ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()
    const lh = new DataView(new ArrayBuffer(30))
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true)
    lh.setUint16(10, time, true); lh.setUint16(12, date, true); lh.setUint32(14, crc, true)
    lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true)
    const ch = new DataView(new ArrayBuffer(46))
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true)
    ch.setUint16(12, time, true); ch.setUint16(14, date, true); ch.setUint32(16, crc, true)
    ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, name.length, true)
    ch.setUint32(42, offset, true)
    locals.push(new Uint8Array(lh.buffer), name, data)
    centrals.push(new Uint8Array(ch.buffer), name)
    offset += 30 + name.length + data.length
  }
  const cdLen = centrals.reduce((n, x) => n + x.length, 0)
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true)
  end.setUint32(12, cdLen, true); end.setUint32(16, offset, true)
  const parts = [...locals, ...centrals, new Uint8Array(end.buffer)]
  const out = new Uint8Array(parts.reduce((n, x) => n + x.length, 0))
  let p = 0
  for (const x of parts) { out.set(x, p); p += x.length }
  return out
}

/**
 * Lo que se suelta en una pestaña (archivos, .zip o carpetas) → lista de File.
 * Una carpeta se convierte en «carpeta.zip» con todo lo de dentro tal cual.
 * items: DataTransferItemList (puede no estar: entonces se usan los files).
 */
export async function filesFromDrop(dataTransfer) {
  const items = [...(dataTransfer?.items || [])]
  const entries = items.map(it => (it.kind === 'file' && it.webkitGetAsEntry ? it.webkitGetAsEntry() : null))
  if (!entries.some(e => e?.isDirectory)) return [...(dataTransfer?.files || [])]
  const out = []
  for (let i = 0; i < items.length; i++) {
    const e = entries[i]
    if (e?.isDirectory) out.push(await folderToZip(e))
    else if (e?.isFile) out.push(await new Promise((res, rej) => e.file(res, rej)))
  }
  return out
}

async function readDir(dirEntry, prefix, acc) {
  const reader = dirEntry.createReader()
  for (;;) {
    const batch = await new Promise((res, rej) => reader.readEntries(res, rej))
    if (!batch.length) break
    for (const en of batch) {
      if (en.isDirectory) await readDir(en, `${prefix}${en.name}/`, acc)
      else {
        const f = await new Promise((res, rej) => en.file(res, rej))
        acc.push({ name: `${prefix}${en.name}`, data: new Uint8Array(await f.arrayBuffer()), date: new Date(f.lastModified || Date.now()) })
      }
    }
  }
  return acc
}

async function folderToZip(dirEntry) {
  const files = await readDir(dirEntry, `${dirEntry.name}/`, [])
  const zip = makeStoredZip(files)
  return new File([zip], `${dirEntry.name}.zip`, { type: 'application/zip' })
}
