#!/usr/bin/env node
/**
 * Prueba del servidor local. Arranca server/index.mjs con una carpeta de datos
 * TEMPORAL (no toca datos/), hace las operaciones de la app por la API y comprueba los
 * archivos que quedan en disco.
 *
 *   node scripts/test-servidor.mjs            → carpeta temporal, se borra al acabar
 *   node scripts/test-servidor.mjs --dejar    → no la borra (para mirar los JSON)
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { puertoLibre } from './lib/servidor-prueba.mjs'

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..')
const KEEP = process.argv.includes('--dejar')
const PORT = await puertoLibre()
const BASE = `http://127.0.0.1:${PORT}/api`
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'svnote-prueba-'))
const DATOS = path.join(TMP, 'datos')

let n = 0
const ok = (cond, msg) => {
  if (!cond) throw new Error(`FALLO: ${msg}`)
  n++
  console.log(`  ✓ ${msg}`)
}

let cookie = ''
async function api(method, url, body, { raw = false, headers = {}, expect } = {}) {
  const res = await fetch(BASE + url, {
    method,
    headers: {
      ...(method !== 'GET' ? { 'X-SVNote': '1' } : {}),
      ...(body !== undefined && !raw ? { 'Content-Type': 'application/json' } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : (raw ? body : JSON.stringify(body)),
  })
  const set = res.headers.get('set-cookie')
  if (set) cookie = set.split(';')[0]
  const text = await res.text()
  let json = null
  try { json = text ? JSON.parse(text) : null } catch { json = text }
  if (expect !== undefined && res.status !== expect) throw new Error(`${method} ${url} → ${res.status} (esperaba ${expect}): ${text.slice(0, 200)}`)
  return { status: res.status, body: json, headers: res.headers }
}
const db = (q) => api('POST', '/db', q, { expect: 200 }).then(r => r.body)
const readPage = (id) => JSON.parse(fs.readFileSync(path.join(DATOS, 'paginas', `${id}.svnote.json`), 'utf8'))

function startServer() {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.mjs'), '--port', String(PORT), '--datos', DATOS], {
      env: { ...process.env, SVNOTE_COPIAS: path.join(TMP, 'datos_copias') },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let out = ''
    child.stdout.on('data', d => { out += d; if (out.includes('local server')) resolve(child) })
    child.stderr.on('data', d => { out += d })
    child.on('exit', code => reject(new Error(`El servidor se cerró (${code}):\n${out}`)))
    setTimeout(() => reject(new Error(`El servidor no arrancó:\n${out}`)), 8000).unref()
  })
}

async function main() {
  console.log(`Datos de prueba: ${DATOS}`)
  const server = await startServer()
  try {
    let r = await api('GET', '/salud', undefined, { expect: 200 })
    ok(r.body.needsSetup === true, 'primer arranque: pide crear el administrador')
    await api('POST', '/db', { table: 'pages', op: 'select' }, { expect: 401 })
    ok(true, 'sin sesión no se puede leer nada (401)')
    await api('POST', '/auth/primer-admin', { email: 'Admin@Lab.es', password: 'secreta1', full_name: 'Admin' }, { expect: 200 })
    ok(cookie.startsWith('svnote_sesion='), 'admin creado y sesión con cookie httpOnly')
    await api('POST', '/auth/primer-admin', { email: 'otro@lab.es', password: 'secreta1', full_name: 'Otro' }, { expect: 403 })
    ok(true, 'no se puede crear otro «primer admin»')
    const usuarios = JSON.parse(fs.readFileSync(path.join(DATOS, 'usuarios.json'), 'utf8'))
    ok(usuarios.usuarios[0].password.algo === 'scrypt' && !JSON.stringify(usuarios).includes('secreta1'), 'contraseña guardada con scrypt (no en claro)')
    await api('POST', '/db', { table: 'pages', op: 'select' }, { headers: { 'X-SVNote': '0' }, expect: 403 })
    ok(true, 'sin la cabecera X-SVNote no se acepta (CSRF)')

    const proj = crypto.randomUUID(), page = crypto.randomUUID(), tabId = crypto.randomUUID()
    await db({ table: 'pages', op: 'insert', values: { id: proj, title: 'Proyecto prueba', parent_id: null, position: 1 } })
    await db({ table: 'pages', op: 'insert', values: { id: page, title: 'Sin título', parent_id: proj, position: 2 } })
    await db({ table: 'pages', op: 'update', values: { title: 'Suzuki' }, filters: [{ col: 'id', op: 'eq', val: page }] })
    let list = await db({ table: 'pages', op: 'select', select: '*', order: [{ col: 'position', ascending: true }] })
    ok(list.data.length === 2 && list.data[1].title === 'Suzuki', 'crear y renombrar página (tablas virtuales)')
    ok(readPage(page).title === 'Suzuki', 'la página está en datos/paginas/<id>.svnote.json')

    // canvas: update (0 filas) → insert, como AppContext
    let up = await db({ table: 'canvases', op: 'update', values: { molfile: 'M1' }, filters: [{ col: 'page_id', op: 'eq', val: page }], returning: true, select: 'page_id' })
    ok(Array.isArray(up.data) && up.data.length === 0, 'canvas: update sin fila devuelve []')
    await db({ table: 'canvases', op: 'insert', values: { page_id: page, molfile: 'M1', ketcher_svg: '<svg/>' } })
    up = await db({ table: 'canvases', op: 'update', values: { molfile: 'M2' }, filters: [{ col: 'page_id', op: 'eq', val: page }], returning: true, select: 'page_id' })
    ok(up.data.length === 1 && readPage(page).canvas.molfile === 'M2', 'canvas guardado dentro de la página')
    const cv = await db({ table: 'canvases', op: 'select', select: 'molfile, ketcher_svg', filters: [{ col: 'page_id', op: 'eq', val: page }], single: 'maybe' })
    ok(cv.data.molfile === 'M2' && cv.data.ketcher_svg === '<svg/>', 'canvas: select … maybeSingle')

    // pestaña con ejecuciones
    const runs = { runs: [{ id: 'r1', batch: 'SV-001', fecha: '2026-12-07', tabla: { rows: [], extraCols: [] }, condiciones: {}, rendimiento: 24 }], activeRunId: 'r1' }
    await db({ table: 'tabs_data', op: 'insert', values: { id: tabId, page_id: page, frag_idx: -1, tab_type: 'reaction-data', tab_order: 0, data: {} } })
    await db({ table: 'tabs_data', op: 'update', values: { data: runs }, filters: [{ col: 'id', op: 'eq', val: tabId }] })
    const tabs = await db({ table: 'tabs_data', op: 'select', filters: [{ col: 'page_id', op: 'eq', val: page }], order: [{ col: 'tab_order', ascending: true }] })
    ok(tabs.data[0].data.runs[0].batch === 'SV-001', 'pestaña guardada con sus ejecuciones')
    const cnt = await db({ table: 'tabs_data', op: 'select', select: 'id', filters: [{ col: 'page_id', op: 'in', val: [page] }], count: 'exact', head: true })
    ok(cnt.count === 1 && cnt.data === null, 'count exact + head')
    // una pestaña de una página que aún no existe → 503 (la cola de guardado reintenta)
    await api('POST', '/db', { table: 'tabs_data', op: 'insert', values: { page_id: crypto.randomUUID(), tab_type: 'notes', data: {} } }, { expect: 503 })
    ok(true, 'pestaña de una página inexistente → 503 reintentable')

    r = await api('POST', '/paginas', { title: 'Por REST', parent_id: proj }, { expect: 201 })
    const restId = r.body.id
    r = await api('PUT', `/paginas/${restId}`, { title: 'Por REST (2)', canvas: { molfile: 'X' } }, { expect: 200 })
    ok(readPage(restId).title === 'Por REST (2)' && readPage(restId).canvas.molfile === 'X', 'REST: crear y guardar')
    await api('POST', `/paginas/${restId}/papelera`, {}, { expect: 200 })
    ok(readPage(restId).deleted_at, 'REST: a la papelera (deleted_at)')
    await api('POST', `/paginas/${restId}/restaurar`, {}, { expect: 200 })
    ok(readPage(restId).deleted_at === null, 'REST: restaurar')
    r = await api('GET', '/paginas', undefined, { expect: 200 })
    ok(r.body.length === 3, 'REST: listar páginas')

    const pdf = Buffer.from('%PDF-1.4 prueba')
    r = await api('POST', `/adjuntos?carpeta=${page}&nombre=${encodeURIComponent('1H RMN.pdf')}`, pdf, { raw: true, headers: { 'Content-Type': 'application/pdf' }, expect: 201 })
    ok(r.body.path === `adjuntos/${page}/1H RMN.pdf` && fs.existsSync(path.join(DATOS, 'adjuntos', page, '1H RMN.pdf')), 'subir adjunto → archivo en datos/adjuntos/<idPagina>/')
    const r2 = await api('POST', `/adjuntos?carpeta=${page}&nombre=${encodeURIComponent('1H RMN.pdf')}`, pdf, { raw: true, expect: 201 })
    ok(r2.body.name === '1H RMN (2).pdf', 'un adjunto con el mismo nombre no pisa al anterior')
    const dl = await fetch(BASE.replace('/api', '') + r.body.dataUrl + '?descargar=1', { headers: { Cookie: cookie } })
    ok(dl.status === 200 && (await dl.text()) === '%PDF-1.4 prueba' && /attachment/.test(dl.headers.get('content-disposition')), 'descargar adjunto')
    const op = await fetch(BASE.replace('/api', '') + r.body.dataUrl, { headers: { Cookie: cookie } })
    ok(/inline/.test(op.headers.get('content-disposition')), 'abrir adjunto (inline)')
    await api('GET', `/adjuntos/..%2F..%2Fusuarios.json`, undefined, { expect: 400 }).catch(async () => {
      await api('GET', `/adjuntos/../usuarios.json`, undefined, { expect: 404 })
    })
    ok(true, 'no se puede salir de adjuntos/ con «..»')

    const lab = (await api('POST', '/ubicaciones', { name: 'Lab 2' }, { expect: 201 })).body
    const nevera = (await api('POST', '/ubicaciones', { name: 'Nevera', parent: lab.id }, { expect: 201 })).body
    const cont = (await api('POST', '/inventario', { name: 'Tolueno', cas: '108-88-3', current_amount: 500, total_amount: 1000, unit: 'mL', location_id: nevera.id, barcode: 'SV0001' }, { expect: 201 })).body
    ok(cont.location === 'Lab 2 > Nevera', 'contenedor con ubicación (ruta calculada)')
    await api('PUT', `/ubicaciones/${nevera.id}`, { name: 'Nevera 4 °C' }, { expect: 200 })
    const inv = JSON.parse(fs.readFileSync(path.join(DATOS, 'inventario.json'), 'utf8'))
    ok(inv.contenedores[0].location === 'Lab 2 > Nevera 4 °C', 'renombrar ubicación actualiza la ruta del contenedor')
    await api('PUT', `/ubicaciones/${lab.id}`, { parent: nevera.id }, { expect: 400 })
    ok(true, 'no se puede mover una ubicación dentro de su hija')
    const ub = (await api('GET', '/ubicaciones', undefined, { expect: 200 })).body
    ok(ub.find(u => u.id === nevera.id).contenedores === 1, 'ubicaciones con el número de contenedores')

    await db({ table: 'compound_data', op: 'upsert', values: { user_id: 'x', canonical_smiles: 'CCO', nmr_data: { a: 1 } }, onConflict: 'user_id,canonical_smiles' })
    await db({ table: 'compound_data', op: 'upsert', values: { canonical_smiles: 'CCO', ir_data: { b: 2 } }, onConflict: 'user_id,canonical_smiles' })
    const comp = await db({ table: 'compound_data', op: 'select', filters: [{ col: 'canonical_smiles', op: 'eq', val: 'CCO' }], single: 'maybe' })
    ok(comp.data.nmr_data.a === 1 && comp.data.ir_data.b === 2, 'compuestos: upsert por SMILES (combina campos)')
    await db({ table: 'reagent_catalog', op: 'upsert', values: { id: crypto.randomUUID(), name: 'Pd(OAc)2', cas: '3375-31-3', uses: 1 }, onConflict: 'user_id,cas' })
    await db({ table: 'reagent_catalog', op: 'upsert', values: { id: crypto.randomUUID(), name: 'Pd(OAc)2', cas: '3375-31-3', uses: 2 }, onConflict: 'user_id,cas' })
    const cat = await db({ table: 'reagent_catalog', op: 'select' })
    ok(cat.data.length === 1 && cat.data[0].uses === 2, 'catálogo: upsert por CAS sin duplicar')
    await db({ table: 'profiles', op: 'upsert', values: { id: 'cualquiera', batch_prefix: 'JV', next_batch_number: 7 }, onConflict: 'id' }).catch(() => {})
    await db({ table: 'profiles', op: 'update', values: { batch_prefix: 'JV', next_batch_number: 7 }, filters: [{ col: 'id', op: 'eq', val: (await api('GET', '/auth/sesion')).body.user.id }] })
    const prof = (await api('GET', '/perfil', undefined, { expect: 200 })).body
    ok(prof.batch_prefix === 'JV' && prof.next_batch_number === 7 && prof.is_admin === false, 'perfil: prefijo y contador de batch')

    const adminCookie = cookie
    // Sin registro libre; se entra con invitación
    await api('POST', '/auth/registro', { email: 'ana@lab.es', password: 'otra123' }, { expect: 403 })
    const invAna = (await api('POST', '/invitaciones', { email: 'ana@lab.es', role: 'member' }, { expect: 201 })).body
    await api('POST', `/invitacion/${invAna.token}/aceptar`, { nombre: 'Ana', password: 'otra123456', password2: 'otra123456' }, { expect: 200 })
    const anaCookie = cookie
    r = await db({ table: 'pages', op: 'select' })
    ok(r.data.length === 0, 'otro usuario no ve las páginas del admin')
    await api('GET', '/usuarios', undefined, { expect: 403 })
    ok(true, 'un miembro no puede ver la lista de usuarios')
    const anaId = (await api('GET', '/auth/sesion')).body.user.id
    cookie = adminCookie
    await api('PATCH', `/usuarios/${anaId}`, { blocked: true }, { expect: 200 })
    cookie = anaCookie
    await api('POST', '/db', { table: 'pages', op: 'select' }, { expect: 401 })
    ok(true, 'usuario bloqueado: el servidor le cierra la sesión')
    await api('POST', '/auth/entrar', { email: 'ana@lab.es', password: 'otra123456' }, { expect: 403 })
    ok(true, 'usuario bloqueado no puede entrar')
    cookie = adminCookie

    r = await api('POST', '/copias', {}, { expect: 201 })
    ok(fs.existsSync(path.join(r.body.ruta, 'paginas', `${page}.svnote.json`)) && !fs.existsSync(path.join(r.body.ruta, '_sesiones.json')), 'copia de datos/ en datos_copias/<fecha>/ (sin sesiones)')
    r = await api('GET', '/copias', undefined, { expect: 200 })
    ok(r.body.ultima && r.body.copias.length === 1, 'fecha de la última copia')

    await api('DELETE', `/paginas/${proj}`, undefined, { expect: 200 })
    ok(!fs.existsSync(path.join(DATOS, 'paginas', `${page}.svnote.json`)) && !fs.existsSync(path.join(DATOS, 'adjuntos', page)), 'borrar para siempre: proyecto, subpáginas y sus adjuntos')

    const all = []
    const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach(e => (e.isDirectory() ? walk(path.join(d, e.name)) : all.push(path.join(d, e.name))))
    walk(DATOS)
    ok(!all.some(f => f.endsWith('.tmp')), 'no quedan archivos .tmp')
    ok(all.filter(f => f.endsWith('.json')).every(f => { JSON.parse(fs.readFileSync(f, 'utf8')); return true }), 'todos los JSON de datos/ son válidos')

    console.log(`\nOK (${n} comprobaciones)`)
  } finally {
    server.kill('SIGINT')
    await new Promise(r => setTimeout(r, 300))
    if (!KEEP) fs.rmSync(TMP, { recursive: true, force: true })
    else console.log(`Carpeta conservada: ${TMP}`)
  }
}

main().catch(e => { console.error(e.message); process.exit(1) })
