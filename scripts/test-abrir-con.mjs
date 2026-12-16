#!/usr/bin/env node
/**
 * «Abrir con…», SIN abrir programas de verdad (SVNOTE_ABRIR_SIMULADO=1):
 *   - rechaza peticiones que no vienen del propio ordenador y programas no registrados;
 *   - solo abre adjuntos de datos/ (y una copia, nunca el original); los .zip de RMN se
 *     descomprimen en datos/abiertos/<id>/ y se pasa el «fid»;
 *   - la primera vez con un programa pide confirmación;
 *   - las preferencias se guardan por tipo y por ordenador;
 *   - un archivo cambiado fuera se guarda como adjunto NUEVO (el anterior se queda);
 *   - se puede desactivar; las copias de hace más de 7 días se borran solas.
 *   node scripts/test-abrir-con.mjs [--dejar]
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { contador, carpetaTemporal, arrancarServidor, limpiar, crearCliente } from './lib/servidor-prueba.mjs'
import { makeZip, readZip } from '../server/zip.mjs'

const ok = contador()
const KEEP = process.argv.includes('--dejar')
const c = carpetaTemporal('svnote-abrir-')
const SIM = { SVNOTE_ABRIR_SIMULADO: '1' }
const entrar = async (srv, primera = false) => {
  const cl = srv.cliente()
  if (primera) await cl.api('POST', '/auth/primer-admin', { email: 'ada.lovelace@example.org', password: 'example-pass-ada', full_name: 'Jane Tess Roe' }, { expect: 200 })
  else await cl.api('POST', '/auth/entrar', { email: 'ada.lovelace@example.org', password: 'example-pass-ada' }, { expect: 200 })
  return cl
}

let srv = await arrancarServidor(c, { env: { ...SIM, SVNOTE_ORDENADOR: 'PC-A' } })
let PAGE, BRUKER, JDX, prog
try {
  const ada = await entrar(srv, true)
  PAGE = (await ada.db({ table: 'pages', op: 'insert', values: { title: 'RMN' }, returning: true })).data[0].id
  const zip = makeZip([{ name: '10/acqus', data: '##$NUC1= <1H>\n' }, { name: '10/fid', data: Buffer.alloc(64, 1) }, { name: '10/pdata/1/procs', data: '##END=' }])
  BRUKER = (await ada.api('POST', `/adjuntos?carpeta=${PAGE}&nombre=bruker_10.zip`, zip, { raw: true, expect: 201 })).body
  JDX = (await ada.api('POST', `/adjuntos?carpeta=${PAGE}&nombre=espectro.jdx`, '##TITLE=x\n##END=', { raw: true, expect: 201 })).body

  const st = (await ada.api('GET', '/abrir', undefined, { expect: 200 })).body
  ok(st.activo && st.local && st.ordenador === 'PC-A', 'desde el propio ordenador: «Abrir con…» activo (ordenador PC-A)')

  // Programas no registrados y archivos de fuera: no
  ok((await ada.api('POST', '/abrir', { archivo: BRUKER.path, programa: 'no-existe' })).status === 403, 'un programa que no está en la lista: 403')
  const fuera = await ada.api('POST', '/abrir', { archivo: 'adjuntos/../usuarios.json', programa: 'predeterminado' })
  const fuera2 = await ada.api('POST', '/abrir', { archivo: 'usuarios.json', programa: 'predeterminado' })
  ok(fuera.status === 400 && fuera2.status === 400, 'un archivo de fuera de datos/adjuntos: 400')
  ok((await ada.api('POST', '/abrir/programas', { ruta: 'C:\\no\\existe.exe' })).status === 400 && (await ada.api('POST', '/abrir/programas', { ruta: 'calc' })).status === 400, 'añadir un programa que no existe (o sin ruta completa a un .exe): 400')

  // Programa registrado a mano: la primera vez pide confirmación
  if (process.platform === 'win32') {
    prog = (await ada.api('POST', '/abrir/programas', { ruta: process.execPath }, { expect: 201 })).body
    const r1 = (await ada.api('POST', '/abrir', { archivo: BRUKER.path, programa: prog.id }, { expect: 200 })).body
    ok(r1.necesitaConfirmar && r1.programa.ruta === process.execPath, 'la primera vez con un programa, pide confirmación')
    const r2 = (await ada.api('POST', '/abrir', { archivo: BRUKER.path, programa: prog.id, confirmar: true }, { expect: 200 })).body
    const abiertos = path.join(c.datos, 'abiertos', r2.id)
    ok(r2.simulado && r2.comando[0] === process.execPath && r2.objetivo.startsWith(abiertos) && /[\\/]10[\\/]fid$/.test(r2.objetivo) && fs.existsSync(r2.objetivo), 'el .zip de RMN se descomprime en datos/abiertos/<id>/ y se pasa su «fid» (sin shell)')
    const r3 = (await ada.api('POST', '/abrir', { archivo: JDX.path, programa: prog.id }, { expect: 200 })).body
    ok(!r3.necesitaConfirmar && r3.id, 'ya confirmado: no lo vuelve a pedir')
    const r4 = (await ada.api('POST', '/abrir', { archivo: JDX.path, programa: 'predeterminado' }, { expect: 200 })).body
    ok(r4.comando[0] === 'explorer.exe' && r4.objetivo !== path.join(c.datos, ...JDX.path.split('/')), '«Programa predeterminado de Windows» (explorer.exe) con una COPIA, no el original')

    // Cambiado fuera → versión nueva como adjunto (el anterior se queda)
    ok((await ada.api('GET', `/abrir/abiertos/${r2.id}`, undefined, { expect: 200 })).body.cambiado === false, 'recién abierto: sin cambios')
    await new Promise(r => setTimeout(r, 20))
    fs.writeFileSync(r2.objetivo, Buffer.alloc(96, 9))
    ok((await ada.api('GET', `/abrir/abiertos/${r2.id}`, undefined, { expect: 200 })).body.cambiado === true, 'si se guarda fuera (p. ej. en Mnova), SVNote lo nota')
    const nuevo = (await ada.api('POST', `/abrir/abiertos/${r2.id}/guardar`, {}, { expect: 201 })).body
    const original = path.join(c.datos, ...BRUKER.path.split('/'))
    const enZip = readZip(fs.readFileSync(path.join(c.datos, ...nuevo.path.split('/'))))
    ok(nuevo.name !== BRUKER.name && fs.existsSync(original) && enZip.find(e => e.name === '10/fid')?.data.length === 96, `la versión nueva se guarda como otro adjunto (${nuevo.name}) y el anterior se conserva`)
    ok((await ada.api('GET', `/abrir/abiertos/${r2.id}`, undefined, { expect: 200 })).body.cambiado === false, 'después de guardarla ya no vuelve a preguntar')

    await ada.api('PUT', '/abrir/preferencias', { grupo: 'nmr', programa: prog.id }, { expect: 200 })
    await ada.api('PUT', '/abrir/preferencias', { grupo: 'ir', programa: 'predeterminado' }, { expect: 200 })
    const p = (await ada.api('GET', '/abrir', undefined, { expect: 200 })).body.preferencias
    ok(p.nmr === prog.id && p.ir === 'predeterminado' && !p.ms, 'preferencias por tipo (RMN → el programa, IR → el de Windows, EM → preguntar)')
    ok((await ada.api('PUT', '/abrir/preferencias', { grupo: 'cosas', programa: prog.id })).status === 400, 'un tipo que no existe: 400')
  } else {
    console.log('  – (sin Windows: se saltan las comprobaciones con un .exe)')
  }
} finally {
  await srv.parar()
}

// Otro ordenador con los mismos datos (p. ej. el USB en otro PC): sus propias preferencias
// y una copia vieja de hace 8 días que se borra sola al arrancar
const vieja = path.join(c.datos, 'abiertos', '00000000-0000-0000-0000-000000000000')
fs.mkdirSync(vieja, { recursive: true })
const hace8 = new Date(Date.now() - 8 * 24 * 3600 * 1000)
fs.utimesSync(vieja, hace8, hace8)
srv = await arrancarServidor(c, { env: { ...SIM, SVNOTE_ORDENADOR: 'PC-B' } })
try {
  const ada = await entrar(srv)
  const st = (await ada.api('GET', '/abrir', undefined, { expect: 200 })).body
  const todo = JSON.parse(fs.readFileSync(path.join(c.datos, 'programas.json'), 'utf8'))
  ok(st.ordenador === 'PC-B' && !Object.keys(st.preferencias).length && (process.platform !== 'win32' || todo.ordenadores['PC-A'].preferencias.nmr), 'en otro ordenador, otras preferencias (las de PC-A siguen guardadas para PC-A)')
  if (prog) ok((await ada.api('POST', '/abrir', { archivo: JDX.path, programa: prog.id })).status === 403, 'un programa de la lista de OTRO ordenador no se puede usar aquí')
  await new Promise(r => setTimeout(r, 300))
  ok(!fs.existsSync(vieja), 'las copias abiertas de hace más de 7 días se borran solas')
} finally {
  await srv.parar()
}

// Desde otro ordenador de la red: nada de programas (el botón pasa a «Descargar»)
const ip = Object.values(os.networkInterfaces()).flat().find(i => i && i.family === 'IPv4' && !i.internal)?.address
if (ip) {
  srv = await arrancarServidor(c, { env: { ...SIM, SVNOTE_HOST: '0.0.0.0' } })
  try {
    const remoto = crearCliente(srv.base.replace('127.0.0.1', ip))
    await remoto.api('POST', '/auth/entrar', { email: 'ada.lovelace@example.org', password: 'example-pass-ada' }, { expect: 200 })
    const st = (await remoto.api('GET', '/abrir', undefined, { expect: 200 })).body
    ok(st.local === false && st.programas.length === 0, `desde otro ordenador (${ip}): no es local y no ve programas`)
    ok((await remoto.api('POST', '/abrir', { archivo: JDX.path, programa: 'predeterminado' })).status === 403, 'y si lo intenta igualmente: 403')
  } finally {
    await srv.parar()
  }
} else console.log('  – (sin red: no se prueba la petición desde otro ordenador)')

// Desactivado ("abrirProgramas": false o SVNOTE_ABRIR=0)
srv = await arrancarServidor(c, { env: { ...SIM, SVNOTE_ABRIR: '0' } })
try {
  const ada = await entrar(srv)
  ok((await ada.api('GET', '/abrir', undefined, { expect: 200 })).body.activo === false && (await ada.api('POST', '/abrir', { archivo: JDX.path, programa: 'predeterminado' })).status === 403, 'desactivado: no abre nada')
} finally {
  await srv.parar()
  limpiar(c.tmp, KEEP)
}
console.log(`\nOK (${ok.total()} comprobaciones)`)
