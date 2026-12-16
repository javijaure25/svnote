/**
 * Invitaciones: datos/invitaciones.json.
 *
 * - El admin invita (email + rol). Se crea un token de UN SOLO USO que caduca en 7 días.
 *   En disco solo se guarda su sha256 (como las sesiones): quien lea el archivo no puede usarlo.
 * - «Reenviar» crea un token nuevo (el enlace anterior deja de valer) y otros 7 días.
 * - «Anular» la marca como anulada (no se borra nada).
 * - El invitado abre /invitacion/<token>, pone su nombre y su contraseña (mín. 10) y entra.
 */
import crypto from 'node:crypto'
import os from 'node:os'
import path from 'node:path'
import { httpError } from './auth.mjs'
import { normRole } from './laboratorio.mjs'
import { idiomaDe } from './textos.mjs'

// Idioma de la invitación (la página del invitado, el correo y su perfil al entrar)
const normIdioma = (l, def = 'es') => (l === 'en' || l === 'es' ? l : def)

export const DIAS_INVITACION = 7
export const MIN_PASSWORD_INVITACION = 10
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex')

export function createInvitaciones(almacen, auth) {
  const { state, dir, writeJson, readJson } = almacen
  const file = path.join(dir, 'invitaciones.json')
  state.invitaciones = readJson(file, { formato: 'svnote-invitaciones', version: 1, invitaciones: [] })
  state.invitaciones.invitaciones ||= []
  const lista = () => state.invitaciones.invitaciones
  const guardar = () => writeJson(file, state.invitaciones)

  const estado = (inv) => (inv.usada ? 'usada' : inv.anulada ? 'anulada' : Date.parse(inv.caduca) < Date.now() ? 'caducada' : 'pendiente')
  const publica = (inv) => ({
    id: inv.id, email: inv.email, role: inv.role, creada: inv.creada, caduca: inv.caduca,
    reenvios: inv.reenvios || 0, idioma: normIdioma(inv.idioma), estado: estado(inv), usada: inv.usada || null, anulada: inv.anulada || null,
  })

  function nuevoToken(inv) {
    const token = crypto.randomBytes(24).toString('base64url')
    inv.token_sha256 = sha(token)
    inv.caduca = new Date(Date.now() + DIAS_INVITACION * 864e5).toISOString()
    return token
  }

  async function crear({ email, role, idioma }, admin) {
    const e = String(email || '').trim().toLowerCase()
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) throw httpError(400, 'Email no válido.')
    if (auth.findByEmail(e)) throw httpError(409, 'Ya hay un usuario con ese email.')
    if (lista().some(i => i.email === e && estado(i) === 'pendiente')) throw httpError(409, 'Ya hay una invitación pendiente para ese email: usa «Reenviar».')
    const inv = { id: crypto.randomUUID(), email: e, role: normRole(role), creada: new Date().toISOString(), por: admin.id, reenvios: 0, idioma: normIdioma(idioma, idiomaDe(admin)), usada: null, anulada: null }
    const token = nuevoToken(inv)
    lista().push(inv)
    await guardar()
    return { ...publica(inv), token }
  }

  async function reenviar(id, { idioma } = {}) {
    const inv = lista().find(i => i.id === id)
    if (!inv) throw httpError(404, 'Invitación no encontrada.')
    if (inv.usada) throw httpError(400, 'Esa invitación ya se usó.')
    if (inv.anulada) throw httpError(400, 'Esa invitación está anulada.')
    const token = nuevoToken(inv)
    inv.reenvios = (inv.reenvios || 0) + 1
    if (idioma) inv.idioma = normIdioma(idioma, inv.idioma)
    await guardar()
    return { ...publica(inv), token }
  }

  async function anular(id) {
    const inv = lista().find(i => i.id === id)
    if (!inv) throw httpError(404, 'Invitación no encontrada.')
    if (inv.usada) throw httpError(400, 'Esa invitación ya se usó.')
    inv.anulada ||= new Date().toISOString()
    await guardar()
    return publica(inv)
  }

  /** La invitación de un token, o un error que se puede enseñar al invitado */
  function porToken(token) {
    const inv = token ? lista().find(i => i.token_sha256 === sha(token)) : null
    if (!inv) throw httpError(404, 'Este enlace de invitación no es válido. Pide otro al administrador.')
    const st = estado(inv)
    if (st === 'usada') throw httpError(410, 'Esta invitación ya se usó. Entra con tu email y tu contraseña.')
    if (st === 'anulada') throw httpError(410, 'Esta invitación se anuló. Pide otra al administrador.')
    if (st === 'caducada') throw httpError(410, 'Esta invitación ha caducado. Pide al administrador que te la reenvíe.')
    return inv
  }

  async function aceptar(token, { nombre, password, password2, idioma }) {
    const inv = porToken(token)
    const full = String(nombre || '').trim()
    if (!full) throw httpError(400, 'Escribe tu nombre.')
    if (String(password || '').length < MIN_PASSWORD_INVITACION) throw httpError(400, `La contraseña debe tener al menos ${MIN_PASSWORD_INVITACION} caracteres.`)
    if (password2 !== undefined && password !== password2) throw httpError(400, 'Las dos contraseñas no coinciden.')
    const u = await auth.createUser({ email: inv.email, password, role: inv.role, perfil: { full_name: full, language: normIdioma(idioma, normIdioma(inv.idioma)) } })
    inv.usada = { fecha: new Date().toISOString(), usuario: u.id }
    delete inv.token_sha256 // un solo uso
    await guardar()
    return u
  }

  const pendientes = () => lista().filter(i => !i.usada && !i.anulada).map(publica)

  return { crear, reenviar, anular, porToken, aceptar, pendientes, publica }
}

/** IPv4 de este PC en la red local (para el enlace de invitación) */
export function ipsLocales() {
  const out = []
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) out.push(a.address)
  }
  return out
}

export const esLoopback = (host) => ['127.0.0.1', 'localhost', '::1'].includes(String(host))
