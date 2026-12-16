#!/usr/bin/env node
/**
 * Prueba de carpetas y páginas nuevas, sin navegador:
 *   - al arrancar, cada página antigua dice si es carpeta (is_folder) y no cambia nada más;
 *   - una carpeta nueva se guarda con is_folder: true; el árbol la reconoce;
 *   - los comentarios de una página que aún no existe dan 404 (la app lo toma como «sin comentarios»);
 *   - carpetas a 3 niveles: mover, nunca dentro de sí misma, papelera de todo el contenido, restaurar;
 *   - direcciones (/pagina/<id>…) y páginas huérfanas a la raíz.
 * Carpeta de datos TEMPORAL.  node scripts/test-carpetas.mjs [--dejar]
 */
import fs from 'node:fs'
import path from 'node:path'
import { contador, carpetaTemporal, arrancarServidor, limpiar } from './lib/servidor-prueba.mjs'
import { paginaEjemplo } from './lib/ejemplos.mjs'
import { buildTree, isFolderNode } from '../src/store/usePages.js'
import { viewToPath, pathToView } from '../src/lib/routes.js'
import { ancestorsOf, canMoveInto, dropTarget, siblingPositions, hiddenByTrash } from '../src/lib/tree.js'

const ok = contador()
const KEEP = process.argv.includes('--dejar')
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

const arbol = buildTree([
  { id: 'a', title: 'Proyecto', parent_id: null, is_folder: true, position: 1 },
  { id: 'b', title: 'Reacción', parent_id: 'a', is_folder: false, position: 2 },
  { id: 'c', title: 'Antigua con hijas', parent_id: null, position: 3 },
  { id: 'd', title: 'Hija', parent_id: 'c', position: 4 },
  { id: 'e', title: 'Carpeta vacía', parent_id: null, is_folder: true, position: 5 },
])
ok(isFolderNode(arbol[0]) && !isFolderNode(arbol[0].children[0]), 'el árbol distingue carpeta y reacción (is_folder)')
ok(isFolderNode(arbol[1]) && isFolderNode(arbol[2]) && arbol[2].children.length === 0, 'sin el campo: carpeta si tiene hijas; una carpeta vacía sigue siendo carpeta')

ok(viewToPath('abc') === '/pagina/abc' && viewToPath('__project__::f1') === '/pagina/f1' && viewToPath('__inventory__') === '/inventario' && viewToPath('__trash__') === '/papelera' && viewToPath('__home__') === '/', 'cada pantalla tiene su dirección')
ok(pathToView('/pagina/f1', { isFolder: id => id === 'f1' }) === '__project__::f1' && pathToView('/pagina/r1', { isFolder: () => false }) === 'r1', '/pagina/<id>: una carpeta se abre como Proyecto; una reacción, como reacción')
ok(pathToView('/papelera') === '__trash__' && pathToView('/laboratorio/x') === '__lab__::x' && pathToView('/admin') === null, 'Papelera, laboratorio, y /admin no es de la app')

const t3 = buildTree([
  { id: 'P', title: 'PLLA', parent_id: null, is_folder: true, position: 0 },
  { id: 'O', title: 'Optimización', parent_id: 'P', is_folder: true, position: 0 },
  { id: 'T', title: 'Temperatura', parent_id: 'O', is_folder: true, position: 0 },
  { id: 'R', title: 'Reacción', parent_id: 'T', is_folder: false, position: 0 },
  { id: 'Q', title: 'Otra', parent_id: 'P', is_folder: false, position: 1 },
])
ok(ancestorsOf(t3, 'R').map(n => n.title).join(' › ') === 'PLLA › Optimización › Temperatura', 'ruta completa de una reacción a 3 niveles')
ok(!canMoveInto(t3, 'P', 'T') && !canMoveInto(t3, 'O', 'O') && canMoveInto(t3, 'T', 'P') && canMoveInto(t3, 'R', null), 'nunca dentro de sí misma ni de sus subcarpetas')
ok(dropTarget(t3, 'O', 'T', 'inside') === null && dropTarget(t3, 'Q', 'T', 'inside')?.parentId === 'T' && dropTarget(t3, 'Q', 'R', 'inside') === null, 'arrastrar: dentro solo de carpetas, y no dentro de sí misma')
const dt = dropTarget(t3, 'R', 'Q', 'before')
ok(dt.parentId === 'P' && dt.index === 1, 'arrastrar encima de otra: mismo padre, su posición')
ok(JSON.stringify(siblingPositions(t3, 'R', 'P', 1)) === JSON.stringify([{ id: 'O', position: 0 }, { id: 'R', position: 1 }, { id: 'Q', position: 2 }]), 'al mover se renumeran los hermanos (el orden se mantiene al recargar)')
const ocultas = hiddenByTrash([{ id: 'P' }, { id: 'O', parent_id: 'P', deleted_at: 'x' }, { id: 'T', parent_id: 'O' }, { id: 'R', parent_id: 'T' }, { id: 'Q', parent_id: 'P' }])
ok(ocultas.has('O') && ocultas.has('T') && ocultas.has('R') && !ocultas.has('Q') && !ocultas.has('P'), 'carpeta en la papelera: todo su contenido se esconde')

const carpeta = carpetaTemporal('svnote-carpetas-')
const { datos, tmp } = carpeta
fs.mkdirSync(path.join(datos, 'paginas'), { recursive: true })
const base = (n, extra) => ({ ...paginaEjemplo({ id: id(n), autor: 'u-x', parent_id: null }), ...extra })
const paginas = [
  base(1, { title: 'Proyecto con hijas', canvas: null, tabs: [] }),
  base(2, { title: 'Reacción dentro', parent_id: id(1) }),
  base(3, { title: 'Proyecto vacío', canvas: null, tabs: [] }),
  base(4, { title: 'Reacción en la raíz' }),
  base(5, { title: 'Huérfana', parent_id: id(77) }),
]
for (const p of paginas) fs.writeFileSync(path.join(datos, 'paginas', `${p.id}.svnote.json`), JSON.stringify(p))
const leer = (n) => JSON.parse(fs.readFileSync(path.join(datos, 'paginas', `${id(n)}.svnote.json`), 'utf8'))
const esperar = async (cond, ms = 5000) => { const t0 = Date.now(); while (!cond() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 50)); return cond() }

let srv = await arrancarServidor(carpeta)
try {
  ok(await esperar(() => typeof leer(4).is_folder === 'boolean'), 'al arrancar, cada página recibe is_folder')
  ok(leer(1).is_folder === true && leer(3).is_folder === true, 'proyecto con hijas y proyecto vacío → carpeta')
  ok(leer(2).is_folder === false && leer(4).is_folder === false, 'reacciones (dentro o en la raíz, con dibujo) → no son carpeta')
  ok(leer(4).updated_at === paginas[3].updated_at && leer(4).tabs.length === paginas[3].tabs.length, 'no cambia nada más (ni la fecha ni las pestañas)')
  ok(leer(5).parent_id === null && leer(5).parent_id_antes === id(77), 'una página huérfana (su carpeta ya no existe) pasa a la raíz, con parent_id_antes')

  const ada = srv.cliente()
  await ada.api('POST', '/auth/primer-admin', { email: 'ada.lovelace@example.org', password: 'example-pass-ada', full_name: 'Ada' }, { expect: 200 })
  const C = (await ada.db({ table: 'pages', op: 'insert', values: { id: id(10), title: 'Nueva carpeta', is_folder: true }, returning: true })).data[0]
  ok(C.is_folder === true, 'una carpeta nueva se guarda con is_folder: true')
  const r = await ada.api('GET', `/paginas/${id(99)}/comentarios`)
  ok(r.status === 404, 'comentarios de una página que aún no está en el servidor: 404 (la app lo toma como «sin comentarios»)')
  ok((await ada.api('GET', `/paginas/${id(10)}/comentarios`)).body?.length === 0, 'comentarios de la carpeta recién creada: lista vacía')

  // 3 niveles: PLLA › Optimización › Temperatura › Reacción
  const ins = async (n, title, parent, folder) => (await ada.db({ table: 'pages', op: 'insert', values: { id: id(n), title, parent_id: parent, is_folder: folder }, returning: true })).data[0]
  await ins(20, 'PLLA', null, true); await ins(21, 'Optimización', id(20), true); await ins(22, 'Temperatura', id(21), true); await ins(23, 'Reacción', id(22), false)
  const upd = (n, values, expect = 200) => ada.api('POST', '/db', { table: 'pages', op: 'update', values, filters: [{ op: 'eq', col: 'id', val: id(n) }] }, { expect })
  const filas = async () => Object.fromEntries((await ada.db({ table: 'pages', op: 'select' })).data.map(r => [r.id, r]))
  let f = await filas()
  ok(f[id(23)].parent_id === id(22) && f[id(22)].parent_id === id(21) && f[id(21)].parent_id === id(20), 'el servidor guarda carpetas a 3 niveles')
  const ciclo = await upd(20, { parent_id: id(22) }, 400)
  ok(/dentro de sí misma/.test(ciclo.body?.error || ''), 'mover PLLA dentro de Temperatura (su subcarpeta): rechazado')
  ok((await upd(23, { parent_id: id(99) }, 400)).status === 400, 'mover a una carpeta que no existe: rechazado (no queda huérfana)')
  await upd(22, { parent_id: id(20), position: 1 })
  f = await filas()
  ok(f[id(22)].parent_id === id(20) && f[id(23)].parent_id === id(22), 'mover Temperatura a PLLA: se lleva su reacción dentro')
  const conPadre = Object.values(f).filter(r => r.parent_id)
  ok(conPadre.every(r => f[r.parent_id]), 'ninguna página huérfana después de mover')
  await upd(20, { deleted_at: '2026-12-10T10:00:00.000Z' })
  f = await filas()
  const ocultasSrv = hiddenByTrash(Object.values(f))
  ok([20, 21, 22, 23].every(n => ocultasSrv.has(id(n))), 'PLLA a la papelera: todo su contenido (3 niveles) va con ella')
  await upd(20, { deleted_at: null })
  f = await filas()
  ok(!hiddenByTrash(Object.values(f)).has(id(23)) && f[id(23)].parent_id === id(22) && f[id(22)].parent_id === id(20) && f[id(21)].parent_id === id(20), 'restaurar: vuelve con la misma estructura')
} finally { await srv.parar() }

srv = await arrancarServidor(carpeta)
try {
  await new Promise(r => setTimeout(r, 400))
  ok(leer(3).is_folder === true && leer(10).is_folder === true, 'al arrancar otra vez no cambia nada')
} finally { await srv.parar(); limpiar(tmp, KEEP) }

console.log(`\nOK (${ok.total()} comprobaciones)`)
