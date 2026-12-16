#!/usr/bin/env node
/**
 * Prueba de los estados de las reacciones.
 *   - En los datos solo va el código; los textos antiguos se convierten al cargar, sin perder nada.
 *   - El texto sale de i18n en todos los sitios (exportaciones, historial…) y cambia con el idioma.
 * Carpeta de datos TEMPORAL.  node scripts/test-estados.mjs [--dejar]
 */
import fs from 'node:fs'
import path from 'node:path'
import * as XLSX from 'xlsx'
import { contador, carpetaTemporal, arrancarServidor, limpiar } from './lib/servidor-prueba.mjs'
import { paginaEjemplo } from './lib/ejemplos.mjs'
import { normalizeStatus, statusInfo, statusLabel, STATUS_OPTIONS } from '../src/lib/status.js'
import { setCurrentLang, t } from '../src/i18n.js'
import { describeChange } from '../src/lib/history.js'
import { buildNotebookHtml, buildNotebookDoc } from '../src/lib/export/notebook.js'
import { buildWorkbook } from '../src/lib/export/workbook.js'

const ok = contador()
const KEEP = process.argv.includes('--dejar')

ok(['draft', 'Borrador', ' BORRADOR '].every(v => normalizeStatus(v) === 'draft') &&
  ['in-progress', 'In progress', 'En curso', 'en progreso'].every(v => normalizeStatus(v) === 'in-progress') &&
  ['complete', 'Completed', 'Complete', 'Completada', 'completado'].every(v => normalizeStatus(v) === 'complete') &&
  ['failed', 'Failed', 'Fallida', 'fallido'].every(v => normalizeStatus(v) === 'failed') &&
  normalizeStatus('otra cosa') === null && normalizeStatus('') === null && normalizeStatus(null) === null,
'normalizeStatus: código o texto (castellano/inglés, mayúsculas, espacios) → código')
setCurrentLang('es')
const es = STATUS_OPTIONS.map(o => o.label).join('|')
const info = statusInfo('complete')
setCurrentLang('en')
const en = STATUS_OPTIONS.map(o => o.label).join('|')
ok(es === 'Borrador|En curso|Completada|Fallida' && en === 'Draft|In progress|Completed|Failed', `los cuatro estados en castellano y en inglés (${es} · ${en})`)
ok(info.label === 'Completed', 'el texto cambia al momento con el idioma (el mismo objeto, leído después)')
setCurrentLang('es')
ok(statusLabel('Completada', 'en') === 'Completed' && statusLabel('in-progress', 'es') === 'En curso' && statusLabel(undefined, 'en') === 'Draft', 'statusLabel con idioma (exportaciones e historial)')
ok(describeChange({ k: 'status', antes: 'draft', despues: 'complete' }, 'Marta', (s) => t(s, 'en'), 'en') === 'Marta changed the status from Draft to Completed' &&
  describeChange({ k: 'status', antes: 'draft', despues: 'Completada' }, 'Marta', (s) => t(s, 'es'), 'es').endsWith('de Borrador a Completada'),
'historial: «cambió el estado de Borrador a Completada» / «from Draft to Completed»')

const bundle = { generado: '2026-12-10T10:00:00Z', persona: { nombre: 'Marta' }, personas: {}, paginas: [{ ...paginaEjemplo({ parent_id: null }), status: 'in-progress' }] }
const html = (lang) => buildNotebookHtml(bundle, { lang })
// Word: el .doc es MIME con el HTML en base64 → se saca y se lee
const doc = (lang) => { const mime = buildNotebookDoc(bundle, { lang }); const b64 = mime.split('cuaderno.htm\r\n\r\n')[1].split('\r\n\r\n--')[0].replace(/\r\n/g, ''); return Buffer.from(b64, 'base64').toString('utf8') }
ok(html('es').includes('En curso') && html('en').includes('In progress') && !html('en').includes('En curso'), 'PDF: el estado en el idioma de la exportación')
ok(doc('es').includes('En curso') && doc('en').includes('In progress') && !doc('en').includes('En curso'), 'Word: el estado en el idioma de la exportación')
const resumen = (lang) => XLSX.utils.sheet_to_json(buildWorkbook(bundle, XLSX, { lang }).Sheets[lang === 'en' ? 'Summary' : 'Resumen'], { header: 1 })
ok(resumen('es')[0][3] === 'Estado' && resumen('es')[1][3] === 'En curso' && resumen('en')[0][3] === 'Status' && resumen('en')[1][3] === 'In progress', 'Excel: columna Estado/Status traducida')

const carpeta = carpetaTemporal('svnote-estados-')
const { datos } = carpeta
fs.mkdirSync(path.join(datos, 'paginas'), { recursive: true })
const antes = { a: 'Completada', b: 'In progress', c: 'Fallida', d: 'Draft', e: 'complete', f: null, g: 'cosa rara' }
const ids = {}
Object.entries(antes).forEach(([k, status], i) => {
  const id = `00000000-0000-4000-8000-00000000000${i + 1}`
  ids[k] = id
  const p = { ...paginaEjemplo({ id, autor: 'u-x', parent_id: null, batch: `X-00${i + 1}` }), status, tabs: [] }
  fs.writeFileSync(path.join(datos, 'paginas', `${id}.svnote.json`), JSON.stringify(p))
})
const leer = (k) => JSON.parse(fs.readFileSync(path.join(datos, 'paginas', `${ids[k]}.svnote.json`), 'utf8'))
const lab = () => JSON.parse(fs.readFileSync(path.join(datos, 'laboratorio.json'), 'utf8'))

let srv = await arrancarServidor(carpeta)
try {
  ok(leer('a').status === 'complete' && leer('b').status === 'in-progress' && leer('c').status === 'failed' && leer('d').status === 'draft', 'al cargar: los textos pasan al código (castellano e inglés)')
  ok(leer('a').status_antes === 'Completada' && leer('b').status_antes === 'In progress', 'no se pierde nada: lo de antes queda en status_antes')
  ok(leer('e').status === 'complete' && leer('e').status_antes === undefined && leer('f').status === null, 'lo que ya era código (o vacío) no se toca')
  ok(leer('g').status === null && leer('g').status_antes === 'cosa rara', 'un texto que no se reconoce: estado vacío (Borrador) y el original guardado')
  const m = lab().migraciones_estados
  ok(m?.length === 1 && m[0].paginas === 5 && m[0].cambios.some(c => c.antes === 'Completada' && c.ahora === 'complete') && m[0].cambios.some(c => c.sin_reconocer), 'apuntado en laboratorio.json (migraciones_estados: qué página, antes y ahora)')
} finally { await srv.parar() }

srv = await arrancarServidor(carpeta)
try {
  ok(lab().migraciones_estados.length === 1, 'al arrancar otra vez no hay nada que convertir (no se apunta de nuevo)')
  const ada = srv.cliente()
  await ada.api('POST', '/auth/primer-admin', { email: 'ada.lovelace@example.org', password: 'example-pass-ada', full_name: 'Ada' }, { expect: 200 })
  const P = (await ada.db({ table: 'pages', op: 'insert', values: { title: 'Heck', status: 'Completada' }, returning: true })).data[0]
  ok(P.status === 'complete', 'al crear una página con el estado como texto se guarda el código')
  await ada.db({ table: 'pages', op: 'update', values: { status: 'En curso' }, filters: [{ col: 'id', op: 'eq', val: P.id }] })
  const enDisco = JSON.parse(fs.readFileSync(path.join(datos, 'paginas', `${P.id}.svnote.json`), 'utf8'))
  ok(enDisco.status === 'in-progress', 'y al cambiarlo, también (en disco: in-progress)')
  console.log(`\nOK (${ok.total()} comprobaciones)`)
} finally {
  await srv.parar()
  limpiar(carpeta.tmp, KEEP)
}
