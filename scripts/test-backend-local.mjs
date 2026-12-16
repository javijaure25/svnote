#!/usr/bin/env node
/**
 * Prueba src/lib/storage/localBackend.js (lo que usa la app en el navegador) contra el
 * servidor local, con una carpeta de datos temporal. node scripts/test-backend-local.mjs
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { puertoLibre } from './lib/servidor-prueba.mjs'

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..')
const PORT = await puertoLibre()
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'svnote-backend-'))
let n = 0
const ok = (c, m) => { if (!c) throw new Error(`FALLO: ${m}`); n++; console.log(`  ✓ ${m}`) }

// fetch del «navegador»: rutas relativas /api y cookie de sesión
let cookie = ''
const realFetch = globalThis.fetch
globalThis.fetch = async (url, opts = {}) => {
  const res = await realFetch(`http://127.0.0.1:${PORT}${url}`, { ...opts, headers: { ...(opts.headers || {}), ...(cookie ? { Cookie: cookie } : {}) } })
  const set = res.headers.get('set-cookie')
  if (set) cookie = set.split(';')[0]
  return res
}

const server = spawn(process.execPath, [path.join(ROOT, 'server', 'index.mjs'), '--port', String(PORT), '--datos', path.join(TMP, 'datos')], { stdio: ['ignore', 'pipe', 'pipe'] })
await new Promise((res, rej) => { server.stdout.on('data', d => { if (String(d).includes('local server')) res() }); setTimeout(() => rej(new Error('no arranca')), 8000) })

try {
  const { localBackend: db } = await import('../src/lib/storage/localBackend.js')
  ok(await db.auth.needsSetup() === true, 'needsSetup en el primer arranque')
  const events = []
  db.auth.onAuthStateChange((e) => events.push(e))
  const s = await db.auth.setupAdmin({ email: 'yo@lab.es', password: 'abcdef', full_name: 'Yolanda Ortiz' })
  ok(!s.error && s.data.session.user.email === 'yo@lab.es' && events.includes('SIGNED_IN'), 'setupAdmin inicia sesión')
  const { data: { session } } = await db.auth.getSession()
  const uid = session.user.id
  ok(!!uid, 'getSession con la cookie')

  // Carga inicial (como AppContext)
  const [pr, pg, inv, cat] = await Promise.all([
    db.from('profiles').select('batch_prefix, next_batch_number, language').eq('id', uid).maybeSingle(),
    db.from('pages').select('*').eq('user_id', uid).order('position', { ascending: true }),
    db.from('lab_inventory').select('*').eq('user_id', uid),
    db.from('reagent_catalog').select('*').eq('user_id', uid),
  ])
  ok(pr.data.batch_prefix === 'YO' && Array.isArray(pg.data) && !inv.error && !cat.error, 'carga inicial (perfil con prefijo por iniciales —de Yolanda Ortiz: YO—, páginas, inventario, catálogo)')

  const pid = crypto.randomUUID()
  ok(!(await db.from('pages').insert({ id: pid, user_id: uid, parent_id: null, title: 'Sin título', position: 1 })).error, 'insert página')
  ok(!(await db.from('pages').update({ title: 'Hola' }).eq('id', pid).eq('user_id', uid)).error, 'update título')
  let r = await db.from('canvases').update({ molfile: 'M' }).eq('page_id', pid).eq('user_id', uid).select('page_id')
  ok(!r.error && r.data.length === 0, 'canvas update → 0 filas')
  ok(!(await db.from('canvases').insert({ page_id: pid, user_id: uid, molfile: 'M' })).error, 'canvas insert')
  r = await db.from('canvases').select('molfile, ketcher_svg').eq('page_id', pid).eq('user_id', uid).maybeSingle()
  ok(r.data.molfile === 'M', 'canvas select maybeSingle')
  const tid = crypto.randomUUID()
  await db.from('tabs_data').insert({ id: tid, page_id: pid, user_id: uid, frag_idx: -1, tab_type: 'notes', tab_order: 0, data: {} })
  await db.from('tabs_data').update({ data: { text: 'hola' } }).eq('id', tid).eq('user_id', uid)
  r = await db.from('tabs_data').select('*').eq('page_id', pid).eq('user_id', uid).order('tab_order', { ascending: true })
  ok(r.data[0].data.text === 'hola', 'pestañas: insert, update y select')
  r = await db.from('tabs_data').select('id', { count: 'exact', head: true }).in('page_id', [pid]).eq('user_id', uid)
  ok(r.count === 1, 'count exact')
  r = await db.from('pages').update({ deleted_at: new Date().toISOString() }).eq('id', pid).eq('user_id', uid)
  ok(!r.error, 'a la Papelera')
  r = await db.from('tabs_data').insert({ page_id: crypto.randomUUID(), user_id: uid, tab_type: 'x', data: {} })
  ok(r.error && r.error.status === 503, 'error reintentable con status (para saveQueue)')
  r = await db.from('pages').insert({ id: pid, title: 'dup' })
  ok(r.error && r.error.status === 409, 'error permanente (409) con status')

  const up = await db.files.upload(pid, new Blob(['hola'], { type: 'text/plain' }), 'nota.txt')
  ok(up.path === `adjuntos/${pid}/nota.txt` && db.files.url(up, { download: true }).endsWith('?descargar=1'), 'subir adjunto y URL de descarga')
  const info = await db.backups.info()
  ok(info.datos && Array.isArray(info.copias), 'info de copias')

  await db.auth.signOut()
  r = await db.from('pages').select('*')
  ok(r.error?.status === 401 && events.includes('SIGNED_OUT'), 'tras salir: 401 y evento SIGNED_OUT')
  const li = await db.auth.signInWithPassword({ email: 'yo@lab.es', password: 'mala' })
  ok(li.error, 'contraseña mala → error')
  const li2 = await db.auth.signInWithPassword({ email: 'yo@lab.es', password: 'abcdef' })
  ok(!li2.error, 'entrar de nuevo')
  console.log(`\nOK (${n} comprobaciones)`)
} finally {
  server.kill('SIGINT')
  await new Promise(r => setTimeout(r, 300))
  fs.rmSync(TMP, { recursive: true, force: true })
}
