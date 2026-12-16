#!/usr/bin/env node
/**
 * Prueba del historial de cambios. Carpeta de datos TEMPORAL.
 * La ventana de agrupar se acorta a 600 ms (en la app son 5 minutos).
 *   node scripts/test-historial.mjs [--dejar]
 */
import fs from 'node:fs'
import path from 'node:path'
import { contador, carpetaTemporal, arrancarServidor, limpiar, invitarYEntrar } from './lib/servidor-prueba.mjs'

const ok = contador()
const KEEP = process.argv.includes('--dejar')
const carpeta = carpetaTemporal()
const { datos } = carpeta
const GRUPO = 600
const esperar = (ms) => new Promise(r => setTimeout(r, ms))

const srv = await arrancarServidor(carpeta, { env: { SVNOTE_HISTORIAL_AGRUPAR_MS: String(GRUPO) } })
try {
  const ada = srv.cliente()
  await ada.api('POST', '/auth/primer-admin', { email: 'ada.lovelace@example.org', password: 'example-pass-ada', full_name: 'Ada' }, { expect: 200 })
  const marta = await invitarYEntrar(srv, ada, { email: 'marta@lab.es', nombre: 'Marta' })

  const runs = (y) => ({ runs: [{ id: 'r1', batch: 'SV-003', fecha: '2026-12-01', rendimiento: y, tabla: { rows: [] }, condiciones: { temp: '80' } }], activeRunId: 'r1' })
  const P = (await ada.db({ table: 'pages', op: 'insert', values: { title: 'Suzuki' }, returning: true })).data[0].id
  const T = (await ada.db({ table: 'tabs_data', op: 'insert', values: { page_id: P, tab_type: 'reaction-data', frag_idx: -1, data: runs(77) }, returning: true })).data[0].id
  const setY = (y) => ada.db({ table: 'tabs_data', op: 'update', values: { data: runs(y) }, filters: [{ col: 'id', op: 'eq', val: T }] })

  let h = (await ada.api('GET', `/paginas/${P}/historial`, undefined, { expect: 200 })).body
  ok(h.length === 1 && h[0].cambios[0].k === 'creada' && h[0].nombre === 'Ada', 'crear la página queda anotado (con quién)')

  await esperar(GRUPO + 100)
  await setY(91)
  h = (await ada.api('GET', `/paginas/${P}/historial`)).body
  const c = h[1]?.cambios.find(x => x.k === 'rendimiento')
  ok(h.length === 2 && c?.batch === 'SV-003' && c.antes === 77 && c.despues === 91, 'cambio de rendimiento: qué, de cuánto a cuánto y en qué batch')

  // Muchos cambios seguidos → una sola entrada (se agrupan)
  for (let y = 92; y <= 95; y++) await setY(y)
  await ada.db({ table: 'pages', op: 'update', values: { title: 'Suzuki 2' }, filters: [{ col: 'id', op: 'eq', val: P }] })
  h = (await ada.api('GET', `/paginas/${P}/historial`)).body
  const rend = h[1].cambios.find(x => x.k === 'rendimiento')
  ok(h.length === 2 && rend.antes === 77 && rend.despues === 95 && h[1].cambios.some(x => x.k === 'title' && x.despues === 'Suzuki 2'), 'cambios seguidos se agrupan (77 → 95 y el título, en la misma entrada)')

  const file = path.join(datos, 'historial', `${P}.jsonl`)
  const lineas = fs.readFileSync(file, 'utf8').trim().split('\n').map(l => JSON.parse(l))
  ok(lineas.length === 2 && lineas.every(e => e.fecha && 'usuario' in e && Array.isArray(e.cambios) && e.antes), 'datos/historial/<id>.jsonl: una línea JSON por entrada (fecha, usuario, cambios, valor anterior)')
  ok(lineas[1].antes[`t:${T}`].data.runs[0].rendimiento === 77, 'guarda el valor anterior (de antes del primer cambio del grupo)')

  // Ver una versión
  const v1 = (await marta.api('GET', `/paginas/${P}/historial/1`, undefined, { expect: 200 })).body
  ok(v1.title === 'Suzuki' && v1.tabs[0].data.runs[0].rendimiento === 77, '«Ver esta versión»: la página como estaba tras el cambio 1')
  const v2 = (await ada.api('GET', `/paginas/${P}/historial/2`)).body
  ok(v2.title === 'Suzuki 2' && v2.tabs[0].data.runs[0].rendimiento === 95, 'la última versión es la actual')
  await ada.api('GET', `/paginas/${P}/historial/9`, undefined, { expect: 404 })
  ok(true, 'versión que no existe: 404')

  // Páginas ajenas: el historial se ve, pero no se puede volver atrás
  ok((await marta.api('GET', `/paginas/${P}/historial`, undefined, { expect: 200 })).body.length === 2, 'las páginas ajenas muestran su historial (solo lectura)')
  await marta.api('POST', `/paginas/${P}/historial/1/restaurar`, {}, { expect: 403 })
  ok(true, 'otra persona no puede volver a una versión (403)')

  // Volver a una versión
  await esperar(GRUPO + 100)
  const r = (await ada.api('POST', `/paginas/${P}/historial/1/restaurar`, {}, { expect: 200 })).body
  ok(r.title === 'Suzuki' && r.tabs[0].data.runs[0].rendimiento === 77, '«Volver a esta versión» deja la página como estaba')
  const enDisco = JSON.parse(fs.readFileSync(path.join(datos, 'paginas', `${P}.svnote.json`), 'utf8'))
  ok(enDisco.tabs[0].data.runs[0].rendimiento === 77, 'y queda guardada en disco')
  h = (await ada.api('GET', `/paginas/${P}/historial`)).body
  ok(h.length === 3 && h[2].restaura === 1 && h[2].cambios[0].k === 'restaurada_version' && h[2].cambios.some(x => x.k === 'rendimiento' && x.antes === 95 && x.despues === 77), 'volver atrás también queda registrado')
  // …y se puede deshacer volviendo a la 2
  await ada.api('POST', `/paginas/${P}/historial/2/restaurar`, {}, { expect: 200 })
  ok((await ada.api('GET', `/paginas/${P}`)).body.tabs[0].data.runs[0].rendimiento === 95, 'y se puede deshacer (volver a la 2)')

  // Otras partes: papelera y pestaña nueva
  await esperar(GRUPO + 100)
  await ada.api('POST', `/paginas/${P}/papelera`, {}, { expect: 200 })
  h = (await ada.api('GET', `/paginas/${P}/historial`)).body
  ok(h.at(-1).cambios.some(x => x.k === 'papelera'), 'mandar a la papelera queda anotado')

  console.log(`\nOK (${ok.total()} comprobaciones)`)
} finally {
  await srv.parar()
  limpiar(carpeta.tmp, KEEP)
}
