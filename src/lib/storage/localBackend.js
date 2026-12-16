
import { tr, trf, getCurrentLang } from '../../i18n.js'/**
 * Backend LOCAL: habla con el servidor de Node (server/index.mjs) por /api.
 *
 *   db.from(tabla).select/insert/update/upsert/delete + eq/neq/in/is/order/limit/single/maybeSingle
 *   db.auth.getSession / onAuthStateChange / signInWithPassword / signUp / signOut / getUser /
 *           updateUser / resetPasswordForEmail / needsSetup / setupAdmin
 *   db.files.upload / url   ·   db.backups.info / make   ·   db.kind = 'local'
 * Los resultados tienen la forma { data, error, count } y los errores { message, status, code },
 * así la cola de guardado (saveQueue) los clasifica igual.
 */

const API = '/api'

// ¿Está caído el servidor de datos? (lo mira la cola de guardado para decir «Sin conexión»)
let serverDown = false
export const isServerDown = () => serverDown

async function call(method, path, body, { raw = false, headers = {} } = {}) {
  let res
  try {
    res = await fetch(API + path, {
    method,
    credentials: 'same-origin',
    headers: {
      ...(method !== 'GET' ? { 'X-SVNote': '1' } : {}),
      // Los errores del servidor llegan en el idioma de la interfaz
      'X-SVNote-Lang': getCurrentLang(),
      ...(body !== undefined && !raw ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : (raw ? body : JSON.stringify(body)),
    })
  } catch (e) {
    serverDown = true
    throw e
  }
  let json
  const text = await res.text()
  try { json = text ? JSON.parse(text) : null } catch { json = null }
  // Sin JSON y con 5xx = respuesta del proxy de Vite: el servidor de datos no está arrancado
  serverDown = !res.ok && res.status >= 500 && !json?.error
  if (!res.ok) {
    const message = json?.error || (res.status >= 500 ? tr("No connection with the local server (is it running with npm start?)") : `HTTP ${res.status}`)
    const error = { message, status: res.status, code: `HTTP ${res.status}` }
    if (res.status === 401) notifySignedOut()
    return { data: null, error, status: res.status }
  }
  return { data: json, error: null, status: res.status }
}

class Query {
  constructor(table) {
    this.q = { table, op: 'select', filters: [], order: [], select: '*' }
  }
  select(cols = '*', opts = {}) {
    if (this.q.op === 'select') this.q.select = cols
    else { this.q.returning = true; this.q.select = cols }
    if (opts.count) this.q.count = opts.count
    if (opts.head) this.q.head = true
    return this
  }
  insert(values) { this.q.op = 'insert'; this.q.values = values; return this }
  update(values) { this.q.op = 'update'; this.q.values = values; return this }
  upsert(values, opts = {}) { this.q.op = 'upsert'; this.q.values = values; if (opts.onConflict) this.q.onConflict = opts.onConflict; return this }
  delete() { this.q.op = 'delete'; return this }
  eq(col, val) { this.q.filters.push({ col, op: 'eq', val }); return this }
  neq(col, val) { this.q.filters.push({ col, op: 'neq', val }); return this }
  in(col, val) { this.q.filters.push({ col, op: 'in', val }); return this }
  is(col, val) { this.q.filters.push({ col, op: 'is', val }); return this }
  not(col, op, val) { if (op === 'is') this.q.filters.push({ col, op: 'not.is', val }); return this }
  order(col, opts = {}) { this.q.order.push({ col, ascending: opts.ascending !== false }); return this }
  limit(n) { this.q.limit = n; return this }
  single() { this.q.single = 'single'; return this }
  maybeSingle() { this.q.single = 'maybe'; return this }
  /** Leer de TODO el laboratorio (solo select; el servidor rechaza escribir así) */
  lab() { this.q.scope = 'lab'; return this }

  async run() {
    try {
      const r = await call('POST', '/db', this.q)
      if (r.error) return { data: null, error: r.error, count: null, status: r.status }
      return { data: r.data?.data ?? null, error: null, count: r.data?.count ?? null, status: r.status }
    } catch (e) {
      // fetch rechazado = sin red / servidor caído → la cola lo reintenta
      return { data: null, error: { message: `Failed to fetch: ${e.message}`, name: 'TypeError' }, count: null }
    }
  }
  then(resolve, reject) { return this.run().then(resolve, reject) }
}

let currentSession
const listeners = new Set()
const emit = (event, session) => listeners.forEach(cb => { try { cb(event, session) } catch (e) { console.error(e) } })
const toSession = (user) => (user ? { user: { id: user.id, email: user.email, role: user.role, full_name: user.full_name || '', needs_password: user.needs_password }, local: true } : null)

let signedOutTimer = null
function notifySignedOut() {
  if (!currentSession) return
  clearTimeout(signedOutTimer)
  signedOutTimer = setTimeout(() => { currentSession = null; emit('SIGNED_OUT', null) }, 50)
}

const auth = {
  async getSession() {
    try {
      const r = await call('GET', '/auth/sesion')
      currentSession = toSession(r.data?.user)
      return { data: { session: currentSession }, error: r.error }
    } catch (e) {
      return { data: { session: null }, error: { message: trf("No connection with the local server: {error}", { error: e.message }) } }
    }
  },
  onAuthStateChange(cb) {
    listeners.add(cb)
    return { data: { subscription: { unsubscribe: () => listeners.delete(cb) } } }
  },
  async signInWithPassword({ email, password }) {
    try {
      const r = await call('POST', '/auth/entrar', { email, password })
      if (r.error) return { data: null, error: r.error }
      currentSession = toSession(r.data.user)
      emit('SIGNED_IN', currentSession)
      return { data: { session: currentSession, user: currentSession.user }, error: null }
    } catch (e) { return { data: null, error: { message: trf("No connection with the local server: {error}", { error: e.message }) } } }
  },
  async signUp({ email, password, options = {} }) {
    const r = await call('POST', '/auth/registro', { email, password, full_name: options.data?.full_name || '' })
    if (r.error) return { data: null, error: r.error }
    currentSession = toSession(r.data.user)
    emit('SIGNED_IN', currentSession)
    return { data: { session: currentSession, user: currentSession.user }, error: null }
  },
  async getUser() {
    if (currentSession === undefined) await auth.getSession()
    return { data: { user: currentSession?.user || null }, error: null }
  },
  async signOut() {
    await call('POST', '/auth/salir', {}).catch(() => {})
    currentSession = null
    emit('SIGNED_OUT', null)
    return { error: null }
  },
  async updateUser({ password }) {
    const r = await call('POST', '/auth/contrasena', { password })
    return { data: null, error: r.error }
  },
  async resetPasswordForEmail() {
    return { data: null, error: { message: tr("The local server does not send emails: ask the administrator to set a new password for you.") } }
  },
  // Aceptar una invitación (crea la cuenta y entra)
  async acceptInvitation(token, { nombre, password, password2, idioma }) {
    const r = await call('POST', `/invitacion/${encodeURIComponent(token)}/aceptar`, { nombre, password, password2, idioma })
    if (r.error) return { data: null, error: r.error }
    currentSession = toSession(r.data.user)
    emit('SIGNED_IN', currentSession)
    return { data: { session: currentSession }, error: null }
  },
  async invitationInfo(token) {
    const r = await call('GET', `/invitacion/${encodeURIComponent(token)}`)
    return { data: r.data, error: r.error }
  },
  // Solo local: primer arranque sin usuarios
  async needsSetup() {
    try { const r = await call('GET', '/salud'); return !!r.data?.needsSetup } catch { return false }
  },
  /** Primer arranque: si falta el administrador y si esta pantalla está en el ordenador de SVNote */
  async setupInfo() {
    try {
      const r = await call('GET', '/salud')
      return { needsSetup: !!r.data?.needsSetup, desdeEstePC: r.data?.desdeEstePC !== false }
    } catch { return { needsSetup: false, desdeEstePC: true } }
  },
  async setupAdmin({ email, password, full_name, laboratorio }) {
    const r = await call('POST', '/auth/primer-admin', { email, password, full_name, laboratorio })
    if (r.error) return { data: null, error: r.error }
    currentSession = toSession(r.data.user)
    emit('SIGNED_IN', currentSession)
    return { data: { session: currentSession }, error: null }
  },
}

const files = {
  /** Sube un File/Blob a datos/adjuntos/<carpeta>/ → { name, size, type, path, dataUrl } */
  async upload(folder, file, name) {
    const r = await call('POST', `/adjuntos?carpeta=${encodeURIComponent(folder)}&nombre=${encodeURIComponent(name || file.name || 'archivo')}`, file, {
      raw: true, headers: { 'Content-Type': file.type || 'application/octet-stream' },
    })
    if (r.error) throw Object.assign(new Error(r.error.message), r.error)
    return r.data
  },
  /** Dirección para abrir (inline) o descargar un adjunto guardado */
  url(attachment, { download = false } = {}) {
    const base = attachment?.dataUrl || (attachment?.path ? `${API}/${attachment.path.split('/').map(encodeURIComponent).join('/')}` : '')
    if (!base) return ''
    return download && base.startsWith(API) ? `${base}${base.includes('?') ? '&' : '?'}descargar=1` : base
  },
  async remove(attachment) {
    if (!attachment?.path) return
    await call('DELETE', `/${attachment.path.split('/').map(encodeURIComponent).join('/')}`)
  },
}

const backups = {
  info: async () => (await call('GET', '/copias')).data,
  async make() {
    const r = await call('POST', '/copias', {})
    if (r.error) throw Object.assign(new Error(r.error.message), r.error)
    return r.data
  },
}

const rest = {
  get: (p) => call('GET', p),
  post: (p, body) => call('POST', p, body ?? {}),
  put: (p, body) => call('PUT', p, body ?? {}),
  patch: (p, body) => call('PATCH', p, body ?? {}),
  del: (p) => call('DELETE', p),
}

export const localBackend = {
  kind: 'local',
  from: (table) => new Query(table),
  auth,
  files,
  backups,
  rest,
}
