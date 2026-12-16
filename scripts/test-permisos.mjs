#!/usr/bin/env node
/**
 * Prueba de permisos del laboratorio compartido. Carpeta de datos TEMPORAL.
 *
 *  - Migración: las páginas sin autor pasan al admin actual y se crea laboratorio.json.
 *  - Un miembro ve lo de los demás, pero NO lo puede cambiar aunque fuerce la API
 *    (tablas virtuales, REST y adjuntos).
 *  - Un invitado solo ve.
 *  - El admin reasigna autores; después el nuevo autor sí puede editar.
 *
 *   node scripts/test-permisos.mjs [--dejar]
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { contador, carpetaTemporal, arrancarServidor, limpiar, invitarYEntrar } from './lib/servidor-prueba.mjs'

const ok = contador()
const KEEP = process.argv.includes('--dejar')
const carpeta = carpetaTemporal()
const { datos } = carpeta
const leerPagina = (id) => JSON.parse(fs.readFileSync(path.join(datos, 'paginas', `${id}.svnote.json`), 'utf8'))

// ── Datos «de antes»: dos usuarios importados (sin contraseña) y páginas sin autor ──
const ADMIN = crypto.randomUUID(), MARTA = crypto.randomUUID()
const PROY = crypto.randomUUID(), RX = crypto.randomUUID(), RX_MARTA = crypto.randomUUID()
fs.writeFileSync(path.join(datos, 'usuarios.json'), JSON.stringify({
  formato: 'svnote-usuarios', version: 1, laboratorio: { id: 'local', name: 'Lab de Síntesis' },
  usuarios: [
    { id: ADMIN, email: 'ada.lovelace@example.org', role: 'admin', created_at: '2026-01-01T00:00:00Z', perfil: { full_name: 'Ada' } },
    { id: MARTA, email: 'marta@lab.es', role: 'member', created_at: '2026-02-01T00:00:00Z', perfil: { full_name: 'Marta' } },
  ],
}))
fs.mkdirSync(path.join(datos, 'paginas'))
const pagina = (id, user_id, extra) => fs.writeFileSync(path.join(datos, 'paginas', `${id}.svnote.json`), JSON.stringify({
  formato: 'svnote-pagina', version: 1, id, user_id, title: 'x', parent_id: null, position: 1, tags: [],
  created_at: '2026-03-01T00:00:00Z', updated_at: '2026-03-01T00:00:00Z', deleted_at: null, canvas: null, tabs: [], ...extra,
}))
pagina(PROY, ADMIN, { title: 'Proyecto A' })
pagina(RX, ADMIN, { title: 'Suzuki', parent_id: PROY, batch_id: 'SV-001', canvas: { molfile: 'MOL', ketcher_svg: null },
  tabs: [{ id: 'tab-1', frag_idx: -1, tab_type: 'reaction-data', tab_order: 0, data: { runs: [] }, deleted_at: null }] })
pagina(RX_MARTA, MARTA, { title: 'De Marta antes', parent_id: PROY, batch_id: 'SV-002' })

const srv = await arrancarServidor(carpeta)
try {
  const lab = JSON.parse(fs.readFileSync(path.join(datos, 'laboratorio.json'), 'utf8'))
  ok(lab.nombre === 'Lab de Síntesis' && lab.creado, 'laboratorio.json creado con nombre y fecha de creación')
  ok([PROY, RX, RX_MARTA].every(id => leerPagina(id).autor === ADMIN && leerPagina(id).user_id === ADMIN), 'migración: todas las páginas pasan a tener como autor al admin actual')
  ok(leerPagina(RX).updated_at === '2026-03-01T00:00:00Z', 'migración: no cambia la fecha de modificación')
  ok(lab.migracion_autores?.paginas === 3, 'migración anotada en laboratorio.json')

  const ada = srv.cliente(), marta = srv.cliente()
  await ada.api('POST', '/auth/entrar', { email: 'ada.lovelace@example.org', password: 'example-pass-ada' }, { expect: 200 })
  await marta.api('POST', '/auth/entrar', { email: 'marta@lab.es', password: 'secreta-marta' }, { expect: 200 })
  const invitado = await invitarYEntrar(srv, ada, { email: 'ines@lab.es', role: 'member', nombre: 'Inés' })
  const INES = invitado.id
  await ada.api('PATCH', `/usuarios/${INES}`, { role: 'guest' }, { expect: 200 })
  ok((await invitado.yo()).role === 'guest', 'el admin cambia el rol a invitado')

  let r = await marta.db({ table: 'pages', op: 'select' })
  ok(r.data.length === 0, 'sin scope: cada uno recibe solo lo suyo (su árbol)')
  r = await marta.db({ table: 'pages', op: 'select', scope: 'lab' })
  ok(r.data.length === 3 && r.data.every(p => p.autor === ADMIN), 'scope lab: el miembro ve todas las páginas del lab, con su autor')
  r = await marta.db({ table: 'tabs_data', op: 'select', scope: 'lab', filters: [{ col: 'page_id', op: 'eq', val: RX }] })
  ok(r.data.length === 1, 'scope lab: también las pestañas (ejecuciones, caracterización…)')
  r = await marta.api('GET', `/paginas/${RX}`, undefined, { expect: 200 })
  ok(r.body.canvas?.molfile === 'MOL' && r.body.autor === ADMIN, 'REST: el miembro abre una página ajena entera')
  r = await marta.api('GET', '/paginas?alcance=lab', undefined, { expect: 200 })
  ok(r.body.length === 3, 'REST: lista de todo el laboratorio')
  r = await invitado.db({ table: 'pages', op: 'select', scope: 'lab' })
  ok(r.data.length === 3, 'el invitado ve todo lo del lab')

  // Un adjunto del admin: el miembro lo ve, pero no lo borra ni sube nada ahí
  await ada.api('POST', `/adjuntos?carpeta=${RX}&nombre=rmn.txt`, 'H NMR', { raw: true, expect: 201 })
  await marta.api('GET', `/adjuntos/${RX}/rmn.txt`, undefined, { expect: 200 })
  ok(true, 'el miembro abre los adjuntos de una página ajena')

  const antes = fs.readFileSync(path.join(datos, 'paginas', `${RX}.svnote.json`), 'utf8')
  const intentos = [
    ['tablas: update de la página', () => marta.db({ table: 'pages', op: 'update', values: { title: 'hackeada' }, filters: [{ col: 'id', op: 'eq', val: RX }] }, 403)],
    ['tablas: update del canvas', () => marta.db({ table: 'canvases', op: 'update', values: { molfile: 'X' }, filters: [{ col: 'page_id', op: 'eq', val: RX }] }, 403)],
    ['tablas: upsert del canvas', () => marta.db({ table: 'canvases', op: 'upsert', values: { page_id: RX, molfile: 'X' }, onConflict: 'page_id' }, 403)],
    ['tablas: update de una pestaña', () => marta.db({ table: 'tabs_data', op: 'update', values: { data: {} }, filters: [{ col: 'id', op: 'eq', val: 'tab-1' }] }, 403)],
    ['tablas: pestaña nueva en página ajena', () => marta.db({ table: 'tabs_data', op: 'insert', values: { page_id: RX, tab_type: 'notes', data: {} } }, 403)],
    ['tablas: delete de la página', () => marta.db({ table: 'pages', op: 'delete', filters: [{ col: 'id', op: 'eq', val: RX }] }, 403)],
    ['tablas: insert con el id de una página ajena', () => marta.db({ table: 'pages', op: 'insert', values: { id: RX, title: 'mía' } }, 403)],
    ['tablas: upsert de página ajena', () => marta.db({ table: 'pages', op: 'upsert', values: { id: RX, title: 'mía' }, onConflict: 'id' }, 403)],
    ['tablas: update con scope lab', () => marta.db({ table: 'pages', op: 'update', scope: 'lab', values: { title: 'x' }, filters: [{ col: 'id', op: 'eq', val: RX }] }, 400)],
    ['REST: PUT', () => marta.api('PUT', `/paginas/${RX}`, { title: 'hackeada', autor: MARTA }, { expect: 403 })],
    ['REST: a la papelera', () => marta.api('POST', `/paginas/${RX}/papelera`, {}, { expect: 403 })],
    ['REST: borrar para siempre', () => marta.api('DELETE', `/paginas/${RX}`, undefined, { expect: 403 })],
    ['REST: reasignarse el autor', () => marta.api('POST', `/paginas/${RX}/autor`, { autor: MARTA }, { expect: 403 })],
    ['adjuntos: subir a página ajena', () => marta.api('POST', `/adjuntos?carpeta=${RX}&nombre=x.txt`, 'x', { raw: true, expect: 403 })],
    ['adjuntos: borrar de página ajena', () => marta.api('DELETE', `/adjuntos/${RX}/rmn.txt`, undefined, { expect: 403 })],
  ]
  for (const [nombre, fn] of intentos) { await fn(); ok(true, `miembro → 403: ${nombre}`) }
  await ada.api('GET', '/salud') // da tiempo a escrituras pendientes (no debería haber ninguna)
  ok(fs.readFileSync(path.join(datos, 'paginas', `${RX}.svnote.json`), 'utf8') === antes, 'la página ajena sigue exactamente igual en disco')
  ok(fs.existsSync(path.join(datos, 'adjuntos', RX, 'rmn.txt')), 'el adjunto ajeno sigue ahí')

  r = await marta.db({ table: 'pages', op: 'insert', values: { title: 'Mi reacción' }, returning: true })
  const MIA = r.data[0].id
  ok(r.data[0].autor === MARTA && leerPagina(MIA).autor === MARTA, 'el miembro crea páginas con él como autor')
  await marta.db({ table: 'pages', op: 'update', values: { title: 'Mi reacción 2', autor: ADMIN }, filters: [{ col: 'id', op: 'eq', val: MIA }] })
  ok(leerPagina(MIA).title === 'Mi reacción 2' && leerPagina(MIA).autor === MARTA, 'edita lo suyo y no puede cambiarse el autor')
  r = await marta.db({ table: 'pages', op: 'update', values: { position: 5 }, filters: [{ col: 'parent_id', op: 'is', val: null }], returning: true })
  ok(r.data.length === 1 && leerPagina(PROY).position === 1, 'un update amplio solo toca lo suyo')

  const intentosInv = [
    ['crear página', () => invitado.db({ table: 'pages', op: 'insert', values: { title: 'x' } }, 403)],
    ['REST crear página', () => invitado.api('POST', '/paginas', { title: 'x' }, { expect: 403 })],
    ['inventario', () => invitado.db({ table: 'lab_inventory', op: 'insert', values: { name: 'x' } }, 403)],
    ['catálogo', () => invitado.db({ table: 'reagent_catalog', op: 'insert', values: { name: 'x' } }, 403)],
    ['ubicaciones', () => invitado.api('POST', '/ubicaciones', { name: 'x' }, { expect: 403 })],
    ['adjuntos', () => invitado.api('POST', `/adjuntos?carpeta=${MIA}&nombre=x.txt`, 'x', { raw: true, expect: 403 })],
    ['copias', () => invitado.api('POST', '/copias', {}, { expect: 403 })],
  ]
  for (const [nombre, fn] of intentosInv) { await fn(); ok(true, `invitado → 403: ${nombre}`) }
  await invitado.db({ table: 'profiles', op: 'update', values: { language: 'en' }, filters: [{ col: 'id', op: 'eq', val: INES }] })
  ok((await invitado.api('GET', '/perfil')).body.language === 'en', 'el invitado sí cambia su propio perfil (idioma)')

  await ada.api('POST', `/paginas/${RX}/autor`, { autor: INES }, { expect: 400 })
  ok(true, 'no se reasigna a un invitado')
  r = await ada.api('POST', `/paginas/${PROY}/autor`, { autor: MARTA }, { expect: 200 })
  ok(r.body.reasignadas === 3 && leerPagina(RX).autor === MARTA && leerPagina(RX).user_id === MARTA, 'el admin reasigna un proyecto con sus reacciones')
  await marta.db({ table: 'pages', op: 'update', values: { title: 'Suzuki (Marta)' }, filters: [{ col: 'id', op: 'eq', val: RX }] })
  ok(leerPagina(RX).title === 'Suzuki (Marta)', 'el nuevo autor ya puede editarla')
  await ada.api('PUT', `/paginas/${RX}`, { title: 'del admin' }, { expect: 403 })
  ok(true, 'y el admin, que ya no es el autor, no la edita')
  r = await ada.api('POST', `/paginas/${RX}/autor`, { autor: ADMIN, hijas: false }, { expect: 200 })
  ok(r.body.reasignadas === 1 && leerPagina(RX_MARTA).autor === MARTA, 'reasignar una a una (sin hijas)')

  r = await marta.api('GET', '/laboratorio', undefined, { expect: 200 })
  ok(r.body.personas.length === 3 && !r.body.personas[0].email, 'GET /laboratorio: personas con nombre y rol (sin emails si no eres admin)')

  console.log(`\nOK (${ok.total()} comprobaciones)`)
} finally {
  await srv.parar()
  limpiar(carpeta.tmp, KEEP)
}
