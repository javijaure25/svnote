#!/usr/bin/env node
/**
 * Prueba de los comentarios. Carpeta de datos TEMPORAL.
 *   node scripts/test-comentarios.mjs [--dejar]
 */
import fs from 'node:fs'
import path from 'node:path'
import { contador, carpetaTemporal, arrancarServidor, limpiar, invitarYEntrar } from './lib/servidor-prueba.mjs'

const ok = contador()
const KEEP = process.argv.includes('--dejar')
const carpeta = carpetaTemporal()
const { datos } = carpeta

const srv = await arrancarServidor(carpeta)
try {
  const ada = srv.cliente()
  await ada.api('POST', '/auth/primer-admin', { email: 'ada.lovelace@example.org', password: 'example-pass-ada', full_name: 'Ada' }, { expect: 200 })
  const marta = await invitarYEntrar(srv, ada, { email: 'marta@lab.es', nombre: 'Marta' })
  const ines = await invitarYEntrar(srv, ada, { email: 'ines@lab.es', nombre: 'Inés', role: 'guest' })
  const luis = await invitarYEntrar(srv, ada, { email: 'luis@lab.es', nombre: 'Luis' })

  const P = (await marta.db({ table: 'pages', op: 'insert', values: { title: 'Suzuki de Marta' }, returning: true })).data[0].id
  const url = `/paginas/${P}/comentarios`
  const histAntes = (await marta.api('GET', `/paginas/${P}/historial`)).body.length

  ok((await marta.api('GET', url, undefined, { expect: 200 })).body.length === 0, 'una página sin comentarios: lista vacía')
  const c1 = (await ada.api('POST', url, { texto: '¿Probaste con K3PO4?' }, { expect: 201 })).body
  ok(c1.id && c1.nombre === 'Ada' && c1.texto === '¿Probaste con K3PO4?' && /^\d{4}-/.test(c1.fecha), 'el admin comenta en una página ajena: autor, fecha y texto')
  const c2 = (await ines.api('POST', url, { texto: 'Me sirve para mi TFG, gracias' }, { expect: 201 })).body
  ok(c2.nombre === 'Inés', 'un invitado también puede comentar')
  await ines.api('POST', '/db', { table: 'pages', op: 'update', values: { title: 'X' }, filters: [{ col: 'id', op: 'eq', val: P }] }, { expect: 403 })
  ok(true, '…pero sigue sin poder editar nada (403)')
  const c3 = (await marta.api('POST', url, { texto: 'Sí, da 85 %' }, { expect: 201 })).body
  const c4 = (await luis.api('POST', url, { texto: 'Ojo con la humedad' }, { expect: 201 })).body

  let lista = (await luis.api('GET', url)).body
  ok(lista.length === 4 && lista.map(c => c.id).join() === [c1, c2, c3, c4].map(c => c.id).join(), 'todos ven todos, en orden de llegada')
  ok((await marta.api('GET', '/paginas?alcance=lab')).body.find(p => p.id === P).comentarios === 4, 'el contador sale en las cabeceras de las páginas')

  await marta.api('POST', url, { texto: '   ' }, { expect: 400 })
  await marta.api('POST', url, { texto: 'x'.repeat(5001) }, { expect: 400 })
  ok(true, 'vacío o demasiado largo: 400')

  // Editar: solo el suyo
  const e = (await ines.api('PATCH', `${url}/${c2.id}`, { texto: 'Me sirve para mi TFG. ¡Gracias!' }, { expect: 200 })).body
  ok(e.texto === 'Me sirve para mi TFG. ¡Gracias!' && e.editado, 'cada uno edita el suyo (queda marcado como editado)')
  await marta.api('PATCH', `${url}/${c2.id}`, { texto: 'hackeado' }, { expect: 403 })
  await ada.api('PATCH', `${url}/${c2.id}`, { texto: 'hackeado' }, { expect: 403 })
  ok(true, 'nadie edita el de otro, ni siquiera la autora de la página ni el admin (403)')

  // Borrar: el suyo; el admin, cualquiera
  await luis.api('DELETE', `${url}/${c3.id}`, undefined, { expect: 403 })
  ok(true, 'un miembro no borra el comentario de otro (403)')
  await luis.api('DELETE', `${url}/${c4.id}`, undefined, { expect: 200 })
  ok(true, 'cada uno borra el suyo')
  await ada.api('DELETE', `${url}/${c2.id}`, undefined, { expect: 200 })
  ok(true, 'el admin borra cualquiera')
  lista = (await marta.api('GET', url)).body
  ok(lista.length === 2 && !lista.some(c => c.id === c4.id || c.id === c2.id), 'los borrados ya no salen')
  await luis.api('PATCH', `${url}/${c4.id}`, { texto: 'otra vez' }, { expect: 404 })
  ok(true, 'un comentario borrado no se puede editar (404)')

  // Dónde y cómo se guardan
  const f = JSON.parse(fs.readFileSync(path.join(datos, 'comentarios', `${P}.json`), 'utf8'))
  ok(f.comentarios.length === 4 && f.comentarios.filter(c => c.borrado).length === 2, 'datos/comentarios/<id>.json: borrar los marca, no los elimina del archivo')
  ok((await marta.api('GET', `/paginas/${P}/historial`)).body.length === histAntes, 'comentar no cuenta como cambio de la página (historial intacto)')
  ok(!JSON.parse(fs.readFileSync(path.join(datos, 'paginas', `${P}.svnote.json`), 'utf8')).comentarios, 'y la página no se toca')

  // Página que no existe; tras reiniciar siguen ahí
  await marta.api('POST', '/paginas/no-existe/comentarios', { texto: 'hola' }, { expect: 404 })
  ok(true, 'comentar en una página que no existe: 404')

  console.log(`\nOK (${ok.total()} comprobaciones)`)
} finally {
  await srv.parar()
  limpiar(carpeta.tmp, KEEP)
}
