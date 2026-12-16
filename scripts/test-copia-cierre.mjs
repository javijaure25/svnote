#!/usr/bin/env node
/**
 * Copia de seguridad al cerrar SVNote desde el menú del usuario. Carpetas de datos TEMPORALES.
 *   1. Cierre normal: la copia queda en copias\ con fecha y hora, entera (sin «.incompleta») y
 *      marcada como automática; el servidor se apaga.
 *   2. Carpeta de copias protegida contra escritura: la copia falla, el servidor se cierra igual
 *      y responde con el error (la app lo enseña).
 *   3. Se guardan las 10 copias automáticas más recientes; las manuales (Preferencias) y las
 *      carpetas que no son copias automáticas no se tocan. Una copia a medias se quita al arrancar.
 *   4. Si la copia tarda demasiado, SVNote se cierra igual.
 *   5. Los errores de las copias (y solo ellos) se apuntan en errores-copias.txt, junto a copias\,
 *      con fecha y hora; el archivo solo crece.
 *   (En el navegador: test-apagar-app.)
 *   node scripts/test-copia-cierre.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { contador, carpetaTemporal, arrancarServidor, limpiar } from './lib/servidor-prueba.mjs'

const ok = contador()
const tmps = []

const terminado = (child, ms) => new Promise(res => {
  if (child.exitCode !== null) return res(child.exitCode)
  const t = setTimeout(() => res(null), ms)
  child.removeAllListeners('exit')
  child.on('exit', (code) => { clearTimeout(t); res(code ?? 0) })
})
const salidaDe = (child) => { let s = ''; child.stdout.on('data', d => { s += d }); child.stderr.on('data', d => { s += d }); return () => s }
const carpetas = (dir) => fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name).sort() : []
const erroresDe = (copias) => { const f = path.join(path.dirname(copias), 'errores-copias.txt'); return fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split(/\r?\n/).filter(Boolean) : null }
const infoCopia = (dir) => { try { return JSON.parse(fs.readFileSync(path.join(dir, '_copia.json'), 'utf8')) } catch { return null } }

/** Prohíbe (o vuelve a permitir) escribir en `dir` a este usuario */
function protegerEscritura(dir, proteger) {
  if (process.platform !== 'win32') { fs.chmodSync(dir, proteger ? 0o555 : 0o755); return }
  const quien = process.env.USERNAME
  // Solo escribir (crear archivos y carpetas, escribir datos y atributos); «W» entero también quitaría leer la carpeta
  const args = proteger ? [dir, '/deny', `${quien}:(OI)(CI)(WD,AD,WEA,WA)`] : [dir, '/remove:d', quien]
  const r = spawnSync('icacls', args, { encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`icacls ${args.join(' ')}: ${r.stdout}${r.stderr}`)
}

async function preparar(nombre, { env, antes } = {}) {
  const carpeta = carpetaTemporal(`svnote-copia-${nombre}-`)
  tmps.push(carpeta.tmp)
  const copias = path.join(carpeta.tmp, 'datos_copias')
  if (antes) antes(copias, carpeta.datos)
  const srv = await arrancarServidor(carpeta, { env })
  const log = salidaDe(srv.child)
  const ada = srv.cliente()
  await ada.api('POST', '/auth/primer-admin', { email: 'ada.lovelace@example.org', password: 'example-pass-ada', full_name: 'Ada' }, { expect: 200 })
  const id = (await ada.db({ table: 'pages', op: 'insert', values: { title: 'Suzuki' }, returning: true })).data[0].id
  return { carpeta, copias, srv, log, ada, id }
}

try {
  // 1. Cierre normal
  {
    const { copias, srv, ada, id } = await preparar('normal')
    const t0 = Date.now()
    const r = await ada.api('POST', '/apagar', {})
    ok(r.status === 200 && r.body.copia?.ok === true, `«Cerrar SVNote» responde con la copia hecha (${r.body.copia?.nombre}, ${Date.now() - t0} ms)`)
    ok(await terminado(srv.child, 20000) === 0, 'y después el servidor se apaga')
    const hechas = carpetas(copias)
    ok(hechas.length === 1 && hechas[0] === r.body.copia.nombre && /^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d_cierre$/.test(hechas[0]), `la copia está en copias\\ con fecha y hora: ${hechas[0]}`)
    const dir = path.join(copias, hechas[0])
    ok(infoCopia(dir)?.tipo === 'cierre' && infoCopia(dir)?.por === 'ada.lovelace@example.org', 'su _copia.json dice que es automática (tipo «cierre») y quién cerró')
    ok(fs.existsSync(path.join(dir, 'paginas', `${id}.svnote.json`)) && fs.existsSync(path.join(dir, 'usuarios.json')), 'lleva las páginas y los usuarios')
    ok(!fs.existsSync(path.join(dir, '_sesiones.json')), 'y no lleva las sesiones abiertas')
    ok(erroresDe(copias) === null, 'una copia buena no se apunta en errores-copias.txt')
  }

  // 2. Carpeta de copias protegida contra escritura
  {
    let protegida = null
    try {
      const { copias, srv, log, ada } = await preparar('protegida', { antes: (c) => { fs.mkdirSync(c, { recursive: true }); protegerEscritura(c, true); protegida = c } })
      const r = await ada.api('POST', '/apagar', {})
      ok(r.status === 200 && r.body.ok === true && r.body.copia?.ok === false && r.body.copia.error, `la copia falla, pero el cierre sigue adelante y dice por qué: «${r.body.copia?.error}»`)
      ok(await terminado(srv.child, 20000) === 0, 'el servidor se apaga igual (no se queda colgado)')
      ok(/\[copias\] Could not make the backup on close/.test(log()), 'el error queda apuntado en el registro')
      const errores = erroresDe(copias)
      ok(errores?.length === 1 && /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d · Could not make the backup on close · .*EPERM/.test(errores[0]), `y en errores-copias.txt, junto a copias\\, con fecha y hora: «${errores?.[0]?.slice(0, 70)}…»`)
      protegerEscritura(copias, false)
      protegida = null
      ok(carpetas(copias).length === 0, 'no queda ninguna copia a medias que parezca buena')
    } finally {
      if (protegida) protegerEscritura(protegida, false)
    }
  }

  // 3. Se guardan las 10 automáticas más recientes; las manuales no se tocan nunca
  {
    const automaticas = []
    const { copias, srv, ada } = await preparar('rotar', {
      antes: (c) => {
        fs.mkdirSync(c, { recursive: true })
        const hacer = (nombre, info) => {
          fs.mkdirSync(path.join(c, nombre, 'paginas'), { recursive: true })
          if (info) fs.writeFileSync(path.join(c, nombre, '_copia.json'), JSON.stringify(info))
        }
        for (let i = 1; i <= 11; i++) {
          const n = `2026-01-${String(i).padStart(2, '0')}T10-00-00_cierre`
          hacer(n, { fecha: `2026-01-${String(i).padStart(2, '0')}T10:00:00.000Z`, tipo: 'cierre' })
          automaticas.push(n)
        }
        hacer('2025-12-31T10-00-00', { fecha: '2025-12-31T10:00:00.000Z', tipo: 'diaria' })          // de la versión antigua
        hacer('2025-06-01T10-00-00', { fecha: '2025-06-01T10:00:00.000Z', tipo: 'manual' })          // manual y muy antigua
        hacer('2025-05-01T10-00-00', { fecha: '2025-05-01T10:00:00.000Z' })                          // manual de antes (sin tipo)
        hacer('antes-de-actualizar-2025-04-01', null)                                                // no es una copia de SVNote
        hacer('2026-02-01T10-00-00_cierre.incompleta', null)                                        // copia cortada a medias
      },
    })
    ok(!fs.existsSync(path.join(copias, '2026-02-01T10-00-00_cierre.incompleta')), 'al arrancar se quita la copia que se quedó a medias')
    const manual = (await ada.api('POST', '/copias', {})).body
    ok(manual.nombre && infoCopia(path.join(copias, manual.nombre))?.tipo === 'manual', `una copia hecha a mano (Preferencias) queda como «manual»: ${manual.nombre}`)
    const r = await ada.api('POST', '/apagar', {})
    ok(r.body.copia?.ok === true && r.body.copia.borradas === 3, `al cerrar: copia nueva y fuera las 3 automáticas más antiguas (${r.body.copia?.borradas})`)
    await terminado(srv.child, 20000)
    const quedan = carpetas(copias)
    const auto = quedan.filter(n => ['cierre', 'diaria'].includes(infoCopia(path.join(copias, n))?.tipo))
    ok(auto.length === 10, `quedan 10 copias automáticas (${auto.length})`)
    ok(auto.includes(r.body.copia.nombre) && !auto.includes(automaticas[0]) && !auto.includes(automaticas[1]) && !quedan.includes('2025-12-31T10-00-00'), 'son las más recientes: se fueron la «diaria» antigua y las dos automáticas más viejas')
    ok(['2025-06-01T10-00-00', '2025-05-01T10-00-00', 'antes-de-actualizar-2025-04-01', manual.nombre].every(n => quedan.includes(n)), 'las manuales (aunque sean más antiguas) y las otras carpetas siguen ahí')
  }

  // 4. Si la copia tarda demasiado, se cierra igual
  {
    const { copias, srv, ada } = await preparar('lenta', { env: { SVNOTE_COPIA_MAX_MS: '1' } })
    fs.writeFileSync(path.join(path.dirname(copias), 'errores-copias.txt'), '2026-01-01 10:00:00 · un error de antes' + '\n')
    const r = await ada.api('POST', '/apagar', {})
    ok(r.status === 200 && r.body.copia?.ok === false && /tardaba/.test(r.body.copia.error), `si pasa del tiempo máximo: «${r.body.copia?.error}»`)
    ok(await terminado(srv.child, 20000) === 0, 'y SVNote se cierra igual')
    const errores = erroresDe(copias)
    ok(errores?.length === 2 && /un error de antes/.test(errores[0]) && /tardaba/.test(errores[1]), 'el error se añade al final: lo que ya estaba apuntado no se borra')
  }
} finally {
  await new Promise(r => setTimeout(r, 300))
  for (const t of tmps) limpiar(t)
}
console.log(`\nOK (${ok.total()} comprobaciones)`)
