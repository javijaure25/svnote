#!/usr/bin/env node
/**
 * Prueba del proyecto de demo convertido en páginas reales.
 * Carpeta de datos TEMPORAL (datos de prueba): nunca toca datos/.
 *   node scripts/test-demo.mjs [--dejar]
 */
import fs from 'node:fs'
import path from 'node:path'
import { contador, carpetaTemporal, arrancarServidor, limpiar, invitarYEntrar } from './lib/servidor-prueba.mjs'

const ok = contador()
const KEEP = process.argv.includes('--dejar')
const carpeta = carpetaTemporal('svnote-demo-')
const { datos } = carpeta
const leerLab = () => JSON.parse(fs.readFileSync(path.join(datos, 'laboratorio.json'), 'utf8'))
const paginasEnDisco = () => fs.readdirSync(path.join(datos, 'paginas')).filter(f => f.endsWith('.svnote.json'))
  .map(f => JSON.parse(fs.readFileSync(path.join(datos, 'paginas', f), 'utf8')))
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

let adaId, martaId, proyecto, pagina
let srv = await arrancarServidor(carpeta)
try {
  const ada = srv.cliente()
  await ada.api('POST', '/auth/primer-admin', { email: 'ada.lovelace@example.org', password: 'example-pass-ada', full_name: 'Ada Lovelace' }, { expect: 200 })
  adaId = (await ada.yo()).id
  const marta = await invitarYEntrar(srv, ada, { email: 'marta@lab.es', nombre: 'Marta Ruiz' })
  martaId = marta.id
  const invitado = await invitarYEntrar(srv, ada, { email: 'ana@fuera.es', nombre: 'Ana', role: 'guest' })

  const r1 = (await ada.api('POST', '/demo/convertir', {}, { expect: 200 })).body
  ok(r1.convertida === true && uuid.test(r1.proyecto) && r1.paginas.length === 2, 'la primera vez se convierte: proyecto y página con ids nuevos (UUID)')
  proyecto = r1.proyecto
  pagina = r1.paginas.find(id => id !== proyecto)
  const r2 = (await ada.api('POST', '/demo/convertir', {}, { expect: 200 })).body
  ok(r2.convertida === false && r2.motivo === 'ya-hecha' && r2.proyecto === proyecto, 'la segunda vez (misma sesión) no se repite')
  const [a, b] = await Promise.all([marta.api('POST', '/demo/convertir', {}), marta.api('POST', '/demo/convertir', {})])
  ok([a.body, b.body].filter(r => r.convertida).length === 1, 'dos peticiones a la vez: se convierte una sola')
  ok((await invitado.api('POST', '/demo/convertir', {})).body.convertida === false, 'un invitado no recibe copia')

  const lab = leerLab()
  ok(lab.demo_convertida?.[adaId]?.proyecto === proyecto && lab.demo_convertida[adaId].fecha, 'laboratorio.json apunta que ya se hizo (fecha y proyecto)')

  const pg = (await ada.api('GET', `/paginas/${pagina}`, undefined, { expect: 200 })).body
  ok(pg.autor === adaId && pg.user_id === adaId && pg.parent_id === proyecto, 'autor = el usuario que ha entrado, dentro del proyecto')
  ok(pg.title.includes('morfolina') && pg.canvas?.molfile?.startsWith('$RXN'), 'título y esquema de reacción copiados')
  ok(/^AL-\d{3}$/.test(pg.batch_id || ''), `batch nuevo con su prefijo (${pg.batch_id})`)
  const tipos = pg.tabs.map(t => `${t.frag_idx}:${t.tab_type}`).sort()
  ok(['-1:notes', '-1:reaction-data', '-1:scope', '2:biblio', '2:characterization', '2:hplc', '2:rmn'].every(x => tipos.includes(x)), 'todas las pestañas: ejecuciones, scope, notas, caracterización, RMN, HPLC y bibliografía')
  const rxn = pg.tabs.find(t => t.tab_type === 'reaction-data').data
  ok(Array.isArray(rxn.runs) && rxn.runs.length === 3 && rxn.runs[0].batch === pg.batch_id && !rxn.entries, 'la reacción ya va en ejecuciones (3), la primera con el batch de la página')
  ok(pg.tabs.find(t => t.tab_type === 'scope').data.entries?.length === 20, 'el scope trae sus 20 filas')
  ok(pg.tabs.find(t => t.tab_type === 'characterization').data.fields, 'caracterización copiada')

  // En la página convertida se pueden crear notas y guardar
  const N = (await ada.db({ table: 'tabs_data', op: 'insert', values: { page_id: pagina, tab_type: 'notes', frag_idx: 0, data: { text: 'Nota nueva' } }, returning: true })).data[0].id
  ok(uuid.test(N), 'se crea una pestaña de notas nueva en la página convertida')
  const notas = pg.tabs.find(t => t.tab_type === 'notes' && t.frag_idx === -1)
  await ada.db({ table: 'tabs_data', op: 'update', values: { data: { text: 'Editado por Ada' } }, filters: [{ col: 'id', op: 'eq', val: notas.id }] })
  ok(true, 'y se guardan las notas que traía')
  ok((await marta.api('POST', '/db', { table: 'tabs_data', op: 'update', values: { data: { text: 'x' } }, filters: [{ col: 'id', op: 'eq', val: notas.id }] })).status === 403, 'la de otra persona sigue en solo lectura (403)')
} finally {
  await srv.parar()
}

srv = await arrancarServidor(carpeta)
try {
  const ada = srv.cliente()
  await ada.api('POST', '/auth/entrar', { email: 'ada.lovelace@example.org', password: 'example-pass-ada' }, { expect: 200 })
  const r3 = (await ada.api('POST', '/demo/convertir', {}, { expect: 200 })).body
  ok(r3.convertida === false && r3.proyecto === proyecto, 'tras reiniciar el servidor no se vuelve a convertir')
  const enDisco = paginasEnDisco()
  const deAda = enDisco.filter(p => p.origen_demo && p.autor === adaId)
  const deMarta = enDisco.filter(p => p.origen_demo && p.autor === martaId)
  ok(deAda.length === 2 && deMarta.length === 2 && enDisco.length === 4, 'en disco: un proyecto (2 páginas) por persona, sin duplicados')
  const pg = (await ada.api('GET', `/paginas/${pagina}`, undefined, { expect: 200 })).body
  const tabs = pg.tabs.filter(t => !t.deleted_at)
  ok(tabs.some(t => t.tab_type === 'notes' && t.data?.text === 'Nota nueva') && tabs.some(t => t.data?.text === 'Editado por Ada'), 'las notas creadas y guardadas siguen ahí tras reiniciar')

  // Aunque borre el proyecto, no vuelve a aparecer
  await ada.api('POST', `/paginas/${proyecto}/papelera`, {}, { expect: 200 })
  ok((await ada.api('POST', '/demo/convertir', {})).body.convertida === false, 'si lo manda a la papelera, no se vuelve a crear')

  console.log(`\nOK (${ok.total()} comprobaciones)`)
} finally {
  await srv.parar()
  limpiar(carpeta.tmp, KEEP)
}
