#!/usr/bin/env node
/**
 * Prueba de idioma: falla si en src/ queda texto VISIBLE escrito a mano
 * sin pasar por el traductor (tr(), _(), t()), o si una clave usada no tiene traducción.
 *
 *   node scripts/test-i18n.mjs            → OK o la lista de lo que falta
 *   node scripts/test-i18n.mjs --lista    → lo que falta, en JSON por archivo (para traducirlo)
 *
 * Qué cuenta como texto visible:
 *   T  texto entre etiquetas JSX           <b>Guardar</b>
 *   A  atributos que se ven o se oyen      title="…" placeholder="…" aria-label="…" alt="…"
 *   O  propiedades de menús y diálogos     { label: '…', title: '…', message: '…', … }
 *   N  avisos y diálogos                   notify('…'), confirmDialog('…'), promptDialog
 *   S  cualquier cadena con letras del castellano (á, é, ñ, ¿, ¡…) dentro de un componente
 * No cuenta: comentarios, console.*, claves de objeto, imports, clases CSS, y lo que es igual
 * en los dos idiomas (unidades, siglas, nombres propios: MW, mmol, HRMS, SVNote, PDF…).
 * Las excepciones justificadas están abajo (EXCEPCIONES), cada una con su motivo.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SRC = path.join(ROOT, 'src')
const LISTA = process.argv.includes('--lista')

/** Archivos enteros que no se revisan, con el motivo */
const ARCHIVOS_EXCLUIDOS = {
  'src/i18n.js': 'es el propio diccionario',
  'src/store/demoData.js': 'contenido de ejemplo del proyecto de demostración (son datos, como los de un usuario)',
  'src/lib/si.js': 'la Información Suplementaria tiene su propio selector de idioma (inglés o castellano) y lleva los dos textos',
  'src/lib/export/notebook.js': 'la exportación tiene su propio selector de idioma y lleva sus textos en los dos idiomas',
  'src/lib/export/workbook.js': 'ídem (Excel exportado, con su propio idioma)',
  'src/lib/snippets.js': 'los snippets de serie son plantillas de texto de laboratorio que se copian en las notas del usuario (contenido, como la demo); sus nombres sí se traducen al enseñarlos',
}
/** Textos sueltos que se quedan tal cual, con el motivo */
const EXCEPCIONES = [
  [/^(?:Español|English|Castellano|Inglés)$/, 'nombre de cada idioma en su propio idioma (selector de idioma)'],
  [/^Note$/, 'segunda mitad del logo SVNote (entrada e invitación); es un nombre propio y no se traduce'],
  [/^[a-z0-9]+(?:-[a-z0-9]+)+(?: [a-z0-9]+(?:-[a-z0-9]+)*)*$/, 'clases CSS e identificadores con guiones (opt-td-del, sin-pagina…)'],
  [/^\/|[?&]\w+=|\bdescargar=1$/, 'rutas y parámetros de la API'],
  [/^[\w.-]+\/(?:[\w.-]+\/)*$/, 'rutas de carpetas (datos/adjuntos/…), iguales en los dos idiomas'],
  [/^(?:archivo|cerrar|reabrir)$/, 'identificadores internos: nombre de descarga por defecto (attachments.js) y acción de la API (closeRun.js)'],
  [/^(?:JCAMP-DX:?|λmax \(nm\)|Ep[ac] \(V\)|\[A\] \(mol\/L\)|Mp \(g\/mol\)|tr \(min\)|Ox\/Red|↗ CCDC|npm start)$/, 'siglas, magnitudes y órdenes que se escriben igual en los dos idiomas'],
  [/^(?:fotoquímica|electroquímica|flujo)$/, 'etiquetas automáticas de modo de reacción: se guardan en la página como datos (src/lib/runs.js)'],
]
// Lo que es igual en los dos idiomas
const NEUTRO = /^(?:[\s\d\W_]|MW|PM|mmol|mol|mg|µg|g|kg|mL|µL|L|eq|equiv|Rf|CAS|SMILES|InChI|HRMS|ESI|APCI|MALDI|EI|NMR|RMN|IR|UV|Vis|UV-Vis|HPLC|GC|GPC|TLC|DSC|TGA|CV|MS|XRD|ee|er|dr|rr|pH|ppm|Hz|MHz|nm|cm|mm|min|h|s|K|°C|SV|ID|URL|SVNote|SHA-256|SHA|GHS|PDF|Word|Excel|ZIP|CSV|JSON|SVG|PNG|Ketcher|PubChem|Supabase|SI|OK|Ctrl|Enter|Esc|Shift|Alt|Tab|Mol|MOL|SDF|RXN|DOI|ORCID|Rt|tR|Mn|Mw|Đ|PDI|Tg|Tm|Td|T|t|λ|ε|Φ|Ag|AgCl|vs|Fc|Fc\+|δ|J|m\/z|calc|found|nH|Pd|Ni|Cu|Rh|Ir|Ru|Fe|Co|Pt|Au|Zn|Mg|Li|Na|K|Cs|Br|Cl|I|F|B|P|S|N|O|C|H|Si|Sn|Ph|Me|Et|Bu|iPr|tBu|Bn|Ac|Ts|Boc|Cbz|THF|DMF|DMSO|DCM|MeOH|EtOH|MeCN|Et2O|EtOAc|AcOEt|CDCl3|D2O|x|X|y|Y|z|Z|n|a|b|c|d|e|f|°|★)+$/

const VIS_ATTR = /\s(title|placeholder|aria-label|alt|aria-description)="([^"]*)"/g
const OBJ_KEYS = 'label|title|message|confirmLabel|cancelLabel|placeholder|hint|desc|description|tooltip|emptyText|text|subtitle'
const LETRAS = /[A-Za-zÀ-ÿ]{3,}/
const ESPANOL = /[áéíóúñÁÉÍÓÚÑ¿¡]|\b(?:de|del|la|las|los|el|con|sin|una|uno|para|por|que|hay|esta|este|esto|falta|faltan|desde|cero|aquí|pulsa|elige|nueva|nuevo|borrar|guardar|añadir|todas|todos|ninguna|ningún|página|páginas|pestaña|ejecuciones|reacción|reacciones|cargando|buscar|abrir|cerrar|copiar|mover|subir|descargar|archivo|sí|no se|se ha|se han|ya|tus|mis|tu|mi)\b/i

// Trozos de código que el patrón de texto JSX podría confundir con texto
const CODIGO = /=>|&&|\|\||[;=]\s|^\s*[)\]]|`|\$|\(\s*$|\breturn\b|\.\w+\(|\?\.|\?\s*$|^\s*:\s|\bfunction\b|\bexport\b/
const relOf = (f) => path.relative(ROOT, f).replace(/\\/g, '/')
const files = []
;(function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (/\.(jsx?|mjs)$/.test(f)) files.push(p) } })(SRC)

// estricto: texto JSX y atributos. Una clave del diccionario escrita tal cual en el JSX
// NO se traduce (sale en inglés aunque la interfaz esté en castellano): cuenta como pendiente.
function visible(text, { estricto = false } = {}) {
  const t = text.replace(/\s+/g, ' ').trim()
  if (!t || !LETRAS.test(t)) return null
  if (ES_KEYS.has(t) && (!estricto || es[t] === t)) return null // clave guardada en una constante: se traduce al pintarla
  if (NEUTRO.test(t)) return null
  if (EXCEPCIONES.some(([re]) => re.test(t))) return null
  return t
}

/** Quita comentarios y líneas de console.* (sin mover el resto) */
function limpiar(src) {
  return src
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, m => m.replace(/[^\n]/g, ' '))
    .replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:'"`\\])\/\/.*$/gm, (m, a) => a + ' '.repeat(m.length - a.length))
    .replace(/console\.(?:log|warn|error|info|debug)\((?:[^()]|\([^()]*\))*\)/g, m => ' '.repeat(m.length))
}

const i18n = fs.readFileSync(path.join(SRC, 'i18n.js'), 'utf8').replace(/\r\n/g, '\n')
const dictSrc = i18n.slice(i18n.indexOf('const es = {') + 11, i18n.indexOf('\n}\n', i18n.indexOf('const es = {')) + 2)
const es = new Function(`return (${dictSrc})`)()
const ES_KEYS = new Set(Object.keys(es))

const pendientes = {}
const anota = (rel, kind, text) => { ((pendientes[rel] ||= new Map())).set(text, kind) }

for (const file of files) {
  const rel = relOf(file)
  if (ARCHIVOS_EXCLUIDOS[rel]) continue
  const src = limpiar(fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n'))
  const jsx = file.endsWith('.jsx')
  if (jsx) {
    // T: texto entre etiquetas (>texto< , >texto{ , }texto<)
    for (const m of src.matchAll(/>([^<>{}]+)(?=[<{])/g)) {
      const raw = m[1]
      // el «>» tiene que cerrar una etiqueta (no ser «a > b» ni «=>»)
      const before = src.slice(Math.max(0, m.index - 200), m.index)
      if (/[\s=-]$/.test(before) && !/\n[ \t]*$/.test(before)) continue
      if (CODIGO.test(raw)) continue
      const t = visible(raw, { estricto: true }); if (t) anota(rel, 'T', t)
    }
    for (const m of src.matchAll(/\}([^<>{}]+)(?=<)/g)) {
      const raw = m[1]
      if (/[=;()]|&&|\|\||\?|:\s/.test(raw) || CODIGO.test(raw)) continue
      const t = visible(raw, { estricto: true }); if (t) anota(rel, 'T', t)
    }
    for (const m of src.matchAll(VIS_ATTR)) { const t = visible(m[2], { estricto: true }); if (t) anota(rel, 'A', t) }
  }
  // O: propiedades de menús/diálogos con una cadena literal
  for (const m of src.matchAll(new RegExp(`\\b(?:${OBJ_KEYS})\\s*:\\s*(['"])((?:\\\\.|(?!\\1).)*)\\1`, 'g'))) {
    const t = visible(m[2]); if (t && (/\s/.test(t) || ESPANOL.test(t) || /^[A-ZÁÉÍÓÚ][a-záéíóúñ]+$/.test(t))) anota(rel, 'O', t)
  }
  // N: notify / confirmDialog / promptDialog con texto literal
  for (const m of src.matchAll(/\b(?:notify|confirmDialog|alert|confirm)\(\s*(['"`])((?:\\.|(?!\1).)*)\1/g)) {
    const t = visible(m[2].replace(/\$\{[^}]*\}/g, '{…}')); if (t) anota(rel, 'N', t)
  }
  // S: cualquier cadena con letras del castellano que no esté ya en tr()/_()/t()
  for (const m of src.matchAll(/(\b(?:tr|trf|_|t|fill|translate)\(\s*)?(['"`])((?:\\.|(?!\2)[^\n])*)\2/g)) {
    if (m[1]) continue
    const body = m[3]
    if (!ESPANOL.test(body)) continue
    const after = src.slice(m.index + m[0].length, m.index + m[0].length + 3)
    if (/^\s*:/.test(after) && !/\?\s*$/.test(src.slice(Math.max(0, m.index - 30), m.index))) continue // clave de objeto
    if (/\b(?:id|key|value|type|mode|kind|status|role|tab_type)\s*:\s*$/.test(src.slice(Math.max(0, m.index - 20), m.index))) continue // identificador, no texto
    const t = visible(body.replace(/\$\{[^}]*\}/g, '{…}')); if (t) anota(rel, 'S', t)
  }
}

// Claves usadas con tr('…') / _('…') que no están en el diccionario
const sinTraducir = new Map()
for (const file of files) {
  const rel = relOf(file)
  if (rel === 'src/i18n.js') continue
  const src = fs.readFileSync(file, 'utf8')
  for (const m of src.matchAll(/\b(?:tr|trf|_)\(\s*(['"])((?:\\.|(?!\1).)*)\1/g)) {
    let key; try { key = new Function(`return ${m[1]}${m[2]}${m[1]}`)() } catch { key = m[2] }
    if (es[key] === undefined && !NEUTRO.test(key)) sinTraducir.set(key, rel)
  }
}

const total = Object.values(pendientes).reduce((n, m) => n + m.size, 0)
if (LISTA) {
  const out = Object.fromEntries(Object.entries(pendientes).sort((a, b) => b[1].size - a[1].size).map(([f, m]) => [f, [...m].map(([t, k]) => `${k} ${t}`)]))
  console.log(JSON.stringify(out, null, 1))
  if (sinTraducir.size) console.log('CLAVES SIN TRADUCCIÓN:', JSON.stringify([...sinTraducir], null, 1))
  process.exit(0)
}
if (total || sinTraducir.size) {
  for (const [f, m] of Object.entries(pendientes)) console.log(`✗ ${f}: ${[...m.keys()].slice(0, 5).map(t => `«${t}»`).join(', ')}${m.size > 5 ? ` y ${m.size - 5} más` : ''}`)
  for (const [k, f] of sinTraducir) console.log(`✗ clave sin traducción al castellano: «${k}» (${f})`)
  console.log(`\nFALLO: ${total} textos visibles sin traducir en ${Object.keys(pendientes).length} archivos; ${sinTraducir.size} claves sin traducción.`)
  process.exit(1)
}
// El cambio de idioma funciona en caliente: tr() sigue al idioma actual
const { tr, trf, setCurrentLang, getCurrentLang } = await import('../src/i18n.js')
const okIdioma = getCurrentLang() === 'es' && tr('Close') === 'Cerrar' &&
  (setCurrentLang('en'), tr('Close') === 'Close' && trf('{n} runs', { n: 3 }) === '3 runs') &&
  (setCurrentLang('es'), trf('{n} runs', { n: 3 }) === '3 ejecuciones')
const vacios = Object.entries(es).filter(([, v]) => typeof v !== 'string' || !v.trim()).map(([k]) => k)
if (!okIdioma || vacios.length) {
  console.log(`FALLO: ${!okIdioma ? 'tr() no sigue al idioma actual' : ''} ${vacios.length ? `traducciones vacías: ${vacios.join(', ')}` : ''}`)
  process.exit(1)
}
// Las carpetas y archivos de /admin y de la invitación tienen que estar en la revisión (no excluidos)
const OBLIGATORIOS = ['src/pages/', 'src/pages/AdminPanel.jsx', 'src/pages/AdminUsersLocal.jsx', 'src/pages/InvitationsPanel.jsx', 'src/pages/InvitationPage.jsx', 'src/lib/invitations.js', 'src/components/ExportDataDialog.jsx', 'src/components/ui/']
const revisados = new Set(files.map(relOf).filter(r => !ARCHIVOS_EXCLUIDOS[r]))
const faltan = OBLIGATORIOS.filter(o => o.endsWith('/') ? ![...revisados].some(r => r.startsWith(o)) : !revisados.has(o))
if (faltan.length) { console.log(`FALLO: no se revisan: ${faltan.join(', ')}`); process.exit(1) }

// Todos los errores del servidor (httpError('…')) tienen su versión en inglés
const { traducirError } = await import('../server/textos.mjs')
const SERVER = path.join(ROOT, 'server')
const sinIngles = []
for (const f of fs.readdirSync(SERVER).filter(f => f.endsWith('.mjs'))) {
  const src = fs.readFileSync(path.join(SERVER, f), 'utf8')
  for (const m of src.matchAll(/httpError\(\d+,\s*(['`])((?:\\.|(?!\1).)*)\1/g)) {
    // los ${…} se prueban con un valor de ejemplo
    const msg = m[2].replace(/\$\{[^}]*\}/g, 'X1')
    if (/^(?:duplicate key|JSON object requested)/.test(msg)) continue // ya en inglés
    if (traducirError(msg, 'en') === msg) sinIngles.push(`${f}: ${msg}`)
  }
}
if (sinIngles.length) { console.log(`FALLO: errores del servidor sin inglés:\n  ${sinIngles.join('\n  ')}`); process.exit(1) }
if (traducirError('Solo para administradores.', 'es') !== 'Solo para administradores.') { console.log('FALLO: en castellano el error no debe cambiar'); process.exit(1) }

// El correo de invitación sale en el idioma de la invitación
globalThis.window ||= { location: { protocol: 'http:', hostname: 'pc', port: '5173' } }
const { invitationMailto } = await import('../src/lib/invitations.js')
const correo = (idioma) => decodeURIComponent(invitationMailto({ email: 'a@b.es', link: 'http://x/invitacion/t', role: 'member', lab: 'Lab', adminName: 'Ada', caduca: '2026-12-20T00:00:00Z', idioma }))
const cEn = correo('en'), cEs = correo('es')
const okCorreo = /subject=Invitation to Lab in SVNote/.test(cEn) && /invites you/.test(cEn) && /as Member/.test(cEn) && /20\/12\/2026/.test(cEn) &&
  /subject=Invitación a Lab en SVNote/i.test(cEs) && !/invites you|Member\b/.test(cEs) && /20\/12\/2026/.test(cEs)
if (!okCorreo) { console.log('FALLO: el correo de invitación no sale en su idioma:\n', cEn, '\n', cEs); process.exit(1) }

// Textos que salían en castellano con la app en inglés
const TRAMPAS = [
  [/\}\s+de\s+\{/, '«20 de 20» escrito a mano (usar trf(\'{n} of {m}\'))'],
  [/['"`]\s*p\. ej\.|['"`]ej\. \d/, '«p. ej.» escrito a mano (usar _(\'e.g.\'))'],
  [/label: `eq \$\{(?:m\[1\]|k\.slice)/, '«eq catalizador»: el papel sale sin traducir'],
  [/label: f\.label \|\| CHAR_LABELS/, 'etiqueta guardada («Punto de fusión», «Aspecto») antes que la traducida'],
]
const trampas = []
for (const f of files) {
  if (ARCHIVOS_EXCLUIDOS[relOf(f)]) continue
  const src = fs.readFileSync(f, 'utf8')
  for (const [re, motivo] of TRAMPAS) if (re.test(src)) trampas.push(`${relOf(f)}: ${motivo}`)
}
if (trampas.length) { console.log(`FALLO:\n  ${trampas.join('\n  ')}`); process.exit(1) }
const { t: tDic } = await import('../src/i18n.js')
const okTextos = tDic('{n} of {m}', 'es') === '{n} de {m}' && tDic('e.g.', 'es') === 'p. ej.' &&
  tDic('Melting point (mp)', 'es') !== 'Melting point (mp)' && tDic('Appearance', 'es') !== 'Appearance' && tDic('Catalyst', 'es') === 'Catalizador'
if (!okTextos) { console.log('FALLO: faltan traducciones de «X of Y», «e.g.», punto de fusión, aspecto o catalizador'); process.exit(1) }
console.log('  ✓ «20 de 20», «p. ej. 400», «Punto de fusión», «Aspecto» y «eq catalizador» siguen el idioma')

// EM, avisos de arrastrar y soltar, MW del PDF y del CSV, fechas del PDF
const { dateText } = await import('../src/i18n.js')
const { dndAccessibility, dndItemAttributes } = await import('../src/lib/dndA11y.js')
const { runsToCsv } = await import('../src/lib/export/csv.js')
const fallo9 = []
const { HISTORY_PHRASES } = await import('../src/lib/history.js')
const histSinTraducir = HISTORY_PHRASES.filter(k => tDic(k, 'es') === k)
if (histSinTraducir.length) fallo9.push('frases del historial sin traducir: ' + histSinTraducir.join(' | '))
if (tDic('MS', 'es') !== 'EM' || tDic('MS', 'en') !== 'MS') fallo9.push('la pestaña MS no es «EM» en castellano')
setCurrentLang('es', { silent: true })
const dndEs = dndAccessibility()
const avisos = [dndEs.screenReaderInstructions.draggable, ...Object.values(dndEs.announcements).map(f => f({ active: { id: 'x' }, over: { id: 'y' } })), dndItemAttributes().roleDescription]
if (avisos.some(t => /draggable|droppable|pick up|dropped|item/i.test(t))) fallo9.push('avisos de arrastrar en inglés: ' + avisos.join(' | '))
setCurrentLang('en', { silent: true })
if (!/pick up/i.test(dndAccessibility().screenReaderInstructions.draggable)) fallo9.push('avisos de arrastrar: falta el inglés')
const datos = { runs: [{ id: 'r', nombre: 'E1', tabla: { rows: [{ name: 'Morfolina', mw: '87.12', amount: '52.3', unit: 'mg', role: 'reactivo' }] } }] }
const csvEn = runsToCsv(datos, (k) => tDic(k, 'en')), csvEs = runsToCsv(datos, (k) => tDic(k, 'es'))
if (!csvEn.includes('MW (g/mol)') || csvEn.includes('PM (g/mol)') || !csvEs.includes('PM (g/mol)')) fallo9.push('CSV: «MW (g/mol)» en inglés y «PM (g/mol)» en castellano')
const pdfSrc = fs.readFileSync(path.join(ROOT, 'src/components/ExportPDF.jsx'), 'utf8')
if (/PM \(g\/mol\)/.test(pdfSrc) || !/dateText\(/.test(pdfSrc)) fallo9.push('PDF: la cabecera PM fija o las fechas sin el idioma')
if (dateText('2026-12-11', 'en') !== '11 Dec 2026' || dateText('2026-12-11', 'es') !== '11 dic 2026') fallo9.push(`fechas: ${dateText('2026-12-11', 'en')} / ${dateText('2026-12-11', 'es')}`)
setCurrentLang('es', { silent: true })
if (fallo9.length) { console.log('FALLO:\n  ' + fallo9.join('\n  ')); process.exit(1) }
console.log('  ✓ «EM» en castellano, avisos de arrastrar y soltar traducidos, «MW (g/mol)» en el PDF y el CSV en inglés y fechas del PDF en su idioma («11 Dec 2026» / «11 dic 2026»)')
console.log('  ✓ todo el texto visible de src/ pasa por el traductor')
console.log('  ✓ todas las claves usadas tienen su traducción al castellano')
console.log('  ✓ castellano por defecto; al cambiar el idioma, tr() traduce al momento (es ↔ en)')
console.log('  ✓ ninguna traducción vacía')
console.log(`  ✓ /admin y la invitación (${OBLIGATORIOS.join(', ')}) están en la revisión`)
console.log('  ✓ todos los errores del servidor tienen su versión en inglés (y en castellano no cambian)')
console.log('  ✓ el correo de invitación sale en el idioma de la invitación (asunto, texto, rol y fecha)')
console.log(`\nOK (9 comprobaciones; ${files.length} archivos revisados, ${Object.keys(ARCHIVOS_EXCLUIDOS).length} excluidos con motivo)`)
