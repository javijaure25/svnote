/**
 * Comentarios en las páginas.
 *
 * Van aparte, en datos/comentarios/<id de página>.json, y NO dentro de la página: así un
 * invitado o un compañero pueden comentar sin tocar una página que no es suya, y los
 * comentarios no llenan el historial de cambios.
 *
 * Quién puede:
 *   - comentar: cualquiera que pueda ver la página (también los invitados);
 *   - editar un comentario: solo quien lo escribió;
 *   - borrarlo: quien lo escribió, y el admin cualquiera.
 * Borrar no lo quita del archivo: lo marca (`borrado`) y deja de enseñarse.
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { httpError } from './auth.mjs'

export const MAX_TEXTO = 5000

export function createComentarios(almacen, auth) {
  const carpeta = path.join(almacen.dir, 'comentarios')
  const cache = new Map()
  const file = (pageId) => path.join(carpeta, `${pageId}.json`)
  // Páginas cuyo archivo de comentarios existe y no se puede leer: se ignora y no se escribe encima
  const danados = new Set()

  function todos(pageId) {
    if (!cache.has(pageId)) {
      let lista = []
      try {
        const d = JSON.parse(fs.readFileSync(file(pageId), 'utf8'))
        if (!d || typeof d !== 'object' || (d.comentarios !== undefined && !Array.isArray(d.comentarios))) throw new Error('no es un archivo de comentarios')
        lista = d.comentarios || []
      } catch (e) {
        if (e.code !== 'ENOENT') {
          danados.add(pageId)
          almacen.proteger(file(pageId))
          console.error(`[comentarios] Cannot read comentarios/${pageId}.json (${e.code || e.message}): it is ignored and not written over. It can be recovered from the backups folder.`)
        }
      }
      cache.set(pageId, lista)
    }
    return cache.get(pageId)
  }
  /** Antes de cambiar nada: si su archivo está dañado, no se puede (se perderían los de antes) */
  function sePuedeCambiar(pageId) {
    todos(pageId)
    if (danados.has(pageId)) throw httpError(409, 'Los comentarios de esta página están dañados: no se pueden añadir ni cambiar. Se pueden recuperar desde la carpeta de copias.')
  }
  function guardar(pageId) {
    fs.mkdirSync(carpeta, { recursive: true })
    return almacen.writeJson(file(pageId), { formato: 'svnote-comentarios', version: 1, pagina: pageId, comentarios: todos(pageId) })
  }
  const nombreDe = (id) => {
    const u = auth.users().find(x => x.id === id)
    return u ? (u.perfil?.full_name || u.email?.split('@')[0] || '') : ''
  }
  const limpio = (texto) => {
    const t = String(texto ?? '').replace(/\r\n/g, '\n').trim()
    if (!t) throw httpError(400, 'El comentario está vacío.')
    if (t.length > MAX_TEXTO) throw httpError(400, `El comentario es demasiado largo (máximo ${MAX_TEXTO} caracteres).`)
    return t
  }
  const salida = (c) => ({ id: c.id, autor: c.autor, nombre: nombreDe(c.autor) || c.nombre || '', fecha: c.fecha, editado: c.editado || null, texto: c.texto })
  const buscar = (pageId, id) => {
    const c = todos(pageId).find(x => x.id === id && !x.borrado)
    if (!c) throw httpError(404, 'Ese comentario no existe.')
    return c
  }

  return {
    lista: (pageId) => todos(pageId).filter(c => !c.borrado).map(salida),
    contar: (pageId) => todos(pageId).filter(c => !c.borrado).length,
    async crear(pageId, user, texto) {
      sePuedeCambiar(pageId)
      const c = { id: crypto.randomUUID(), autor: user.id, nombre: nombreDe(user.id), fecha: new Date().toISOString(), texto: limpio(texto) }
      todos(pageId).push(c)
      await guardar(pageId)
      return salida(c)
    },
    async editar(pageId, id, user, texto) {
      sePuedeCambiar(pageId)
      const c = buscar(pageId, id)
      if (c.autor !== user.id) throw httpError(403, 'Solo puedes editar tus comentarios.')
      c.texto = limpio(texto)
      c.editado = new Date().toISOString()
      await guardar(pageId)
      return salida(c)
    },
    async borrar(pageId, id, user) {
      sePuedeCambiar(pageId)
      const c = buscar(pageId, id)
      if (c.autor !== user.id && user.role !== 'admin') throw httpError(403, 'Solo puedes borrar tus comentarios.')
      c.borrado = { fecha: new Date().toISOString(), por: user.id }
      await guardar(pageId)
    },
  }
}
