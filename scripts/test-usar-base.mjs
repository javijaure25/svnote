#!/usr/bin/env node
/**
 * Prueba de «Usar como base». Carpeta de datos TEMPORAL.
 *   node scripts/test-usar-base.mjs [--dejar]
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { contador, carpetaTemporal, arrancarServidor, limpiar, invitarYEntrar } from './lib/servidor-prueba.mjs'
import { paginaEjemplo, ID_REACCION, ID_PROYECTO } from './lib/ejemplos.mjs'

const ok = contador()
const KEEP = process.argv.includes('--dejar')
const carpeta = carpetaTemporal()
const { datos } = carpeta
const leer = (id) => JSON.parse(fs.readFileSync(path.join(datos, 'paginas', `${id}.svnote.json`), 'utf8'))

const ADA = crypto.randomUUID(), MARTA = crypto.randomUUID(), PROY_ADA = crypto.randomUUID()
fs.writeFileSync(path.join(datos, 'usuarios.json'), JSON.stringify({
  formato: 'svnote-usuarios', version: 1, usuarios: [
    { id: ADA, email: 'ada.lovelace@example.org', role: 'admin', created_at: '2026-01-01T00:00:00Z', perfil: { full_name: 'Ada', batch_prefix: 'ADA', next_batch_number: 4 } },
    { id: MARTA, email: 'marta@lab.es', role: 'member', created_at: '2026-02-01T00:00:00Z', perfil: { full_name: 'Marta', batch_prefix: 'MFG', next_batch_number: 3, language: 'en' } },
  ],
}))
fs.mkdirSync(path.join(datos, 'paginas'))
const escribir = (p) => fs.writeFileSync(path.join(datos, 'paginas', `${p.id}.svnote.json`), JSON.stringify(p))
escribir({ ...paginaEjemplo({ autor: MARTA, parent_id: ID_PROYECTO }) })
escribir({ formato: 'svnote-pagina', version: 1, id: ID_PROYECTO, user_id: MARTA, autor: MARTA, title: 'Proyecto de Marta', parent_id: null, tabs: [] })
escribir({ formato: 'svnote-pagina', version: 1, id: PROY_ADA, user_id: ADA, autor: ADA, title: 'Proyecto de Ada', parent_id: null, tabs: [] })
fs.mkdirSync(path.join(datos, 'adjuntos', ID_REACCION), { recursive: true })
fs.writeFileSync(path.join(datos, 'adjuntos', ID_REACCION, '1H.jdx'), '##TITLE=1H')
fs.writeFileSync(path.join(datos, 'adjuntos', ID_REACCION, 'tlc.png'), 'PNG')

const srv = await arrancarServidor(carpeta)
try {
  const ada = srv.cliente(), marta = srv.cliente()
  await ada.api('POST', '/auth/entrar', { email: 'ada.lovelace@example.org', password: 'example-pass-ada' }, { expect: 200 })
  await marta.api('POST', '/auth/entrar', { email: 'marta@lab.es', password: 'secreta-marta' }, { expect: 200 })
  const antes = fs.readFileSync(path.join(datos, 'paginas', `${ID_REACCION}.svnote.json`), 'utf8')

  let r = await ada.api('POST', `/paginas/${ID_REACCION}/base`, { proyecto: PROY_ADA }, { expect: 201 })
  const A = leer(r.body.id)
  ok(A.autor === ADA && A.user_id === ADA && A.parent_id === PROY_ADA, 'página nueva de Ada, en su proyecto')
  ok(A.batch_id === 'ADA-004' && r.body.next_batch_number === 5, 'batch nuevo con el prefijo y el contador de Ada (no MFG)')
  ok(A.basada_en?.id === ID_REACCION && A.basada_en.batch === 'MFG-001' && A.basada_en.nombre === 'Marta', 'guarda de dónde viene (enlace a la original)')
  const notas = A.tabs.find(t => t.tab_type === 'notes')
  ok(notas.data.text.startsWith('Basada en MFG-001 de Marta') && notas.data.text.includes('Repetir con K₃PO₄.'), 'nota «Basada en MFG-001 de Marta» delante de las notas copiadas')
  const rd = A.tabs.find(t => t.tab_type === 'reaction-data').data
  ok(rd.runs.length === 1 && rd.runs[0].batch === 'ADA-004' && rd.runs[0].rendimiento === null, 'una sola ejecución, con el batch nuevo y sin resultado')
  ok(rd.runs[0].tabla.rows.length === 3 && rd.runs[0].tabla.rows.find(x => x.role === 'producto').obtained === '', 'tabla de estequiometría copiada (sin lo obtenido)')
  ok(rd.runs[0].condiciones.temp === '80' && rd.runs[0].condiciones.extras[0].value === 'N₂', 'condiciones copiadas (de la ejecución activa)')
  ok(A.canvas?.molfile === '$RXN\n', 'esquema copiado')
  ok(A.tabs.some(t => t.tab_type === 'procedure'), 'procedimiento copiado')
  ok(!A.tabs.some(t => t.tab_type === 'characterization'), 'caracterización: no, salvo que se marque')
  ok(!A.tabs.some(t => ['rmn', 'images'].includes(t.tab_type)) && !fs.existsSync(path.join(datos, 'adjuntos', A.id)), 'adjuntos: no se copian salvo que se marque')
  ok(fs.readFileSync(path.join(datos, 'paginas', `${ID_REACCION}.svnote.json`), 'utf8') === antes, 'la original no cambia')

  r = await ada.api('POST', `/paginas/${ID_REACCION}/base`, { proyecto: PROY_ADA, caracterizacion: true, adjuntos: true }, { expect: 201 })
  const B = leer(r.body.id)
  ok(B.batch_id === 'ADA-005', 'el contador sigue (nunca repite)')
  ok(B.tabs.some(t => t.tab_type === 'characterization' && t.data.fields.rf === '0.35'), 'caracterización copiada si se marca')
  const rmn = B.tabs.find(t => t.tab_type === 'rmn')
  ok(rmn && rmn.data.files[0].path === `adjuntos/${B.id}/1H.jdx` && rmn.data.files[0].dataUrl === `/api/adjuntos/${B.id}/1H.jdx`, 'adjuntos: rutas a la carpeta de la página nueva')
  ok(fs.readFileSync(path.join(datos, 'adjuntos', B.id, '1H.jdx'), 'utf8') === '##TITLE=1H' && fs.existsSync(path.join(datos, 'adjuntos', ID_REACCION, '1H.jdx')), 'archivos copiados (y la original los conserva)')
  await ada.api('GET', `/adjuntos/${B.id}/tlc.png`, undefined, { expect: 200 })
  ok(true, 'el adjunto copiado se abre')

  r = await ada.api('POST', `/paginas/${ID_REACCION}/base`, { esquema: false, procedimiento: false, notas: false }, { expect: 201 })
  const C = leer(r.body.id)
  const rc = C.tabs.find(t => t.tab_type === 'reaction-data').data.runs[0]
  ok(C.canvas === null && rc.tabla.rows.length === 0 && rc.condiciones.temp === '80', 'sin esquema: solo condiciones')
  ok(C.parent_id === null && !C.tabs.some(t => t.tab_type === 'procedure'), 'sin proyecto → en la raíz; sin procedimiento')
  ok(C.tabs.find(t => t.tab_type === 'notes').data.text === 'Basada en MFG-001 de Marta', 'la nota «Basada en…» va siempre, aunque no se copien las notas')

  r = await marta.api('POST', `/paginas/${ID_REACCION}/base`, { proyecto: ID_PROYECTO }, { expect: 201 })
  const D = leer(r.body.id)
  ok(D.autor === MARTA && D.batch_id === 'MFG-003', 'también sobre una página propia, con su prefijo')
  ok(D.tabs.find(t => t.tab_type === 'notes').data.text.startsWith('Based on MFG-001 by Marta'), 'la nota en el idioma de quien la crea')

  await ada.api('POST', `/paginas/${ID_REACCION}/base`, { proyecto: ID_PROYECTO }, { expect: 403 })
  ok(true, 'no se puede crear en un proyecto ajeno (403)')
  await ada.api('POST', `/paginas/${crypto.randomUUID()}/base`, {}, { expect: 404 })
  ok(true, 'página que no existe (404)')
  const ines = await invitarYEntrar(srv, ada, { email: 'ines@lab.es', role: 'guest', nombre: 'Inés' })
  await ines.api('POST', `/paginas/${ID_REACCION}/base`, {}, { expect: 403 })
  ok(true, 'un invitado no puede usar como base (403)')

  console.log(`\nOK (${ok.total()} comprobaciones)`)
} finally {
  await srv.parar()
  limpiar(carpeta.tmp, KEEP)
}
