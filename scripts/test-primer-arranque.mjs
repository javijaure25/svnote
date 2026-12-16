/**
 * Primer arranque y archivos estropeados (con carpetas temporales; no toca datos/):
 *  1. Carpeta vacía: arranca y crea los archivos (primer arranque de verdad).
 *  2. Cada archivo principal estropeado, uno a uno: el servidor NO arranca, dice qué archivo es,
 *     dónde está, que no se ha tocado nada y de qué copia recuperarlo. El archivo y la carpeta
 *     quedan igual, byte a byte.
 *  3. El primer administrador solo se crea desde el mismo PC (desde otra IP de la red: 403).
 *  4. Nombre de la persona obligatorio; nombre del laboratorio guardado; cambiarlo después (solo admin).
 * Uso: node scripts/test-primer-arranque.mjs
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { contador, carpetaTemporal, arrancarServidor, crearCliente, invitarYEntrar, limpiar } from './lib/servidor-prueba.mjs'
import { PRINCIPALES } from '../server/estropeados.mjs'
import { esPeticionLocal } from '../server/abrir.mjs'

const ok = contador()
const { tmp, datos } = carpetaTemporal('svnote-primer-')
const copias = path.join(tmp, 'datos_copias')

/** Foto de la carpeta: nombre → contenido (para ver que no cambia nada) */
const foto = (dir) => Object.fromEntries(fs.readdirSync(dir, { withFileTypes: true })
  .filter(d => d.isFile()).map(d => [d.name, fs.readFileSync(path.join(dir, d.name)).toString('base64')]))
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b)

/** Arranca y espera que se pare: devuelve lo que escribió */
async function arranqueFallido() {
  try {
    const srv = await arrancarServidor({ tmp, datos })
    await srv.parar()
    return null
  } catch (e) { return e.message }
}

/** Una IP de este PC que no sea 127.0.0.1 (para hacer de «otro ordenador de la red») */
function ipDeRed() {
  for (const lista of Object.values(os.networkInterfaces())) {
    for (const i of lista || []) if (i.family === 'IPv4' && !i.internal) return i.address
  }
  return null
}

try {
  console.log('Primer arranque de verdad (carpeta vacía):')
  let srv = await arrancarServidor({ tmp, datos })
  const anonimo = srv.cliente()
  const salud = (await anonimo.api('GET', '/salud', undefined, { expect: 200 })).body
  ok(salud.needsSetup === true, 'pide crear el administrador')
  ok(salud.desdeEstePC === true, 'sabe que la pantalla está en el mismo PC')

  console.log('Validaciones del primer administrador:')
  let r = await anonimo.api('POST', '/auth/primer-admin', { email: 'ada.lovelace@example.org', password: 'example-pass-ada' })
  ok(r.status === 400 && /nombre/.test(r.body?.error), 'sin nombre de la persona: 400 «Escribe tu nombre.»')
  r = await anonimo.api('POST', '/auth/primer-admin', { email: 'ada.lovelace@example.org', password: 'example-pass-ada', full_name: '   ' })
  ok(r.status === 400, 'nombre en blanco: 400')
  r = await anonimo.api('POST', '/auth/primer-admin', { email: 'ada.lovelace@example.org', password: 'example-pass-ada', full_name: 'Ada', laboratorio: 'x'.repeat(81) })
  ok(r.status === 400 && /largo/.test(r.body?.error), 'nombre de laboratorio de 81 letras: 400')
  ok((await anonimo.api('GET', '/salud')).body.needsSetup === true, 'tras los errores sigue sin haber usuarios')
  await srv.parar()

  console.log('Desde otro ordenador de la red:')
  const ip = ipDeRed()
  const fingido = (dir) => ({ socket: { remoteAddress: dir } })
  ok(esPeticionLocal(fingido('127.0.0.1')) && esPeticionLocal(fingido('::1')) && esPeticionLocal(fingido('::ffff:127.0.0.1')), 'regla: 127.0.0.1 / ::1 cuentan como el mismo PC')
  ok(!esPeticionLocal(fingido('192.168.1.50')) && !esPeticionLocal(fingido('::ffff:10.0.0.7')), 'regla: 192.168.1.50 / 10.0.0.7 son de fuera')
  if (ip) {
    srv = await arrancarServidor({ tmp, datos }, { env: { SVNOTE_HOST: '0.0.0.0' } })
    const deFuera = crearCliente(srv.base.replace('127.0.0.1', ip))
    const s2 = (await deFuera.api('GET', '/salud', undefined, { expect: 200 })).body
    ok(s2.needsSetup === true && s2.desdeEstePC === false, `por la red (${ip}): la pantalla sabe que no está en el mismo PC`)
    r = await deFuera.api('POST', '/auth/primer-admin', { email: 'intruso@red.es', password: 'secreta-intruso', full_name: 'Intruso', laboratorio: 'Mío' })
    ok(r.status === 403 && /ordenador donde está SVNote/.test(r.body?.error), 'por la red: 403 «solo desde el ordenador donde está SVNote»')
    r = await deFuera.api('POST', '/auth/primer-admin', { email: 'intruso@red.es', password: 'secreta-intruso', full_name: 'Intruso' }, { headers: { 'X-SVNote-Lang': 'en' } })
    ok(r.status === 403, 'por la red, pidiendo inglés: también 403')
    ok((await srv.cliente().api('GET', '/salud')).body.needsSetup === true, 'no se ha creado ningún usuario')
    ok(!fs.existsSync(path.join(datos, 'usuarios.json')) || !fs.readFileSync(path.join(datos, 'usuarios.json'), 'utf8').includes('intruso'), 'el intruso no está en usuarios.json')
    await srv.parar()
  } else {
    console.log('  (este PC no tiene IP de red: solo se prueba la regla)')
  }

  console.log('Crear el administrador desde el mismo PC:')
  srv = await arrancarServidor({ tmp, datos })
  const admin = srv.cliente()
  await admin.api('POST', '/auth/primer-admin', { email: 'ada.lovelace@example.org', password: 'example-pass-ada', full_name: '  Ada  Lovelace ', laboratorio: '  Lab  de Síntesis ' }, { expect: 200 })
  ok((await admin.yo()).role === 'admin', 'administrador creado')
  const lab = JSON.parse(fs.readFileSync(path.join(datos, 'laboratorio.json'), 'utf8'))
  ok(lab.nombre === 'Lab de Síntesis', `nombre del laboratorio guardado sin espacios de más («${lab.nombre}»)`)
  r = await srv.cliente().api('POST', '/auth/primer-admin', { email: 'otro@lab.es', password: 'secreta-otro', full_name: 'Otro' })
  ok(r.status === 403, 'un segundo administrador: 403')

  console.log('Cambiar el nombre del laboratorio después:')
  const labs = (await admin.db({ table: 'labs', op: 'select' })).data
  const labId = labs[0].id
  ok(labs.length === 1 && labs[0].name === 'Lab de Síntesis', 'el panel ve el nombre')
  const upd = (c, name, expect) => c.db({ table: 'labs', op: 'update', values: { name }, filters: [{ col: 'id', op: 'eq', val: labId }], returning: true }, expect)
  await upd(admin, 'Grupo de Química Orgánica', 200)
  ok(JSON.parse(fs.readFileSync(path.join(datos, 'laboratorio.json'), 'utf8')).nombre === 'Grupo de Química Orgánica', 'admin lo cambia y queda en laboratorio.json')
  r = await admin.api('POST', '/db', { table: 'labs', op: 'update', values: { name: '   ' }, filters: [{ col: 'id', op: 'eq', val: labId }] })
  ok(r.status === 400, 'nombre vacío: 400')
  r = await admin.api('POST', '/db', { table: 'labs', op: 'update', values: { name: '   ' }, filters: [{ col: 'id', op: 'eq', val: labId }] }, { headers: { 'X-SVNote-Lang': 'en' } })
  ok(r.status === 400 && /lab name/i.test(r.body?.error), `en inglés: «${r.body?.error}»`)
  const miembro = await invitarYEntrar(srv, admin, { email: 'ana@lab.es', nombre: 'Ana' })
  r = await miembro.api('POST', '/db', { table: 'labs', op: 'update', values: { name: 'Hackeado' }, filters: [{ col: 'id', op: 'eq', val: labId }] })
  ok(r.status === 403, 'alguien que no es admin: 403')
  ok(JSON.parse(fs.readFileSync(path.join(datos, 'laboratorio.json'), 'utf8')).nombre === 'Grupo de Química Orgánica', 'el nombre no ha cambiado')

  // Una copia para que el mensaje pueda señalarla
  const copia = (await admin.api('POST', '/copias', {}, { expect: 201 })).body
  await srv.parar()
  const carpetaCopia = path.basename(copia.ruta)
  ok(fs.existsSync(path.join(copias, carpetaCopia, 'usuarios.json')), `copia hecha (${carpetaCopia})`)

  console.log('Cada archivo principal estropeado, uno a uno:')
  for (const nombre of PRINCIPALES) {
    const ruta = path.join(datos, nombre)
    const original = fs.existsSync(ruta) ? fs.readFileSync(ruta) : null
    for (const [como, contenido] of [['JSON cortado', '{"users": [ {"id": "a'], ['vacío', '']]) {
      fs.writeFileSync(ruta, contenido)
      const antes = foto(datos)
      const salida = await arranqueFallido()
      ok(salida !== null, `${nombre} (${como}): el servidor no arranca`)
      ok(salida.includes(nombre) && salida.includes(datos), `${nombre} (${como}): dice qué archivo es y dónde está`)
      ok(salida.includes('No se ha tocado nada') && salida.includes('Nothing has been changed'), `${nombre} (${como}): dice que no se ha tocado nada (castellano e inglés)`)
      const enCopia = fs.existsSync(path.join(copias, carpetaCopia, nombre))
      if (enCopia) ok(salida.includes(path.join(copias, carpetaCopia)), `${nombre} (${como}): señala la copia ${carpetaCopia}`)
      else ok(salida.includes('No hay ninguna copia') && salida.includes(copias), `${nombre} (${como}): no está en la copia y lo dice`)
      ok(igual(foto(datos), antes), `${nombre} (${como}): la carpeta datos queda igual, byte a byte`)
    }
    if (original) fs.writeFileSync(ruta, original)
    else fs.rmSync(ruta)
  }

  console.log('Otros casos:')
  fs.writeFileSync(path.join(datos, 'usuarios.json'), 'null')
  let salida = await arranqueFallido()
  ok(salida?.includes('usuarios.json'), 'usuarios.json con «null»: no arranca')
  console.log('  Así sale el mensaje:\n' + salida.split('\n').filter(l => !l.startsWith('El servidor se cerró')).map(l => '    | ' + l).join('\n'))
  const usuarios = fs.readFileSync(path.join(copias, carpetaCopia, 'usuarios.json'))
  fs.writeFileSync(path.join(datos, 'usuarios.json'), usuarios)
  const guardado = Object.fromEntries(['inventario.json', 'catalogo.json'].map(n => [n, fs.existsSync(path.join(datos, n)) ? fs.readFileSync(path.join(datos, n)) : null]))
  fs.writeFileSync(path.join(datos, 'inventario.json'), '{roto')
  fs.writeFileSync(path.join(datos, 'catalogo.json'), '{roto')
  salida = await arranqueFallido()
  ok(salida?.includes('inventario.json') && salida?.includes('catalogo.json'), 'dos estropeados a la vez: nombra los dos')
  for (const [n, b] of Object.entries(guardado)) b ? fs.writeFileSync(path.join(datos, n), b) : fs.rmSync(path.join(datos, n))

  console.log('Recuperado desde la copia, como dice el mensaje:')
  srv = await arrancarServidor({ tmp, datos })
  const otra = srv.cliente()
  ok((await otra.api('GET', '/salud')).body.needsSetup === false, 'arranca y NO pide crear otro administrador')
  await otra.api('POST', '/auth/entrar', { email: 'ada.lovelace@example.org', password: 'example-pass-ada' }, { expect: 200 })
  ok((await otra.yo()).email === 'ada.lovelace@example.org', 'la cuenta de antes sigue entrando')
  await srv.parar()

  console.log('Un archivo que falta no es un error (se crea, como en el primer arranque):')
  fs.rmSync(path.join(datos, 'ubicaciones.json'), { force: true })
  srv = await arrancarServidor({ tmp, datos })
  ok(true, 'arranca sin ubicaciones.json')
  await srv.parar()

  console.log(`\nOK: ${ok.total()} comprobaciones`)
  limpiar(tmp)
} catch (e) {
  console.error(e.message)
  limpiar(tmp, true)
  process.exit(1)
}
