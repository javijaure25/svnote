/**
 * Ayuda para las pruebas: arranca server/index.mjs con una carpeta de datos
 * TEMPORAL y da un cliente HTTP por usuario (cada uno con su cookie).
 * No toca datos/.
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import net from 'node:net'

export const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', '..')

export function contador() {
  let n = 0
  const ok = (cond, msg) => {
    if (!cond) throw new Error(`FALLO: ${msg}`)
    n++
    console.log(`  ✓ ${msg}`)
  }
  ok.total = () => n
  return ok
}

/** Carpeta temporal con datos/ dentro. `preparar(datosDir)` puede escribir archivos antes de arrancar. */
export function carpetaTemporal(prefijo = 'svnote-prueba-') {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), prefijo))
  const datos = path.join(tmp, 'datos')
  fs.mkdirSync(datos, { recursive: true })
  return { tmp, datos }
}

/** Un puerto libre de este PC (lo elige el sistema), para poder lanzar varias pruebas a la vez */
export function puertoLibre() {
  return new Promise((ok, ko) => {
    const s = net.createServer()
    s.unref()
    s.on('error', ko)
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)) })
  })
}

export async function arrancarServidor({ tmp, datos }, { env = {} } = {}) {
  const port = await puertoLibre()
  const child = await new Promise((resolve, reject) => {
    const c = spawn(process.execPath, [path.join(ROOT, 'server', 'index.mjs'), '--port', String(port), '--datos', datos], {
      env: { ...process.env, SVNOTE_COPIAS: path.join(tmp, 'datos_copias'), ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let out = ''
    c.stdout.on('data', d => { out += d; if (out.includes('local server')) resolve(c) })
    c.stderr.on('data', d => { out += d })
    c.on('exit', code => reject(new Error(`El servidor se cerró (${code}):\n${out}`)))
    // unref: si el servidor ya arrancó, este aviso no mantiene viva la prueba 8 s más
    setTimeout(() => reject(new Error(`El servidor no arrancó:\n${out}`)), 8000).unref()
  })
  const base = `http://127.0.0.1:${port}`
  return {
    base,
    child,
    cliente: () => crearCliente(base),
    async parar() {
      child.removeAllListeners('exit')
      child.kill('SIGINT')
      await new Promise(r => setTimeout(r, 300))
    },
  }
}

/** Cliente con su propia cookie de sesión */
export function crearCliente(base) {
  const c = { cookie: '' }
  c.api = async (method, url, body, { raw = false, headers = {}, expect } = {}) => {
    const res = await fetch(base + '/api' + url, {
      method,
      headers: {
        ...(method !== 'GET' ? { 'X-SVNote': '1' } : {}),
        ...(body !== undefined && !raw ? { 'Content-Type': 'application/json' } : {}),
        ...(c.cookie ? { Cookie: c.cookie } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : (raw ? body : JSON.stringify(body)),
    })
    const set = res.headers.get('set-cookie')
    if (set) c.cookie = set.split(';')[0].endsWith('=') ? '' : set.split(';')[0]
    const text = await res.text()
    let json = null
    try { json = text ? JSON.parse(text) : null } catch { json = text }
    if (expect !== undefined && res.status !== expect) throw new Error(`${method} ${url} → ${res.status} (esperaba ${expect}): ${String(text).slice(0, 300)}`)
    return { status: res.status, body: json, headers: res.headers }
  }
  c.db = (q, expect = 200) => c.api('POST', '/db', q, { expect }).then(r => r.body)
  c.yo = async () => (await c.api('GET', '/auth/sesion')).body.user
  return c
}

/** Invita (con el cliente admin) y acepta la invitación: devuelve un cliente con la sesión nueva */
export async function invitarYEntrar(srv, admin, { email, role = 'member', nombre = 'Prueba', password = 'contraseña-larga' }) {
  const inv = (await admin.api('POST', '/invitaciones', { email, role }, { expect: 201 })).body
  const c = srv.cliente()
  await c.api('POST', `/invitacion/${inv.token}/aceptar`, { nombre, password, password2: password }, { expect: 200 })
  c.id = (await c.yo()).id
  return c
}

export function limpiar(tmp, conservar = false) {
  if (conservar) { console.log(`Carpeta conservada: ${tmp}`); return }
  fs.rmSync(tmp, { recursive: true, force: true })
}
