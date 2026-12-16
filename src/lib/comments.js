// Comentarios de las páginas: un almacén pequeño compartido por la
// sección de comentarios y el contador junto al título (así los dos dicen lo mismo).
import { useEffect, useSyncExternalStore } from 'react'
import { db } from './storage'

const byPage = new Map() // pageId → { list, loading, error }
const listeners = new Set()
const emit = () => listeners.forEach(l => l())
const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l) }
const EMPTY = { list: [], loading: false, error: '' }
const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** ¿Esta página admite comentarios? (modo local y páginas de verdad, no la demo) */
export const commentsEnabled = (pageId) => uuidRe.test(pageId || '')

/** id del elemento de la sección (el contador del título lleva ahí) */
export const commentsAnchor = (pageId) => `comments-${pageId}`

const base = (pageId) => `/paginas/${encodeURIComponent(pageId)}/comentarios`
const set = (pageId, patch) => { byPage.set(pageId, { ...(byPage.get(pageId) || EMPTY), ...patch }); emit() }

export async function loadComments(pageId) {
  if (!commentsEnabled(pageId)) return
  set(pageId, { loading: true })
  const { data, error } = await db.rest.get(base(pageId))
  // Una página recién creada puede no estar aún en el servidor (404):
  // no tiene comentarios, no es un error. Se vuelve a pedir la próxima vez que se mire.
  if (error?.status === 404) { byPage.delete(pageId); emit(); return }
  set(pageId, error ? { loading: false, error: error.message } : { loading: false, error: '', list: data || [] })
}
export async function addComment(pageId, texto) {
  let { data, error } = await db.rest.post(base(pageId), { texto })
  // Página recién creada que aún se está guardando: se espera un momento y se reintenta
  for (let i = 0; error?.status === 404 && i < 3; i++) {
    await new Promise(r => setTimeout(r, 1000))
    ;({ data, error } = await db.rest.post(base(pageId), { texto }))
  }
  if (!error) set(pageId, { list: [...(byPage.get(pageId)?.list || []), data] })
  return { data, error }
}
export async function editComment(pageId, id, texto) {
  const { data, error } = await db.rest.patch(`${base(pageId)}/${encodeURIComponent(id)}`, { texto })
  if (!error) set(pageId, { list: (byPage.get(pageId)?.list || []).map(c => (c.id === id ? data : c)) })
  return { data, error }
}
export async function deleteComment(pageId, id) {
  const { error } = await db.rest.del(`${base(pageId)}/${encodeURIComponent(id)}`)
  if (!error) set(pageId, { list: (byPage.get(pageId)?.list || []).filter(c => c.id !== id) })
  return { error }
}

/** Los comentarios de una página (los pide la primera vez que alguien los mira) */
export function useComments(pageId) {
  const state = useSyncExternalStore(subscribe, () => byPage.get(pageId) || EMPTY)
  useEffect(() => {
    if (commentsEnabled(pageId) && !byPage.has(pageId)) loadComments(pageId)
  }, [pageId])
  return state
}
