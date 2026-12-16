#!/usr/bin/env node
/**
 * Cierre limpio de SVNote. Carpetas de datos TEMPORALES.
 *   1. Al arrancar se quitan los .tmp de una escritura cortada (si su archivo está entero).
 *   2. Pestañas abiertas: quién más del laboratorio tiene SVNote abierto.
 *   3. POST /api/apagar con muchas escrituras a la vez: el servidor termina las que están en
 *      curso, espera sus .tmp → rename y sale. Después: ningún .tmp en datos/ y todos los JSON válidos.
 *   4. Sin pestañas: con el apagado automático (versión portátil) se apaga solo, igual de limpio.
 *   (En el navegador: test-apagar-app.)
 *   node scripts/test-apagar.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import { contador, carpetaTemporal, arrancarServidor, limpiar, invitarYEntrar } from './lib/servidor-prueba.mjs'
import { limpiarTmpHuerfanos } from '../server/apagado.mjs'

const ok = contador()
const espera = (ms) => new Promise(r => setTimeout(r, ms))
const tmps = []

function revisar(datos) {
  const archivos = []
  ;(function ver(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) ver(p); else archivos.push(p) } })(datos)
  const sueltos = archivos.filter(p => p.endsWith('.tmp')).map(p => path.relative(datos, p))
  const malos = archivos.filter(p => p.endsWith('.json')).filter(p => { try { JSON.parse(fs.readFileSync(p, 'utf8')); return false } catch { return true } }).map(p => path.relative(datos, p))
  return { sueltos, malos, n: archivos.length }
}
const terminado = (child, ms) => new Promise(res => {
  if (child.exitCode !== null) return res(child.exitCode)
  const t = setTimeout(() => res(null), ms)
  child.removeAllListeners('exit')
  child.on('exit', (code) => { clearTimeout(t); res(code ?? 0) })
})
const salidaDe = (child) => { let s = ''; child.stdout.on('data', d => { s += d }); child.stderr.on('data', d => { s += d }); return () => s }

try {
  {
    const { tmp, datos } = carpetaTemporal('svnote-apagar-tmp-')
    tmps.push(tmp)
    fs.mkdirSync(path.join(datos, 'paginas'), { recursive: true })
    fs.writeFileSync(path.join(datos, 'paginas', 'p1.svnote.json'), '{"id":"p1"}')
    fs.writeFileSync(path.join(datos, 'paginas', 'p1.svnote.json.99999.abcdef12.tmp'), '{"id":"p1","ti')
    fs.writeFileSync(path.join(datos, 'paginas', 'p2.svnote.json.99999.0badc0de.tmp'), '{"id":"p2"}')
    fs.writeFileSync(path.join(datos, 'notas.tmp'), 'no es de SVNote')
    const r = limpiarTmpHuerfanos(datos, () => {})
    ok(r.quitados.length === 1 && !fs.existsSync(path.join(datos, 'paginas', 'p1.svnote.json.99999.abcdef12.tmp')) && fs.readFileSync(path.join(datos, 'paginas', 'p1.svnote.json'), 'utf8') === '{"id":"p1"}',
      'al arrancar: el .tmp de una escritura cortada se quita y el archivo bueno sigue igual')
    ok(r.dudosos.length === 1 && fs.existsSync(path.join(datos, 'paginas', 'p2.svnote.json.99999.0badc0de.tmp')) && fs.existsSync(path.join(datos, 'notas.tmp')),
      'un .tmp sin su archivo, o que no es de SVNote, no se toca')
  }

  {
    const carpeta = carpetaTemporal('svnote-apagar-')
    tmps.push(carpeta.tmp)
    const srv = await arrancarServidor(carpeta)
    const log = salidaDe(srv.child)
    const ada = srv.cliente()
    await ada.api('POST', '/auth/primer-admin', { email: 'ada.lovelace@example.org', password: 'example-pass-ada', full_name: 'Ada' }, { expect: 200 })
    const marta = await invitarYEntrar(srv, ada, { email: 'marta@lab.es', nombre: 'Marta' })

    ok((await srv.cliente().api('POST', '/apagar', {})).status === 401, 'sin sesión no se puede apagar (401)')
    ok((await ada.api('POST', '/apagar', undefined, { headers: { 'X-SVNote': '' } })).status === 403, 'sin la cabecera de la app, tampoco (403)')

    let r = (await ada.api('POST', '/presencia', { pestana: 'pj' }, { expect: 200 })).body
    ok(r.otros.length === 0, 'una sola persona con SVNote abierto: nadie más')
    await marta.api('POST', '/presencia', { pestana: 'pm' }, { expect: 200 })
    r = (await ada.api('POST', '/presencia', { pestana: 'pj' }, { expect: 200 })).body
    ok(r.otros.length === 1 && r.otros[0].nombre === 'Marta', 'con Marta dentro, avisa: «Marta» tiene SVNote abierto')
    await marta.api('POST', '/presencia/salir', { pestana: 'pm' }, { expect: 200 })
    r = (await ada.api('GET', '/presencia')).body
    ok(r.otros.length === 0 && r.pestanas === 1, 'cuando Marta cierra su pestaña, ya no avisa')

    // Muchas escrituras a la vez y, en medio, «Cerrar SVNote»
    const ids = []
    for (let i = 0; i < 15; i++) ids.push((await ada.db({ table: 'pages', op: 'insert', values: { title: `Página ${i}` }, returning: true })).data[0].id)
    const lluvia = []
    for (let k = 0; k < 12; k++) for (const id of ids) {
      lluvia.push(ada.api('POST', '/db', { table: 'pages', op: 'update', values: { title: `Página ${id.slice(0, 4)} v${k}`, tags: Array.from({ length: 40 }, (_, j) => `etiqueta-${k}-${j}`) }, filters: [{ col: 'id', op: 'eq', val: id }] }).catch(() => ({ status: 0 })))
    }
    await espera(100)
    const ap = await ada.api('POST', '/apagar', {})
    ok(ap.status === 200, '«Cerrar SVNote» (POST /api/apagar): 200')
    const estados = await Promise.all(lluvia)
    const codigo = await terminado(srv.child, 20000)
    ok(codigo === 0, `el servidor se apaga solo y bien (código ${codigo})`)
    const hechas = estados.filter(e => e.status === 200).length
    ok(estados.every(e => [200, 503, 0].includes(e.status)), `las escrituras terminan o se rechazan enteras (${hechas} hechas, ${estados.length - hechas} rechazadas: «SVNote se está cerrando»)`)
    const rev = revisar(carpeta.datos)
    ok(rev.sueltos.length === 0, `tras el cierre no queda ningún .tmp en datos/${rev.sueltos.length ? ': ' + rev.sueltos.join(', ') : ''}`)
    ok(rev.malos.length === 0, `y todos los JSON son válidos (${rev.n} archivos)${rev.malos.length ? ': ' + rev.malos.join(', ') : ''}`)
    const paginas = fs.readdirSync(path.join(carpeta.datos, 'paginas')).filter(f => f.endsWith('.svnote.json'))
    ok(paginas.length === 15, `las 15 páginas están en disco (${paginas.length})`)
    ok(/SVNote is closing \(requested by ada\.lovelace@example\.org\)/.test(log()) && /All data are saved/.test(log()), 'la ventana del servidor dice quién lo cerró y que todo está guardado')
  }

  {
    const carpeta = carpetaTemporal('svnote-apagar-solo-')
    tmps.push(carpeta.tmp)
    // 0,05 min = 3 s sin pestañas; una pestaña sin latidos cuenta como cerrada a los 1,5 s
    const srv = await arrancarServidor(carpeta, { env: { SVNOTE_APAGAR_SIN_PESTANAS: '0.05', SVNOTE_VENTANA_PESTANA_MS: '1500' } })
    const log = salidaDe(srv.child)
    const ada = srv.cliente()
    await ada.api('POST', '/auth/primer-admin', { email: 'ada.lovelace@example.org', password: 'example-pass-ada', full_name: 'Ada' }, { expect: 200 })
    const id = (await ada.db({ table: 'pages', op: 'insert', values: { title: 'Abierta' }, returning: true })).data[0].id
    // Con la pestaña abierta (latido cada 0,5 s) no se apaga, aunque pasen más de 3 s
    for (let i = 0; i < 12; i++) {
      await ada.api('POST', '/presencia', { pestana: 'p1' }, { expect: 200 })
      ada.api('POST', '/db', { table: 'pages', op: 'update', values: { title: `Abierta ${i}` }, filters: [{ col: 'id', op: 'eq', val: id }] }).catch(() => {})
      await espera(500)
    }
    ok(srv.child.exitCode === null, 'con una pestaña abierta no se apaga')
    // Se cierra el navegador sin «Cerrar SVNote» (sin avisar): deja de haber latidos
    const t0 = Date.now()
    const codigo = await terminado(srv.child, 20000)
    ok(codigo === 0 && /no tab open for/.test(log()), `sin pestañas, se apaga solo (a los ${((Date.now() - t0) / 1000).toFixed(1)} s)`)
    const rev = revisar(carpeta.datos)
    ok(rev.sueltos.length === 0 && rev.malos.length === 0, `y también sin .tmp y con los JSON válidos (${rev.n} archivos)`)
    const pg = JSON.parse(fs.readFileSync(path.join(carpeta.datos, 'paginas', `${id}.svnote.json`), 'utf8'))
    ok(pg.title === 'Abierta 11', `el último cambio está guardado («${pg.title}»)`)
    // Sin apagado automático (servidor del laboratorio) no se apaga solo
    const otro = await arrancarServidor(carpeta, { env: { SVNOTE_APAGAR_SIN_PESTANAS: '0', SVNOTE_VENTANA_PESTANA_MS: '500' } })
    await espera(3500)
    ok(otro.child.exitCode === null, 'el servidor del laboratorio (sin apagado automático) sigue encendido sin pestañas')
    await otro.parar()
  }

} finally {
  await espera(300)
  for (const t of tmps) limpiar(t)
}
console.log(`\nOK (${ok.total()} comprobaciones)`)
