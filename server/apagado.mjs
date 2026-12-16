/**
 * Cierre limpio de SVNote.
 *
 * - Presencia: cada pestaña abierta de la app manda un «latido» cada 20 s (POST /api/presencia).
 *   Una pestaña cuenta como abierta si su último latido es de hace menos de VENTANA ms. Al
 *   cerrarse avisa (POST /api/presencia/salir); si no puede avisar, caduca sola.
 * - Apagar (POST /api/apagar o sin pestañas): deja de aceptar peticiones, espera a que terminen
 *   las que están en curso, espera las escrituras (archivo.tmp → rename) y sale.
 * - Sin pestañas: si `minutosSinPestanas` > 0, el servidor se apaga solo cuando lleva ese tiempo
 *   sin ninguna pestaña abierta (versión portátil). En el servidor del laboratorio va a 0 (nunca).
 */
import fs from 'node:fs'
import path from 'node:path'

const VENTANA = Number(process.env.SVNOTE_VENTANA_PESTANA_MS) || 150_000   // 2,5 min (pestañas ocultas: latido como mucho cada minuto)

export function createApagado({ server, almacen, auth, minutosSinPestanas = 0, salir = (c) => process.exit(c), log = console.log }) {
  const pestanas = new Map()   // id de pestaña → { userId, ultimo }
  let ultimaActividad = Date.now()
  let enCurso = 0              // peticiones atendiéndose ahora
  let apagando = null          // promesa del apagado (si ya empezó)

  const vivas = () => {
    const ahora = Date.now()
    for (const [id, p] of pestanas) if (ahora - p.ultimo > VENTANA) pestanas.delete(id)
    return [...pestanas.values()]
  }

  function latido(id, userId) {
    if (!id || typeof id !== 'string' || id.length > 100) return
    pestanas.set(id, { userId, ultimo: Date.now() })
    ultimaActividad = Date.now()
  }
  function salirPestana(id) {
    pestanas.delete(id)
    ultimaActividad = Date.now()
  }

  /** Otras personas del laboratorio con SVNote abierto ahora (sin contar a `userId`) */
  function otros(userId) {
    const ids = [...new Set(vivas().map(p => p.userId).filter(u => u && u !== userId))]
    return ids.map(id => {
      const u = auth.users().find(x => x.id === id)
      return { id, nombre: u?.perfil?.full_name || u?.email || '?' }
    })
  }

  /** Cuenta las peticiones en curso (para esperarlas al apagar) */
  function peticion(res) {
    enCurso++
    ultimaActividad = Date.now()
    let hecho = false
    const fin = () => { if (!hecho) { hecho = true; enCurso-- } }
    res.on('finish', fin)
    res.on('close', fin)
  }

  async function apagar(motivo) {
    if (apagando) return apagando
    apagando = (async () => {
      log(`\nSVNote is closing (${motivo}). Saving what is pending… · SVNote se cierra. Guardando lo pendiente…`)
      clearInterval(reloj)
      server.close()
      server.closeIdleConnections?.()
      // Peticiones en curso (cada escritura responde cuando ya está en disco); como mucho 15 s
      for (let i = 0; enCurso > 0 && i < 150; i++) await new Promise(r => setTimeout(r, 100))
      await almacen.flush()                  // colas de escritura: .tmp → rename terminados
      server.closeAllConnections?.()
      const sueltos = tmpSueltos(almacen.dir)
      if (sueltos.length) log(`  ⚠ .tmp files left: ${sueltos.join(', ')}`)
      log('SVNote closed. All data are saved. · SVNote cerrado. Los datos están guardados.')
      salir(0)
    })()
    return apagando
  }

  const reloj = setInterval(() => {
    if (!(minutosSinPestanas > 0) || apagando) return
    if (vivas().length > 0 || enCurso > 0) return
    const desde = Math.max(ultimaActividad, ...[...pestanas.values()].map(p => p.ultimo))
    if (Date.now() - desde >= minutosSinPestanas * 60_000) apagar(`no tab open for ${minutosSinPestanas} min`)
  }, Math.min(15_000, Math.max(250, minutosSinPestanas * 60_000 / 4)))
  reloj.unref()

  return { latido, salirPestana, otros, peticion, apagar, get apagando() { return !!apagando }, pestanasAbiertas: () => vivas().length, minutosSinPestanas }
}

/** Archivos .tmp de escrituras atómicas (nombre.<pid>.<hex>.tmp) dentro de `dir` */
export function tmpSueltos(dir) {
  const r = []
  ;(function ver(d) {
    let lista = []
    try { lista = fs.readdirSync(d, { withFileTypes: true }) } catch { return }
    for (const e of lista) {
      const p = path.join(d, e.name)
      if (e.isDirectory()) ver(p)
      else if (/\.tmp$/.test(e.name)) r.push(path.relative(dir, p))
    }
  })(dir)
  return r
}

/**
 * Al arrancar: quita los .tmp que dejó una escritura cortada (p. ej. un apagón). Solo los de
 * escrituras atómicas de SVNote (nombre.<pid>.<8 hex>.tmp) de OTRO proceso y cuyo archivo de
 * destino existe: el destino está entero (el rename nunca llegó a hacerse). Si el destino no
 * existe, no se toca: se avisa.
 */
export function limpiarTmpHuerfanos(dir, log = console.log) {
  const quitados = [], dudosos = []
  for (const rel of tmpSueltos(dir)) {
    const m = rel.match(/^(.*)\.(\d+)\.[0-9a-f]{8}\.tmp$/)
    if (!m || Number(m[2]) === process.pid) continue
    const p = path.join(dir, rel)
    if (fs.existsSync(path.join(dir, m[1]))) { try { fs.rmSync(p); quitados.push(rel) } catch { /* en uso */ } }
    else dudosos.push(rel)
  }
  if (quitados.length) log(`  Removed ${quitados.length} .tmp file(s) from an interrupted write (the good files are still there)`)
  if (dudosos.length) log(`  ⚠ .tmp files without their file (left untouched): ${dudosos.join(', ')}`)
  return { quitados, dudosos }
}
