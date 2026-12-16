/**
 * Contexto de la petición en curso: quién la hace, sin tener que pasarlo
 * por todas las funciones. Lo usa el historial para saber quién cambió cada cosa.
 */
import { AsyncLocalStorage } from 'node:async_hooks'

export const contexto = new AsyncLocalStorage()
export const usuarioActual = () => contexto.getStore()?.user || null
