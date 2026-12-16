/**
 * Archivos dañados que NO son los principales (con carpetas temporales; no toca datos/):
 *  1. config.json roto: SVNote NO arranca (con los valores de serie podría abrir otra carpeta de
 *     datos y el cuaderno parecería vacío). El aviso dice cuál era la carpeta de datos.
 *  2. Páginas rotas: SVNote arranca igual. No se escriben ni se borran; salen en el árbol marcadas
 *     (su carpeta y sus hijas, en su sitio); la lista dice de qué copia recuperarlas y esa copia
 *     no se borra al quitar las automáticas antiguas.
 *  3. Comentarios e historial rotos: se ignoran, se avisa en el registro y no se escriben encima.
 *  4. En el navegador: la fila marcada, el aviso al entrar y la página sin editor.
 * Uso: node scripts/test-archivos-danados.mjs [--dejar]
 */
import fs from 'node:fs'
import path from 'node:path'
import { contador, carpetaTemporal, arrancarServidor, invitarYEntrar, limpiar } from './lib/servidor-prueba.mjs'
import { abrirNavegador } from './lib/navegador.mjs'
import { compilarApp, abrirApp } from './lib/app-prueba.mjs'

const ok = contador()
const KEEP = process.argv.includes('--dejar')
const carpeta = carpetaTemporal('svnote-danados-')
const { tmp, datos } = carpeta
const copias = path.join(tmp, 'datos_copias')
const sleep = (ms) => new Promise(r => setTimeout(r, ms))
const leer = (f) => fs.readFileSync(f)
const igual = (a, b) => Buffer.compare(a, b) === 0

/** Arranca guardando todo lo que escribe (para mirar el registro) */
let ultimo = null
async function arrancar(env = {}) {
  const srv = await arrancarServidor(carpeta, { env })
  ultimo = srv
  srv.registro = ''
  srv.child.stdout.on('data', d => { srv.registro += d })
  srv.child.stderr.on('data', d => { srv.registro += d })
  return srv
}
async function arranqueFallido(env) {
  try { const srv = await arrancarServidor(carpeta, { env }); await srv.parar(); return null } catch (e) { return e.message }
}

let nav = null
try {
  // ── 1. config.json ──
  console.log('config.json:')
  const cfg = path.join(tmp, 'config.json')
  const env = { SVNOTE_CONFIG: cfg }
  let srv = await arrancar(env)
  ok(true, 'si falta, arranca con los valores de serie')
  await srv.parar()
  for (const [como, texto] of [
    ['cortado', '{\n  "datos": "E:\\\\SVNote\\\\datos",\n  "puerto": 8080,\n'],
    ['con una coma de más', '{ "datos": "D:/Lab/datos", "puerto": 8080, }'],
    ['vacío', ''],
    ['una lista', '[1, 2]'],
  ]) {
    fs.writeFileSync(cfg, texto)
    const antes = leer(cfg)
    const salida = await arranqueFallido(env)
    ok(salida !== null, `config.json ${como}: no arranca`)
    ok(salida.includes('config.json') && salida.includes(tmp) && salida.includes('No se ha tocado nada') && salida.includes('Nothing has been changed'), `config.json ${como}: dice qué archivo es, dónde y que no se ha tocado nada`)
    if (texto.includes('"datos"')) ok(salida.includes(JSON.parse(texto.match(/"datos": ("[^"]*")/)[1])), `config.json ${como}: dice cuál era la carpeta de datos`)
    ok(igual(leer(cfg), antes), `config.json ${como}: el archivo queda igual`)
  }
  fs.writeFileSync(cfg, '{ "abrirProgramas": false }')
  srv = await arrancar(env)
  ok(true, 'config.json bueno: arranca')
  await srv.parar()

  // ── 2 y 3. Preparar páginas, comentarios e historial ──
  console.log('Páginas, comentarios e historial:')
  srv = await arrancar(env)
  const ada = srv.cliente()
  await ada.api('POST', '/auth/primer-admin', { email: 'ada.lovelace@example.org', password: 'example-pass-ada', full_name: 'Ada Lovelace', laboratorio: 'Lab' }, { expect: 200 })
  const ana = await invitarYEntrar(srv, ada, { email: 'ana@lab.es', nombre: 'Ana' })
  const nueva = async (c, values) => (await c.db({ table: 'pages', op: 'insert', values, returning: true })).data[0].id
  const F = await nueva(ada, { title: 'Proyecto Suzuki', is_folder: true, parent_id: null })
  const C = await nueva(ada, { title: 'Suzuki 1', is_folder: false, parent_id: F })
  const R = await nueva(ada, { title: 'Heck suelta', is_folder: false, parent_id: null })
  const A = await nueva(ana, { title: 'Página de Ana', is_folder: false, parent_id: null })
  const titulo = (c, id, title) => c.db({ table: 'pages', op: 'update', values: { title }, filters: [{ col: 'id', op: 'eq', val: id }] })
  await titulo(ada, C, 'Suzuki 1 (bis)')
  await ada.api('POST', `/paginas/${C}/comentarios`, { texto: 'Primer comentario' }, { expect: 201 })
  await ada.api('POST', '/copias', {}, { expect: 201 })
  await srv.parar()

  const pag = (id) => path.join(datos, 'paginas', `${id}.svnote.json`)
  const com = path.join(datos, 'comentarios', `${C}.json`)
  const his = path.join(datos, 'historial', `${C}.jsonl`)
  ok(fs.existsSync(com) && fs.existsSync(his), 'hay comentarios e historial de «Suzuki 1»')
  // Estropear: la carpeta cortada (se salva la cabecera), la suelta vacía, la de Ana cortada,
  // los comentarios de C cortados y una línea rota en su historial
  fs.writeFileSync(pag(F), leer(pag(F)).subarray(0, 400))
  fs.writeFileSync(pag(R), '')
  fs.writeFileSync(pag(A), leer(pag(A)).subarray(0, 300))
  fs.writeFileSync(com, leer(com).subarray(0, 40))
  fs.appendFileSync(his, '{"n": 99, "roto\n')
  const danados = [pag(F), pag(R), pag(A), com, his]
  const fotos = new Map(danados.map(f => [f, leer(f)]))
  const sigueIgual = (msg) => ok(danados.every(f => fs.existsSync(f) && igual(leer(f), fotos.get(f))), msg)

  srv = await arrancar({ ...env, SVNOTE_DIST: compilarApp() })
  await sleep(300)
  ok(true, 'con páginas rotas, SVNote arranca')
  const j = srv.cliente()
  await j.api('POST', '/auth/entrar', { email: 'ada.lovelace@example.org', password: 'example-pass-ada' }, { expect: 200 })
  const a2 = srv.cliente()
  await a2.api('POST', '/auth/entrar', { email: 'ana@lab.es', password: 'contraseña-larga' }, { expect: 200 })

  const lista = (await j.api('GET', '/paginas-danadas', undefined, { expect: 200 })).body
  const porId = Object.fromEntries(lista.paginas.map(p => [p.id, p]))
  ok(lista.paginas.length === 3, 'el admin ve las 3 páginas dañadas')
  ok(porId[F]?.title === 'Proyecto Suzuki' && porId[F].user_id && porId[F].parent_id === null, 'de la carpeta cortada se salvan título, dueño y sitio (lo de después del corte, no)')
  ok(porId[R] && porId[R].title === null && porId[R].nombreArchivo === `${R}.svnote.json`, 'de la vacía solo se sabe el archivo')
  ok(porId[F].copia && igual(leer(porId[F].copia), fs.readFileSync(path.join(path.dirname(porId[F].copia), `${F}.svnote.json`))) && JSON.parse(leer(porId[F].copia)).id === F, `señala la copia buena (${path.relative(tmp, porId[F].copia)})`)
  ok(porId[F].archivo === pag(F) && /JSON|Unexpected|end/i.test(porId[F].motivo), 'dice el archivo y el motivo')
  const deAna = (await a2.api('GET', '/paginas-danadas', undefined, { expect: 200 })).body.paginas
  ok(deAna.length === 1 && deAna[0].id === A, 'Ana solo ve la suya')

  const filas = (await j.db({ table: 'pages', op: 'select' })).data
  ok(!filas.some(p => [F, R].includes(p.id)), 'las dañadas no salen como páginas normales')
  ok(filas.find(p => p.id === C)?.parent_id === F, '«Suzuki 1» sigue dentro de su carpeta dañada (no se ha movido a la raíz)')
  ok(JSON.parse(leer(pag(C))).parent_id === F, '… también en su archivo')

  let r = await j.api('POST', '/db', { table: 'pages', op: 'insert', values: { id: F, title: 'Encima' } })
  ok(r.status === 409, 'crear una página con el id de una dañada: 409')
  r = await j.api('POST', '/db', { table: 'pages', op: 'insert', values: { id: F, title: 'Encima' } }, { headers: { 'X-SVNote-Lang': 'en' } })
  ok(/damaged/.test(r.body?.error), `en inglés: «${r.body?.error}»`)
  r = await j.api('POST', '/db', { table: 'pages', op: 'update', values: { title: 'X' }, filters: [{ col: 'id', op: 'eq', val: R }] })
  ok(r.status < 500, `cambiar una dañada no rompe nada (${r.status})`)
  r = await j.api('POST', '/db', { table: 'pages', op: 'delete', filters: [{ col: 'id', op: 'eq', val: R }] })
  ok(r.status < 500, `borrar una dañada no rompe nada (${r.status})`)

  // Comentarios rotos: se ignoran; añadir da error (no se escribe encima)
  r = await j.api('GET', `/paginas/${C}/comentarios`)
  ok(r.status === 200 && Array.isArray(r.body?.comentarios ?? r.body) && (r.body?.comentarios ?? r.body).length === 0, 'comentarios rotos: se ignoran (lista vacía)')
  r = await j.api('POST', `/paginas/${C}/comentarios`, { texto: 'Otro' })
  ok(r.status === 409 && /dañados/.test(r.body?.error), 'comentar en esa página: 409 «comentarios dañados»')
  // Historial roto: la página se sigue guardando y el historial no se reescribe
  await titulo(j, C, 'Suzuki 1 (ter)')
  await sleep(300)
  ok(JSON.parse(leer(pag(C))).title === 'Suzuki 1 (ter)', 'la página con historial roto se sigue guardando')
  ok(/\[historial\] Cannot read historial\//.test(srv.registro) && /\[comentarios\] Cannot read comentarios\//.test(srv.registro), 'el registro avisa de los comentarios y del historial')
  sigueIgual('los 5 archivos dañados siguen igual, byte a byte')

  // ── 4. En el navegador ──
  nav = await abrirNavegador()
  if (!nav) console.log('  – navegador SALTADO: no hay Chrome ni Edge en este PC.')
  else {
    console.log('En el navegador:')
    const tab = await abrirApp(nav, srv, j)
    await tab.esperar(`document.querySelector('.danadas-banner')`, 15000, 'aviso de páginas dañadas')
    const aviso = await tab.evaluar(`document.querySelector('.danadas-banner').innerText`)
    ok(/3 páginas no se han podido leer/.test(aviso) && aviso.includes('Proyecto Suzuki'), `aviso al entrar: «${aviso.split('\n')[0].slice(0, 90)}…»`)
    await tab.evaluar(`document.querySelector('.danadas-banner-btn').click() || true`)
    await tab.esperar(`document.querySelector('.danadas-banner-detalle')`, 5000, 'detalles')
    const detalle = await tab.evaluar(`document.querySelector('.danadas-banner-detalle').innerText`)
    ok(detalle.includes(porId[F].copia) && detalle.includes('Cierra SVNote'), 'los detalles dicen la copia buena y los pasos')
    const fila = await tab.evaluar(`(() => { const f = document.querySelector('.tree-row--danada'); return f ? { texto: f.innerText, menu: !!f.querySelector('.row-action'), asa: !!f.querySelector('.tree-drag-handle') } : null })()`)
    ok(fila && fila.texto.includes('Proyecto Suzuki') && !fila.menu && !fila.asa, 'en el árbol: marcada, sin menú y sin asa para arrastrar')
    const filas = await tab.evaluar(`[...document.querySelectorAll('.tree-row')].map(f => f.innerText.trim())`)
    ok(filas.some(t => t.includes('Suzuki 1')), `su página hija sigue en el árbol (${filas.join(' | ')})`)
    await tab.evaluar(`document.querySelector('.tree-row--danada').click() || true`)
    await tab.esperar(`document.querySelector('.danada-vista')`, 5000, 'vista de página dañada')
    const vista = await tab.evaluar(`({ texto: document.querySelector('.danada-vista').innerText, editor: !!document.querySelector('.editor:not(.editor--fill)') })`)
    ok(vista.texto.includes('no se puede abrir ni editar') && !vista.editor, 'al abrirla: explicación, sin editor')
    await sleep(800)
    sigueIgual('tras abrir la app, los archivos dañados siguen igual')
    ok(nav.errores.length === 0, `sin errores de JavaScript${nav.errores.length ? ': ' + nav.errores.join(' | ') : ''}`)
  }

  // ── La copia buena no se borra al quitar las automáticas antiguas ──
  console.log('Copias automáticas:')
  const buena = path.basename(path.dirname(path.dirname(porId[F].copia)))
  // La copia buena pasa a ser la más antigua de 12 automáticas («cierre»)
  fs.writeFileSync(path.join(copias, buena, '_copia.json'), JSON.stringify({ fecha: '2001-01-01T00:00:00.000Z', tipo: 'cierre' }))
  for (let i = 1; i <= 11; i++) {
    const d = path.join(copias, `2002-01-${String(i).padStart(2, '0')}T00-00-00_cierre`)
    fs.mkdirSync(d)
    fs.writeFileSync(path.join(d, '_copia.json'), JSON.stringify({ fecha: `2002-01-${String(i).padStart(2, '0')}T00:00:00.000Z`, tipo: 'cierre' }))
  }
  r = await j.api('POST', '/apagar', {})
  ok(r.status === 200, '«Cerrar SVNote» hace su copia y quita las automáticas antiguas')
  await sleep(1500)
  ok(fs.existsSync(path.join(copias, buena)), `la copia buena (${buena}) NO se ha borrado aunque es la más antigua`)
  ok(!fs.existsSync(path.join(copias, '2002-01-01T00-00-00_cierre')), 'otra automática antigua sí se ha quitado')
  sigueIgual('tras cerrar, los archivos dañados siguen igual')
  srv.child.removeAllListeners('exit')

  // ── Recuperar desde la copia, como dice el aviso ──
  console.log('Recuperar:')
  fs.renameSync(pag(F), pag(F) + '.estropeado')
  fs.copyFileSync(porId[F].copia, pag(F))
  srv = await arrancar(env)
  const j2 = srv.cliente()
  await j2.api('POST', '/auth/entrar', { email: 'ada.lovelace@example.org', password: 'example-pass-ada' }, { expect: 200 })
  const f2 = (await j2.db({ table: 'pages', op: 'select' })).data
  ok(f2.some(p => p.id === F && p.title === 'Proyecto Suzuki') && f2.find(p => p.id === C)?.parent_id === F, 'recuperada: la carpeta vuelve con su página dentro')
  ok((await j2.api('GET', '/paginas-danadas')).body.paginas.length === 2, 'quedan 2 dañadas')
  await srv.parar()

  console.log(`\nOK (${ok.total()} comprobaciones)`)
  limpiar(tmp, KEEP)
} catch (e) {
  console.error(e.message)
  limpiar(tmp, true)
  process.exitCode = 1
} finally {
  if (nav) await nav.cerrar()
  if (ultimo && ultimo.child.exitCode === null) await ultimo.parar()
}
