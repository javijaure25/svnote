#!/usr/bin/env node
/**
 * Prueba de «Dar de baja» y reasignar. Carpeta de datos TEMPORAL.
 *   node scripts/test-baja.mjs [--dejar]
 */
import fs from 'node:fs'
import path from 'node:path'
import { contador, carpetaTemporal, arrancarServidor, limpiar, invitarYEntrar } from './lib/servidor-prueba.mjs'

const ok = contador()
const KEEP = process.argv.includes('--dejar')
const carpeta = carpetaTemporal()
const { datos } = carpeta
const leer = (id) => JSON.parse(fs.readFileSync(path.join(datos, 'paginas', `${id}.svnote.json`), 'utf8'))

const srv = await arrancarServidor(carpeta)
try {
  const ada = srv.cliente()
  await ada.api('POST', '/auth/primer-admin', { email: 'ada.lovelace@example.org', password: 'example-pass-ada', full_name: 'Ada' }, { expect: 200 })
  const ADA = (await ada.yo()).id
  const marta = await invitarYEntrar(srv, ada, { email: 'marta@lab.es', nombre: 'Marta', password: 'contraseña-marta' })
  const luis = await invitarYEntrar(srv, ada, { email: 'luis@lab.es', nombre: 'Luis' })

  // Marta tiene un proyecto con dos reacciones
  const ins = async (values) => (await marta.db({ table: 'pages', op: 'insert', values, returning: true })).data[0].id
  const P = await ins({ title: 'Proyecto M' })
  const R1 = await ins({ title: 'R1', parent_id: P, batch_id: 'MFG-001' })
  const R2 = await ins({ title: 'R2', parent_id: P, batch_id: 'MFG-002' })

  await luis.api('POST', `/usuarios/${marta.id}/baja`, {}, { expect: 403 })
  ok(true, 'un miembro no puede dar de baja (403)')
  await ada.api('POST', `/usuarios/${ADA}/baja`, {}, { expect: 400 })
  ok(true, 'el admin no se da de baja a sí mismo (400)')

  const r = await ada.api('POST', `/usuarios/${marta.id}/baja`, {}, { expect: 200 })
  ok(r.body.baja === true, 'el admin da de baja a Marta')
  await marta.api('POST', '/db', { table: 'pages', op: 'select' }, { expect: 401 })
  ok(true, 'quita el acceso al momento: su sesión abierta ya no vale (401)')
  ok(!JSON.stringify(JSON.parse(fs.readFileSync(path.join(datos, '_sesiones.json'), 'utf8'))).includes(marta.id), 'sus sesiones se cierran en el servidor')
  await srv.cliente().api('POST', '/auth/entrar', { email: 'marta@lab.es', password: 'contraseña-marta' }, { expect: 403 })
  ok(true, 'no puede volver a entrar (403)')
  const usuarios = JSON.parse(fs.readFileSync(path.join(datos, 'usuarios.json'), 'utf8')).usuarios
  ok(usuarios.some(u => u.id === marta.id && u.baja?.por === ADA), 'no se borra: queda en usuarios.json como ex-miembro (con fecha y quién)')

  const lab = (await luis.db({ table: 'pages', op: 'select', scope: 'lab' })).data
  ok([P, R1, R2].every(id => lab.some(p => p.id === id && p.autor === marta.id)), 'sus páginas siguen visibles para todos, con su autor')
  const per = (await luis.api('GET', '/laboratorio', undefined, { expect: 200 })).body.personas.find(p => p.id === marta.id)
  ok(per.baja === true && per.nombre === 'Marta', '/laboratorio la marca como ex-miembro (para «Autor: Marta (ex-miembro)»)')
  const lista = (await ada.api('GET', '/usuarios', undefined, { expect: 200 })).body.find(u => u.id === marta.id)
  ok(lista.baja && lista.paginas === 3, '/usuarios: de baja y con sus 3 páginas')

  await luis.api('POST', `/usuarios/${marta.id}/reasignar`, { a: luis.id }, { expect: 403 })
  ok(true, 'solo el admin reasigna (403)')
  await ada.api('POST', `/usuarios/${marta.id}/reasignar`, { a: marta.id }, { expect: 400 })
  ok(true, 'no se reasigna a alguien de baja (400)')
  let rr = await ada.api('POST', `/usuarios/${marta.id}/reasignar`, { a: luis.id, paginas: [R1] }, { expect: 200 })
  ok(rr.body.reasignadas === 1 && leer(R1).autor === luis.id && leer(R2).autor === marta.id, 'una a una: solo la elegida')
  await luis.db({ table: 'pages', op: 'update', values: { title: 'R1 (Luis)' }, filters: [{ col: 'id', op: 'eq', val: R1 }] })
  ok(leer(R1).title === 'R1 (Luis)', 'el nuevo autor ya la puede editar')
  rr = await ada.api('POST', `/usuarios/${marta.id}/reasignar`, { a: ADA }, { expect: 200 })
  ok(rr.body.reasignadas === 2 && leer(P).autor === ADA && leer(R2).autor === ADA, 'todas las que le quedaban, de una vez')

  console.log(`\nOK (${ok.total()} comprobaciones)`)
} finally {
  await srv.parar()
  limpiar(carpeta.tmp, KEEP)
}
