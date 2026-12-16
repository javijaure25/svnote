/**
 * «Abrir con…» en la app. Habla con /api/abrir del servidor, que es quien
 * abre (solo si la app se usa en el mismo ordenador que el servidor).
 */
import { db } from './storage'

let cache = null
let pending = null
const listeners = new Set()
const emit = () => listeners.forEach(l => l(cache))

/** Estado: { activo, local, ordenador, programas, preferencias } (se pide una vez por sesión) */
export function getOpenState({ refresh = false } = {}) {
  if (cache && !refresh) return Promise.resolve(cache)
  if (pending && !refresh) return pending
  pending = db.rest.get('/abrir').then(({ data, error }) => {
    cache = error ? { activo: false, local: false, programas: [], preferencias: {} } : data
    pending = null
    emit()
    return cache
  })
  return pending
}
export const peekOpenState = () => cache
export function subscribeOpenState(l) { listeners.add(l); return () => listeners.delete(l) }
const setState = (patch) => { cache = { ...(cache || {}), ...patch }; emit() }

export const canOpenHere = (st) => !!(st?.activo && st?.local)

export const programsFor = (st, group) => (st?.programas || []).filter(p => !p.grupos || p.grupos.includes(group))

/**
 * Abre un adjunto. program: id o 'predeterminado'. Devuelve { id } o { needsConfirm, program }.
 */
export async function openFileWith(file, program, { confirm = false } = {}) {
  const { data, error } = await db.rest.post('/abrir', { archivo: file.path, programa: program, confirmar: confirm })
  if (error) throw new Error(error.message || String(error))
  if (data?.necesitaConfirmar) return { needsConfirm: true, program: data.programa }
  if (confirm) getOpenState({ refresh: true })
  return { id: data.id }
}

export async function addProgram(ruta) {
  const { data, error } = await db.rest.post('/abrir/programas', { ruta })
  if (error) throw new Error(error.message || String(error))
  await getOpenState({ refresh: true })
  return data
}

export async function removeProgram(id) {
  const { error } = await db.rest.del(`/abrir/programas/${encodeURIComponent(id)}`)
  if (error) throw new Error(error.message || String(error))
  await getOpenState({ refresh: true })
}

export async function searchPrograms() {
  const { data, error } = await db.rest.post('/abrir/buscar', {})
  if (error) throw new Error(error.message || String(error))
  cache = data
  emit()
  return data
}

/** Preferencia de un grupo en ESTE ordenador: id de programa, 'predeterminado' o null (preguntar) */
export async function setPreference(group, program) {
  const { data, error } = await db.rest.put('/abrir/preferencias', { grupo: group, programa: program || null })
  if (error) throw new Error(error.message || String(error))
  setState({ preferencias: data.preferencias })
}

/** ¿Ha cambiado fuera la copia abierta? */
export async function openedChanged(id) {
  const { data, error } = await db.rest.get(`/abrir/abiertos/${encodeURIComponent(id)}`)
  return error ? { cambiado: false } : data
}
export async function saveOpenedVersion(id) {
  const { data, error } = await db.rest.post(`/abrir/abiertos/${encodeURIComponent(id)}/guardar`, {})
  if (error) throw new Error(error.message || String(error))
  return data
}
export async function forgetOpenedChanges(id) {
  await db.rest.post(`/abrir/abiertos/${encodeURIComponent(id)}/olvidar`, {})
}
