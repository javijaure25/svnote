/**
 * Usuarios y sesiones del servidor local.
 * - Contraseñas: crypto.scrypt con sal aleatoria de 16 bytes (nunca en claro).
 * - Sesión: token aleatorio en una cookie httpOnly. En disco solo se guarda su sha256.
 * - Roles admin | member | guest. «blocked» y «baja» se comprueban en CADA petición.
 */
import crypto from 'node:crypto'
import { iniciales, prefijoLibre, prefijosUsados } from './prefijos.mjs'

const SESSION_DAYS = 30
export const COOKIE = 'svnote_sesion'

const scrypt = (password, salt) => new Promise((resolve, reject) => {
  crypto.scrypt(password, Buffer.from(salt, 'hex'), 64, { N: 16384, r: 8, p: 1 }, (err, key) => (err ? reject(err) : resolve(key)))
})

export async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex')
  const hash = (await scrypt(password, salt)).toString('hex')
  return { algo: 'scrypt', salt, hash }
}

export async function checkPassword(password, stored) {
  if (!stored?.salt || !stored?.hash) return false
  const key = await scrypt(password, stored.salt)
  const expected = Buffer.from(stored.hash, 'hex')
  return expected.length === key.length && crypto.timingSafeEqual(expected, key)
}

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex')

export function createAuth(almacen) {
  const { state, save } = almacen
  const users = () => state.usuarios.usuarios

  const findByEmail = (email) => users().find(u => u.email.toLowerCase() === String(email || '').trim().toLowerCase())
  const findById = (id) => users().find(u => u.id === id)

  /** Lo que ve el navegador de un usuario (sin contraseña) */
  const publicUser = (u) => u && ({
    id: u.id, email: u.email, role: u.role, blocked: !!u.blocked, baja: !!u.baja,
    full_name: u.perfil?.full_name || '',
    created_at: u.created_at, needs_password: !u.password,
  })

  function newSession(userId) {
    const token = crypto.randomBytes(32).toString('base64url')
    const expires = Date.now() + SESSION_DAYS * 864e5
    state.sesiones.sesiones[sha(token)] = { userId, expires }
    for (const [k, s] of Object.entries(state.sesiones.sesiones)) if (s.expires < Date.now()) delete state.sesiones.sesiones[k]
    save.sesiones()
    return { token, expires }
  }

  function endSession(token) {
    if (!token) return
    delete state.sesiones.sesiones[sha(token)]
    save.sesiones()
  }

  function endAllSessionsOf(userId) {
    for (const [k, s] of Object.entries(state.sesiones.sesiones)) if (s.userId === userId) delete state.sesiones.sesiones[k]
    save.sesiones()
  }

  /** Usuario de la sesión (o null). Si está bloqueado, se cierra su sesión. */
  function userFromToken(token) {
    if (!token) return null
    const s = state.sesiones.sesiones[sha(token)]
    if (!s || s.expires < Date.now()) return null
    const u = findById(s.userId)
    if (!u) return null
    if (u.blocked || u.baja) { endSession(token); return null }
    return u
  }

  async function createUser({ email, password, role = 'member', perfil = {} }) {
    const e = String(email || '').trim().toLowerCase()
    if (!/^[^@\s]+@[^@\s]+$/.test(e)) throw httpError(400, 'Email no válido.')
    if (findByEmail(e)) throw httpError(409, 'Ya existe un usuario con ese email.')
    if (!password || String(password).length < 6) throw httpError(400, 'La contraseña debe tener al menos 6 caracteres.')
    const u = {
      id: crypto.randomUUID(), email: e, role: ['admin', 'member', 'guest'].includes(role) ? role : 'member', blocked: false,
      password: await hashPassword(String(password)),
      created_at: new Date().toISOString(),
      perfil: { next_batch_number: 1, language: 'es', ...perfil },
    }
    // Prefijo de batch: sus iniciales, único en el laboratorio (MFG, MFG2…)
    if (!u.perfil.batch_prefix) u.perfil.batch_prefix = prefijoLibre(iniciales(u.perfil.full_name, e), prefijosUsados(users()))
    u.perfil.contadores_batch = { [u.perfil.batch_prefix]: u.perfil.next_batch_number }
    users().push(u)
    await save.usuarios()
    return u
  }

  async function login(email, password) {
    const u = findByEmail(email)
    if (!u) throw httpError(400, 'Email o contraseña incorrectos.')
    if (u.baja) throw httpError(403, 'Tu cuenta está dada de baja en este laboratorio.')
    if (u.blocked) throw httpError(403, 'Tu cuenta está bloqueada. Habla con el administrador.')
    if (!u.password) {
      if (!password || String(password).length < 6) throw httpError(400, 'Es tu primera entrada en el servidor local: elige una contraseña de al menos 6 caracteres.')
      u.password = await hashPassword(String(password))
      await save.usuarios()
      console.log(`[auth] ${u.email} chose their password (first sign-in).`)
    } else if (!(await checkPassword(String(password || ''), u.password))) {
      throw httpError(400, 'Email o contraseña incorrectos.')
    }
    return u
  }

  async function setPassword(u, password) {
    if (!password || String(password).length < 6) throw httpError(400, 'La contraseña debe tener al menos 6 caracteres.')
    u.password = await hashPassword(String(password))
    await save.usuarios()
  }

  return { users, findByEmail, findById, publicUser, newSession, endSession, endAllSessionsOf, userFromToken, createUser, login, setPassword }
}

export function httpError(status, message) {
  const e = new Error(message)
  e.status = status
  return e
}
