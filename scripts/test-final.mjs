#!/usr/bin/env node
/**
 * Prueba final: las cuatro reglas de permisos, en un mismo laboratorio.
 *   1. Un miembro no puede editar páginas ajenas.
 *   2. Un invitado no edita nada, pero puede comentar.
 *   3. Alguien dado de baja no puede entrar.
 *   4. Nadie modifica una ejecución cerrada (ni su autor, ni otro miembro, ni el admin).
 *   node scripts/test-final.mjs [--dejar]
 */
import { contador, carpetaTemporal, arrancarServidor, limpiar, invitarYEntrar } from './lib/servidor-prueba.mjs'

const ok = contador()
const KEEP = process.argv.includes('--dejar')
const carpeta = carpetaTemporal()
const srv = await arrancarServidor(carpeta)
const raw = (c, q) => c.api('POST', '/db', q)
try {
  const admin = srv.cliente()
  await admin.api('POST', '/auth/primer-admin', { email: 'ada.lovelace@example.org', password: 'example-pass-ada', full_name: 'Jane Tess Roe' }, { expect: 200 })
  admin.id = (await admin.yo()).id
  const maria = await invitarYEntrar(srv, admin, { email: 'maria@lab.es', nombre: 'María Fernández García' })
  const luis = await invitarYEntrar(srv, admin, { email: 'luis@lab.es', nombre: 'Luis Gómez' })
  const ines = await invitarYEntrar(srv, admin, { email: 'ines@lab.es', nombre: 'Inés Prieto', role: 'guest' })

  // La página de María, con una ejecución abierta y otra que se cerrará
  const P = (await maria.db({ table: 'pages', op: 'insert', values: { title: 'Suzuki de María' }, returning: true })).data[0].id
  const run = (id, batch, y) => ({ id, batch, fecha: '2026-12-01', rendimiento: y, tabla: { rows: [] }, condiciones: {}, notas: '' })
  const T = (await maria.db({ table: 'tabs_data', op: 'insert', values: { page_id: P, tab_type: 'reaction-data', frag_idx: -1, data: { runs: [run('r1', 'MFG-001', 80), run('r2', 'MFG-002', 60)], activeRunId: 'r1' } }, returning: true })).data[0].id
  const updTab = (c, data) => raw(c, { table: 'tabs_data', op: 'update', values: { data }, filters: [{ col: 'id', op: 'eq', val: T }] })
  const updPage = (c, values) => raw(c, { table: 'pages', op: 'update', values, filters: [{ col: 'id', op: 'eq', val: P }] })

  ok((await luis.api('GET', `/paginas/${P}`)).status === 200, '1. un miembro VE la página de otra persona')
  ok((await updPage(luis, { title: 'mía' })).status === 403, '1. …pero no cambia su título (403)')
  ok((await updTab(luis, { runs: [run('r1', 'MFG-001', 1)] })).status === 403, '1. …ni sus datos (403)')
  ok((await luis.api('POST', `/paginas/${P}/papelera`, {})).status === 403 && (await luis.api('DELETE', `/paginas/${P}`)).status === 403, '1. …ni la manda a la Papelera ni la borra (403)')
  ok((await luis.api('POST', `/paginas/${P}/ejecuciones/r1/cerrar`, {})).status === 403, '1. …ni cierra sus ejecuciones (403)')
  ok((await updPage(admin, { title: 'del admin' })).status === 403, '1. el admin tampoco edita la página de otra persona (403); para eso está «Reasignar»')

  ok((await raw(ines, { table: 'pages', op: 'insert', values: { title: 'de Inés' } })).status === 403, '2. un invitado no crea páginas (403)')
  ok((await updPage(ines, { title: 'x' })).status === 403 && (await updTab(ines, { runs: [] })).status === 403, '2. …ni edita las de otros (403)')
  ok((await ines.api('POST', `/paginas/${P}/base`, { partes: { esquema: true } })).status === 403, '2. …ni usa una como base (403)')
  const com = await ines.api('POST', `/paginas/${P}/comentarios`, { texto: '¿Qué base usaste?' })
  ok(com.status === 201 && com.body.nombre === 'Inés Prieto', '2. …pero sí comenta (201)')
  ok((await maria.api('GET', `/paginas/${P}/comentarios`)).body.some(c => c.texto === '¿Qué base usaste?'), '2. y la autora ve su comentario')

  await admin.api('POST', `/usuarios/${luis.id}/baja`, {}, { expect: 200 })
  ok((await raw(luis, { table: 'pages', op: 'select' })).status === 401, '3. dar de baja corta la sesión abierta (401)')
  ok((await srv.cliente().api('POST', '/auth/entrar', { email: 'luis@lab.es', password: 'contraseña-larga' })).status === 403, '3. y no puede volver a entrar (403)')

  const cerrada = (await maria.api('POST', `/paginas/${P}/ejecuciones/r1/cerrar`, {}, { expect: 200 })).body.tabs.find(t => t.id === T).data.runs
  ok((await updTab(maria, { runs: [{ ...cerrada[0], rendimiento: 99 }, cerrada[1]], activeRunId: 'r1' })).status === 409, '4. ni su autora la cambia (409)')
  ok((await updTab(admin, { runs: [{ ...cerrada[0], rendimiento: 99 }, cerrada[1]], activeRunId: 'r1' })).status === 403, '4. ni el admin (403)')
  ok((await updTab(ines, { runs: [{ ...cerrada[0], rendimiento: 99 }, cerrada[1]], activeRunId: 'r1' })).status === 403, '4. ni un invitado (403)')
  ok((await maria.api('PUT', `/paginas/${P}`, { tabs: [] })).status === 409 && (await maria.api('DELETE', `/paginas/${P}`)).status === 409, '4. ni sustituyendo las pestañas ni borrando la página (409)')
  ok((await maria.api('GET', `/paginas/${P}/ejecuciones/r1/verificar`)).body.valida === true, '4. y su huella SHA-256 sigue cuadrando')
  ok((await updTab(maria, { runs: [cerrada[0], { ...cerrada[1], rendimiento: 65 }], activeRunId: 'r2' })).status === 200, '4. la otra ejecución, abierta, sí se cambia')

  console.log(`\nOK (${ok.total()} comprobaciones)`)
} finally {
  await srv.parar()
  limpiar(carpeta.tmp, KEEP)
}
