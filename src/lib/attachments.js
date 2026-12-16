/**
 * Adjuntos.
 * El archivo se sube al servidor y queda en datos/adjuntos/<carpeta>/. En el JSON solo se guarda
 * { path, dataUrl: "/api/adjuntos/…" }. Las pestañas usan `dataUrl` para mostrar el archivo, así que
 * los adjuntos antiguos en base64 («data:…») se siguen viendo.
 */
import { db } from './storage'

/** Tamaño máximo por archivo (va al disco) */
export const MAX_ATTACHMENT_SIZE = 200 * 1024 * 1024

/**
 * Guarda un archivo y devuelve lo que hay que poner en el JSON de la pestaña:
 * { dataUrl, path?, size, type }. `folder` = id de la página (o «inventario/<id>»).
 */
export async function storeFile(file, folder) {
  const up = await db.files.upload(folder || 'sin-pagina', file, file.name)
  return { dataUrl: up.dataUrl, path: up.path, size: up.size, type: up.type, name: up.name }
}

/** Archivo guardado + nombre, tamaño y clase (imagen, pdf u otro), para las listas de GC y HPLC */
export async function fileToData(file, folder) {
  const kind = /\.(png|jpe?g|gif|webp)$/i.test(file.name) ? 'image' : /\.pdf$/i.test(file.name) ? 'pdf' : 'other'
  return { name: file.name, size: file.size, ...(await storeFile(file, folder)), kind }
}

/** ¿Se puede abrir en una pestaña nueva? (los data: los bloquea el navegador) */
export const canOpen = (att) => !!att?.dataUrl && !String(att.dataUrl).startsWith('data:')

export function openAttachment(att) {
  if (!canOpen(att)) return
  window.open(db.files.url(att), '_blank', 'noopener')
}

export function downloadAttachment(att) {
  const a = document.createElement('a')
  a.href = db.files.url(att, { download: true }) || att?.dataUrl || ''
  a.download = att?.name || 'archivo'
  document.body.appendChild(a)
  a.click()
  a.remove()
}

