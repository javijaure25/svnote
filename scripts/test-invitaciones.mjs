#!/usr/bin/env node
/**
 * Prueba de las invitaciones. Carpeta de datos TEMPORAL.
 *   node scripts/test-invitaciones.mjs [--dejar]
 */
import fs from 'node:fs'
import path from 'node:path'
import { contador, carpetaTemporal, arrancarServidor, limpiar, invitarYEntrar } from './lib/servidor-prueba.mjs'

const ok = contador()
const KEEP = process.argv.includes('--dejar')
const carpeta = carpetaTemporal()
const { datos } = carpeta
const leerInv = () => JSON.parse(fs.readFileSync(path.join(datos, 'invitaciones.json'), 'utf8'))

let srv = await arrancarServidor(carpeta)
try {
  const admin = srv.cliente()
  await admin.api('POST', '/auth/primer-admin', { email: 'ada.lovelace@example.org', password: 'example-pass-ada', full_name: 'Ada' }, { expect: 200 })

  let r = await admin.api('POST', '/invitaciones', { email: 'Marta@Lab.es', role: 'member' }, { expect: 201 })
  const inv = r.body
  ok(inv.token && inv.email === 'marta@lab.es' && inv.role === 'member' && inv.estado === 'pendiente', 'el admin invita (email y rol) y recibe el token')
  const dias = (Date.parse(inv.caduca) - Date.now()) / 864e5
  // margen: los relojes del servidor y de la prueba no son exactamente el mismo instante
  ok(dias > 6.9 && dias <= 7.01, 'caduca en 7 días')
  const enDisco = fs.readFileSync(path.join(datos, 'invitaciones.json'), 'utf8')
  ok(!enDisco.includes(inv.token) && leerInv().invitaciones[0].token_sha256, 'en datos/invitaciones.json solo está el hash del token')
  await admin.api('POST', '/invitaciones', { email: 'marta@lab.es', role: 'guest' }, { expect: 409 })
  ok(true, 'no se repite una invitación pendiente al mismo email (409)')
  await admin.api('POST', '/invitaciones', { email: 'ada.lovelace@example.org' }, { expect: 409 })
  ok(true, 'no se invita a quien ya es usuario (409)')
  await admin.api('POST', '/invitaciones', { email: 'no-es-un-email' }, { expect: 400 })
  ok(true, 'email no válido (400)')
  r = await admin.api('GET', '/red', undefined, { expect: 200 })
  ok(r.body.modoRed === false && Array.isArray(r.body.ips), 'GET /red: modo red desactivado (solo este PC) y las IP locales')

  const anon = srv.cliente()
  r = await anon.api('GET', `/invitacion/${inv.token}`, undefined, { expect: 200 })
  ok(r.body.email === 'marta@lab.es' && r.body.laboratorio, 'la página de invitación sabe el email y el laboratorio (sin sesión)')
  await anon.api('GET', '/invitacion/token-inventado', undefined, { expect: 404 })
  ok(true, 'token inventado: 404')

  await anon.api('POST', `/invitacion/${inv.token}/aceptar`, { nombre: 'Marta', password: 'corta', password2: 'corta' }, { expect: 400 })
  ok(true, 'contraseña de menos de 10 caracteres: 400')
  await anon.api('POST', `/invitacion/${inv.token}/aceptar`, { nombre: 'Marta', password: 'contraseña-1', password2: 'contraseña-2' }, { expect: 400 })
  ok(true, 'las dos contraseñas no coinciden: 400')
  await anon.api('POST', `/invitacion/${inv.token}/aceptar`, { nombre: '  ', password: 'contraseña-larga', password2: 'contraseña-larga' }, { expect: 400 })
  ok(true, 'sin nombre: 400')
  r = await anon.api('POST', `/invitacion/${inv.token}/aceptar`, { nombre: 'Marta Fernández', password: 'contraseña-larga', password2: 'contraseña-larga' }, { expect: 200 })
  const yo = await anon.yo()
  ok(yo?.email === 'marta@lab.es' && yo.role === 'member' && yo.full_name === 'Marta Fernández', 'al terminar entra directamente, con su nombre y su rol')
  await srv.cliente().api('POST', `/invitacion/${inv.token}/aceptar`, { nombre: 'Otra', password: 'contraseña-larga', password2: 'contraseña-larga' }, { expect: 404 })
  ok(true, 'un solo uso: el mismo enlace ya no vale')
  ok(leerInv().invitaciones[0].usada?.usuario === yo.id, 'queda anotada como usada (por quién)')
  await anon.api('POST', '/invitaciones', { email: 'x@lab.es' }, { expect: 403 })
  ok(true, 'un miembro no puede invitar (403)')

  const inv2 = (await admin.api('POST', '/invitaciones', { email: 'pedro@lab.es', role: 'guest' }, { expect: 201 })).body
  const re = (await admin.api('POST', `/invitaciones/${inv2.id}/reenviar`, {}, { expect: 200 })).body
  ok(re.token !== inv2.token && re.reenvios === 1, 'reenviar: enlace nuevo')
  await srv.cliente().api('GET', `/invitacion/${inv2.token}`, undefined, { expect: 404 })
  ok(true, 'reenviar: el enlace anterior deja de valer')
  await srv.cliente().api('GET', `/invitacion/${re.token}`, undefined, { expect: 200 })
  ok(true, 'reenviar: el nuevo sí vale')
  const inv3 = (await admin.api('POST', '/invitaciones', { email: 'luis@lab.es', role: 'member' }, { expect: 201 })).body
  r = await admin.api('GET', '/invitaciones', undefined, { expect: 200 })
  ok(r.body.length === 2 && r.body.every(i => !i.token && !i.token_sha256), 'lista de pendientes (sin tokens)')
  await admin.api('DELETE', `/invitaciones/${inv3.id}`, undefined, { expect: 200 })
  await srv.cliente().api('GET', `/invitacion/${inv3.token}`, undefined, { expect: 410 })
  ok(true, 'anular: el enlace ya no vale (410)')
  r = await admin.api('GET', '/invitaciones', undefined, { expect: 200 })
  ok(r.body.length === 1 && leerInv().invitaciones.some(i => i.id === inv3.id && i.anulada), 'anulada: sale de pendientes pero no se borra')

  const pedro = srv.cliente()
  await pedro.api('POST', `/invitacion/${re.token}/aceptar`, { nombre: 'Pedro', password: 'contraseña-larga', password2: 'contraseña-larga' }, { expect: 200 })
  ok((await pedro.yo()).role === 'guest', 'la invitación de invitado crea un invitado')

  await srv.cliente().api('POST', '/auth/registro', { email: 'libre@lab.es', password: 'contraseña-larga' }, { expect: 403 })
  ok(true, 'ya no hay registro libre (403): solo con invitación')

  const inv4 = (await admin.api('POST', '/invitaciones', { email: 'ana@lab.es' }, { expect: 201 })).body
  await srv.parar()
  const j = leerInv()
  j.invitaciones.find(i => i.id === inv4.id).caduca = new Date(Date.now() - 1000).toISOString()
  fs.writeFileSync(path.join(datos, 'invitaciones.json'), JSON.stringify(j))
  srv = await arrancarServidor(carpeta)
  await srv.cliente().api('GET', `/invitacion/${inv4.token}`, undefined, { expect: 410 })
  ok(true, 'invitación caducada: 410')
  const admin2 = srv.cliente()
  await admin2.api('POST', '/auth/entrar', { email: 'ada.lovelace@example.org', password: 'example-pass-ada' }, { expect: 200 })
  const re4 = (await admin2.api('POST', `/invitaciones/${inv4.id}/reenviar`, {}, { expect: 200 })).body
  await srv.cliente().api('GET', `/invitacion/${re4.token}`, undefined, { expect: 200 })
  ok(true, 'una caducada se puede reenviar')

  const c = await invitarYEntrar(srv, admin2, { email: 'eva@lab.es', nombre: 'Eva' })
  ok(c.id, 'ayuda de las pruebas: invitar y entrar')

  console.log(`\nOK (${ok.total()} comprobaciones)`)
} finally {
  await srv.parar()
  limpiar(carpeta.tmp, KEEP)
}
