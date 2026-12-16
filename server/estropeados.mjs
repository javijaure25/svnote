/**
 * Archivos principales de datos/ que existen pero no se pueden leer (JSON roto, vacío, sin permiso…).
 * Un archivo que FALTA es normal (primer arranque: se crea). Uno que EXISTE y no se puede leer no se
 * toma nunca por vacío: si se tomara, el primer arranque saldría otra vez y se escribiría encima
 * (se perderían las cuentas, el inventario…). Entonces SVNote no arranca y explica cómo recuperarlo.
 * Solo lee: no cambia nada.
 */
import fs from 'node:fs'
import path from 'node:path'

export const PRINCIPALES = [
  'usuarios.json', 'laboratorio.json', 'catalogo.json', 'compounds.json',
  'inventario.json', 'ubicaciones.json', 'invitaciones.json', 'programas.json',
]

/** [{ nombre, ruta, motivo }] de los que existen y no se pueden leer como JSON */
export function archivosEstropeados(datosDir, nombres = PRINCIPALES) {
  const mal = []
  for (const nombre of nombres) {
    const ruta = path.join(datosDir, nombre)
    let texto
    try { texto = fs.readFileSync(ruta, 'utf8') } catch (e) {
      if (e.code === 'ENOENT') continue
      mal.push({ nombre, ruta, motivo: e.code || e.message })
      continue
    }
    try {
      const v = JSON.parse(texto)
      if (!v || typeof v !== 'object') throw new Error('no es un objeto JSON')
    } catch (e) { mal.push({ nombre, ruta, motivo: e.message }) }
  }
  return mal
}

/** La copia más reciente (por fecha de la carpeta) que tiene `nombre` (p. ej. «paginas/x.svnote.json») y se puede leer */
export function copiaBuena(copiasDir, nombre) {
  let carpetas = []
  try {
    carpetas = fs.readdirSync(copiasDir, { withFileTypes: true })
      .filter(d => d.isDirectory() && !d.name.endsWith('.incompleta'))
      .map(d => ({ nombre: d.name, t: fs.statSync(path.join(copiasDir, d.name)).mtimeMs }))
      .sort((a, b) => b.t - a.t)
  } catch { return null }
  for (const c of carpetas) {
    try {
      JSON.parse(fs.readFileSync(path.join(copiasDir, c.nombre, nombre), 'utf8'))
      return c.nombre
    } catch { /* no está o tampoco se puede leer: la siguiente */ }
  }
  return null
}

/**
 * config.json existe pero no se puede leer. SVNote NO arranca con la configuración de serie: podría
 * abrir otra carpeta de datos y el cuaderno parecería vacío (y alguien podría empezar a tocar cosas).
 * Si en el texto roto se ve la carpeta de datos, se dice cuál era.
 */
export function mensajeConfig(ruta, motivo, texto = '') {
  const m = String(texto).match(/"datos"\s*:\s*"((?:[^"\\]|\\.)*)"/)
  let datos = null
  if (m) { try { datos = JSON.parse(`"${m[1]}"`) } catch { datos = m[1] } }
  const l = []
  // Inglés primero y luego castellano, como el resto de la ventana
  l.push(`✗ SVNote cannot start: config.json cannot be read (in ${path.dirname(ruta)}).`)
  l.push(`  · config.json: ${motivo}`)
  l.push('  Nothing has been changed. It does not start with the default settings, because that could open another')
  l.push('  data folder and make the notebook look empty: your data are still where they were.')
  if (datos) l.push(`  In that file, the data folder is: ${datos}`)
  l.push('  To fix it: open config.json in Notepad and correct the error (usually a comma or quotes), or put back')
  l.push('  your copy of that file. Then open SVNote again.')
  l.push('✗ SVNote no arranca: no se puede leer config.json. No se ha tocado nada. No arranca con la configuración')
  l.push('  de serie porque podría abrir otra carpeta de datos y parecer que el cuaderno está vacío. Para arreglarlo:')
  l.push('  abre config.json con el Bloc de notas y corrige el error (suele ser una coma o unas comillas), o pon en')
  l.push('  su lugar la copia que tengas de ese archivo. Después vuelve a abrir SVNote.')
  return l.join('\n')
}

/** Mensaje para la persona (castellano e inglés). Cabe en la ventanita de la versión portátil. */
export function mensajeEstropeados(mal, { datosDir, copiasDir }) {
  const lista = mal.map(m => m.nombre).join(', ')
  const copias = mal.map(m => ({ ...m, copia: copiaBuena(copiasDir, m.nombre) }))
  const conCopia = copias.filter(m => m.copia)
  const l = []
  // Inglés primero y luego castellano, como el resto de la ventana
  l.push(`✗ SVNote cannot start: ${lista} cannot be read (in ${datosDir}).`)
  for (const m of copias) l.push(`  · ${m.nombre}: ${m.motivo}`)
  l.push('  Nothing has been changed.')
  if (conCopia.length) {
    l.push(`  To recover: rename it (e.g. ${mal[0].nombre}.estropeado) and copy the same file`)
    for (const m of conCopia) l.push(`  from ${path.join(copiasDir, m.copia)} to ${datosDir}.`)
    l.push('  Then open SVNote again.')
  } else {
    l.push(`  There is no backup of it in ${copiasDir}: restore it from your copy on another disk.`)
  }
  l.push(`✗ SVNote no arranca: no se puede leer ${lista}. No se ha tocado nada.`)
  l.push(conCopia.length
    ? `  Para recuperarlo: cámbiale el nombre (por ejemplo, ${mal[0].nombre}.estropeado), copia el mismo archivo desde la carpeta de arriba a ${datosDir} y vuelve a abrir SVNote.`
    : `  No hay ninguna copia de ese archivo en ${copiasDir}: recupéralo de tu copia en otro disco.`)
  return l.join('\n')
}
