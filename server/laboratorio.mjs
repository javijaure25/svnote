/**
 * Laboratorio compartido.
 *
 * - Un laboratorio por instalación: datos/laboratorio.json (nombre y fecha de creación).
 * - Cada página guarda `autor` (id del usuario). `user_id` se mantiene igual que `autor`
 *   porque la app y las tablas virtuales lo siguen usando.
 * - Roles: admin (gestiona usuarios y puede reasignar autores), member (crea y edita SOLO
 *   lo suyo y ve todo lo del lab) y guest (invitado: solo ve).
 * - Migración: las páginas que aún no tienen `autor` pasan a ser del admin actual.
 */
import path from 'node:path'
import fs from 'node:fs'

export const ROLES = ['admin', 'member', 'guest']
export const normRole = (r) => (ROLES.includes(r) ? r : 'member')

/** Autor de una página (las antiguas, sin `autor`, por su user_id) */
export const autorDe = (p) => p?.autor ?? p?.user_id ?? null

/** Cualquier usuario con sesión ve todo lo del laboratorio */
export const puedeVer = (user, p) => !!user && !!p

/** Solo el autor edita, y nunca un invitado ni un ex-miembro */
/** Nombre del laboratorio escrito por la persona: sin espacios de más y hasta 80 caracteres. Sin nombre: error (o null si no es obligatorio). */
export function nombreLaboratorio(valor, { obligatorio = true } = {}) {
  const n = String(valor ?? '').replace(/\s+/g, ' ').trim()
  const error = (msg) => Object.assign(new Error(msg), { status: 400 })
  if (!n) { if (obligatorio) throw error('Escribe el nombre del laboratorio.'); return null }
  if (n.length > 80) throw error('El nombre del laboratorio es demasiado largo (máximo 80 caracteres).')
  return n
}

export const puedeEditar = (user, p) => !!user && !!p && user.role !== 'guest' && !user.baja && autorDe(p) === user.id

/** Crear páginas, inventario, catálogo…: todos menos los invitados */
export const puedeCrear = (user) => !!user && user.role !== 'guest' && !user.baja

export function createLaboratorio(almacen) {
  const { state, dir, writeJson } = almacen
  const file = path.join(dir, 'laboratorio.json')

  let lab = null
  try { lab = JSON.parse(fs.readFileSync(file, 'utf8')) } catch (e) {
    if (e.code !== 'ENOENT') console.error(`[lab] Could not read laboratorio.json: ${e.message}`)
  }
  const nuevo = !lab
  if (!lab) {
    lab = {
      formato: 'svnote-laboratorio', version: 1,
      id: state.usuarios.laboratorio?.id || 'local',
      nombre: state.usuarios.laboratorio?.name || 'Mi laboratorio',
      creado: new Date().toISOString(),
    }
  }
  state.laboratorio = lab

  const guardar = () => writeJson(file, state.laboratorio)
  almacen.save.laboratorio = guardar
  if (nuevo) guardar().catch(e => console.error(`[lab] Could not write laboratorio.json: ${e.message}`))

  /** Admin «actual»: el primero que se creó (y no está de baja) */
  const adminActual = () => state.usuarios.usuarios
    .filter(u => u.role === 'admin' && !u.baja)
    .sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')))[0] || null

  /** Pone `autor` a las páginas que no lo tienen. Devuelve cuántas ha cambiado. */
  function migrarAutores() {
    const admin = adminActual()
    if (!admin) return 0
    let n = 0
    for (const p of state.pages.values()) {
      if (p.autor) continue
      p.autor = admin.id
      p.user_id = admin.id
      almacen.save.page(p, { keepDate: true })
      n++
    }
    if (n) {
      state.laboratorio.migracion_autores = { fecha: new Date().toISOString(), paginas: n, admin: admin.id }
      guardar().catch(() => {})
      console.log(`[lab] Migration: ${n} page(s) now have ${admin.email} as author.`)
    }
    return n
  }

  return { get: () => state.laboratorio, guardar, adminActual, migrarAutores }
}
