#!/usr/bin/env node
/**
 * Prueba de «Cerrar y firmar una ejecución». Carpeta de datos TEMPORAL.
 *   node scripts/test-cierre.mjs [--dejar]
 */
import fs from 'node:fs'
import path from 'node:path'
import { contador, carpetaTemporal, arrancarServidor, limpiar, invitarYEntrar } from './lib/servidor-prueba.mjs'
import { huella, verificar, stable } from '../server/cierre.mjs'

const ok = contador()
const KEEP = process.argv.includes('--dejar')
const carpeta = carpetaTemporal()
const { datos } = carpeta

// La huella no depende del orden de las claves y cambia con cualquier dato
ok(stable({ b: 1, a: [2, { d: 1, c: 0 }] }) === stable({ a: [2, { c: 0, d: 1 }], b: 1 }), 'JSON estable: mismo texto con las claves en otro orden')
const base = { fecha: '2026-12-12T10:00:00.000Z', usuario: 'u1' }
const h1 = huella('p', { id: 'r', rendimiento: 91 }, base)
ok(/^[0-9a-f]{64}$/.test(h1) && h1 !== huella('p', { id: 'r', rendimiento: 90 }, base) && h1 !== huella('p', { id: 'r', rendimiento: 91 }, { ...base, usuario: 'u2' }), 'SHA-256: 64 hex, cambia con el contenido y con quién firma')

const srv = await arrancarServidor(carpeta)
try {
  const ada = srv.cliente()
  await ada.api('POST', '/auth/primer-admin', { email: 'ada.lovelace@example.org', password: 'example-pass-ada', full_name: 'Ada' }, { expect: 200 })
  const marta = await invitarYEntrar(srv, ada, { email: 'marta@lab.es', nombre: 'Marta' })

  const run = (id, batch, y) => ({ id, batch, fecha: '2026-12-01', rendimiento: y, tabla: { rows: [{ id: 'x', name: 'PhB(OH)2' }] }, condiciones: { temp: '80' }, notas: '' })
  const P = (await ada.db({ table: 'pages', op: 'insert', values: { title: 'Suzuki' }, returning: true })).data[0].id
  const data0 = { runs: [run('r1', 'SV-003', 91), run('r2', 'SV-004', 50)], activeRunId: 'r1' }
  const T = (await ada.db({ table: 'tabs_data', op: 'insert', values: { page_id: P, tab_type: 'reaction-data', frag_idx: -1, data: data0 }, returning: true })).data[0].id
  const dbRaw = (cli, q) => cli.api('POST', '/db', q)
  const upd = (cli, data) => dbRaw(cli, { table: 'tabs_data', op: 'update', values: { data }, filters: [{ col: 'id', op: 'eq', val: T }] })
  const runsDe = (pg) => pg.tabs.find(t => t.id === T).data.runs

  await marta.api('POST', `/paginas/${P}/ejecuciones/r1/cerrar`, {}, { expect: 403 })
  ok(true, 'otra persona no puede cerrar una ejecución ajena (403)')
  const pg = (await ada.api('POST', `/paginas/${P}/ejecuciones/r1/cerrar`, {}, { expect: 200 })).body
  const c = runsDe(pg)[0].cierre
  ok(c && c.usuario && c.nombre === 'Ada' && /^\d{4}-\d\d-\d\dT/.test(c.fecha) && /^[0-9a-f]{64}$/.test(c.hash), 'cerrar guarda fecha, usuario y huella SHA-256')
  const enDisco = JSON.parse(fs.readFileSync(path.join(datos, 'paginas', `${P}.svnote.json`), 'utf8'))
  ok(verificar(P, enDisco.tabs[0].data.runs[0]), 'la huella guardada en disco cuadra con el contenido')
  ok((await marta.api('GET', `/paginas/${P}/ejecuciones/r1/verificar`)).body.valida === true, 'GET …/verificar: válida (cualquiera del lab puede comprobarlo)')
  await ada.api('POST', `/paginas/${P}/ejecuciones/r1/cerrar`, {}, { expect: 409 })
  ok(true, 'cerrar otra vez: 409')

  // Nadie la cambia
  const cerrada = runsDe(pg)
  const intento = await upd(ada, { runs: [{ ...cerrada[0], rendimiento: 99 }, cerrada[1]], activeRunId: 'r1' })
  ok(intento.status === 409 && /cerrada y firmada/.test(intento.body?.error), 'el autor no puede cambiar el rendimiento de una ejecución cerrada (409)')
  ok((await upd(ada, { runs: [cerrada[1]], activeRunId: 'r2' })).status === 409, 'ni quitarla de la pestaña')
  ok((await upd(ada, { runs: [{ ...cerrada[0], deleted_at: '2026-12-12T00:00:00Z' }, cerrada[1]], activeRunId: 'r2' })).status === 409, 'ni mandarla a la papelera de ejecuciones')
  ok((await upd(ada, { runs: [{ ...cerrada[0], cierre: undefined }, cerrada[1]], activeRunId: 'r1' })).status === 409, 'ni quitarle el cierre a mano')
  ok((await dbRaw(ada, { table: 'tabs_data', op: 'update', values: { deleted_at: '2026-12-12T00:00:00Z' }, filters: [{ col: 'id', op: 'eq', val: T }] })).status === 409, 'ni borrar la pestaña que la contiene')
  ok((await dbRaw(ada, { table: 'tabs_data', op: 'delete', filters: [{ col: 'id', op: 'eq', val: T }] })).status === 409, 'ni eliminarla del todo')
  ok((await ada.api('PUT', `/paginas/${P}`, { tabs: [] })).status === 409, 'ni sustituir las pestañas con PUT')
  ok((await upd(marta, { runs: [{ ...cerrada[0], rendimiento: 1 }], activeRunId: 'r1' })).status === 403, 'otra persona tampoco (403)')
  ok((await ada.api('DELETE', `/paginas/${P}`)).status === 409, 'la página no se puede borrar del todo (puede ir a la Papelera)')
  await ada.api('POST', `/paginas/${P}/papelera`, {}, { expect: 200 })
  await ada.api('POST', `/paginas/${P}/restaurar`, {}, { expect: 200 })
  ok(true, 'mandarla a la Papelera y sacarla sí se puede')
  const v1 = (await ada.api('GET', `/paginas/${P}/historial`)).body.find(e => e.cambios.some(x => x.k === 'creada'))
  ok((await ada.api('POST', `/paginas/${P}/historial/${v1.n}/restaurar`, {})).status === 409, '«Volver a una versión» de antes del cierre: 409')

  // Las demás ejecuciones de la pestaña sí se pueden cambiar
  const r2 = await upd(ada, { runs: [cerrada[0], { ...cerrada[1], rendimiento: 60 }], activeRunId: 'r2' })
  ok(r2.status === 200, 'la otra ejecución (abierta) de la misma pestaña sí se cambia')
  // Y no se puede «cerrar» por la puerta de atrás
  ok((await upd(ada, { runs: [cerrada[0], { ...cerrada[1], rendimiento: 60, cierre: { hash: 'b'.repeat(64) } }], activeRunId: 'r2' })).status === 409, 'cerrar sin «Cerrar y firmar» (cierre a mano): 409')

  await ada.api('POST', `/paginas/${P}/ejecuciones/r1/reabrir`, { motivo: '' }, { expect: 400 })
  ok(true, 'reabrir sin motivo: 400')
  await marta.api('POST', `/paginas/${P}/ejecuciones/r1/reabrir`, { motivo: 'por si acaso' }, { expect: 403 })
  ok(true, 'otra persona no puede reabrir (403)')
  const pg2 = (await ada.api('POST', `/paginas/${P}/ejecuciones/r1/reabrir`, { motivo: 'Error al pesar el producto' }, { expect: 200 })).body
  const rr = runsDe(pg2)[0]
  ok(!rr.cierre && rr.reaperturas?.length === 1 && rr.reaperturas[0].motivo === 'Error al pesar el producto' && rr.reaperturas[0].cierre?.hash === c.hash, 'reabrir guarda el motivo y el cierre anterior')
  const h = (await ada.api('GET', `/paginas/${P}/historial`)).body
  ok(h.some(e => e.cambios.some(x => x.k === 'reapertura' && x.motivo === 'Error al pesar el producto')) && h.some(e => e.cambios.some(x => x.k === 'cierre' && x.batch === 'SV-003')), 'el cierre y la reapertura (con motivo) están en el historial')
  ok((await upd(ada, { runs: [{ ...rr, rendimiento: 88 }, { ...cerrada[1], rendimiento: 60 }], activeRunId: 'r1' })).status === 200, 'reabierta, ya se puede cambiar')

  // Usar como base no se lleva el cierre
  await ada.api('POST', `/paginas/${P}/ejecuciones/r1/cerrar`, {}, { expect: 200 })
  const copia = (await marta.api('POST', `/paginas/${P}/base`, { partes: { esquema: true, condiciones: true } }, { expect: 201 })).body
  const pc = (await marta.api('GET', `/paginas/${copia.id}`)).body
  ok(pc.tabs.every(t => (t.data?.runs || []).every(r => !r.cierre && !r.reaperturas)), '«Usar como base» no copia el cierre ni las reaperturas')

  console.log(`\nOK (${ok.total()} comprobaciones)`)
} finally {
  await srv.parar()
  limpiar(carpeta.tmp, KEEP)
}
