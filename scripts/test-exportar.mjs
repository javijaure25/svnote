#!/usr/bin/env node
/**
 * Prueba de «Exportar datos». Para cada formato genera el archivo
 * con datos de ejemplo y comprueba que se abre o se lee bien. Carpeta TEMPORAL.
 *   node scripts/test-exportar.mjs [--dejar]
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import * as XLSX from 'xlsx'
import { contador, carpetaTemporal, arrancarServidor, limpiar, invitarYEntrar } from './lib/servidor-prueba.mjs'
import { paginaEjemplo, ID_REACCION, ID_PROYECTO } from './lib/ejemplos.mjs'
import { readZip, makeZip, crc32 } from '../server/zip.mjs'
import { buildNotebookHtml, buildNotebookDoc } from '../src/lib/export/notebook.js'
import { buildWorkbook, sheetName } from '../src/lib/export/workbook.js'
import { buildSvn } from '../src/lib/export/svn.js'

const ok = contador()
const KEEP = process.argv.includes('--dejar')
const carpeta = carpetaTemporal()
const { datos, tmp } = carpeta
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

ok(crc32(Buffer.from('123456789')) === 0xCBF43926, 'CRC-32 propio (valor de referencia 123456789 → CBF43926)')
const z = readZip(makeZip([{ name: 'a/ñandú.txt', data: 'hola '.repeat(1000) }, { name: 'b.bin', data: crypto.randomBytes(300) }]))
ok(z.length === 2 && z[0].name === 'a/ñandú.txt' && z[0].data.toString() === 'hola '.repeat(1000), 'ZIP: deflate + nombres UTF-8, se vuelve a leer igual')

// ── Datos: Marta (miembro) con un proyecto, la reacción de ejemplo y adjuntos; Ada admin ──
const MARTA = crypto.randomUUID()
const srv0 = await arrancarServidor(carpeta)
const ada = srv0.cliente()
await ada.api('POST', '/auth/primer-admin', { email: 'ada.lovelace@example.org', password: 'example-pass-ada', full_name: 'Ada' }, { expect: 200 })
await srv0.parar()
const u = JSON.parse(fs.readFileSync(path.join(datos, 'usuarios.json'), 'utf8'))
u.usuarios.push({ id: MARTA, email: 'marta@lab.es', role: 'member', created_at: '2026-02-01T00:00:00Z', perfil: { full_name: 'Marta Fernández' } })
fs.writeFileSync(path.join(datos, 'usuarios.json'), JSON.stringify(u))
const escribir = (p) => fs.writeFileSync(path.join(datos, 'paginas', `${p.id}.svnote.json`), JSON.stringify(p))
escribir(paginaEjemplo({ autor: MARTA }))
escribir({ formato: 'svnote-pagina', version: 1, id: ID_PROYECTO, user_id: MARTA, autor: MARTA, title: 'Acoplamientos', parent_id: null, position: 1, tabs: [] })
const OTRO = crypto.randomUUID()
escribir({ formato: 'svnote-pagina', version: 1, id: OTRO, user_id: MARTA, autor: MARTA, title: 'Otro proyecto', parent_id: null, position: 2, tabs: [{ id: 'n', frag_idx: -1, tab_type: 'notes', data: { text: 'otra' } }] })
fs.mkdirSync(path.join(datos, 'adjuntos', ID_REACCION), { recursive: true })
fs.writeFileSync(path.join(datos, 'adjuntos', ID_REACCION, '1H.jdx'), '##TITLE=1H\n##XYDATA=(X++(Y..Y))\n')
fs.writeFileSync(path.join(datos, 'adjuntos', ID_REACCION, 'tlc.png'), Buffer.from(PNG, 'base64'))

const srv = await arrancarServidor(carpeta)
try {
  const admin = srv.cliente()
  await admin.api('POST', '/auth/entrar', { email: 'ada.lovelace@example.org', password: 'example-pass-ada' }, { expect: 200 })
  const marta = srv.cliente()
  await marta.api('POST', '/auth/entrar', { email: 'marta@lab.es', password: 'contraseña-marta' }, { expect: 200 })
  const luis = await invitarYEntrar(srv, admin, { email: 'luis@lab.es', nombre: 'Luis' })

  await luis.api('GET', `/exportar/datos?usuario=${MARTA}`, undefined, { expect: 403 })
  await luis.api('GET', `/exportar/zip?usuario=${MARTA}`, undefined, { expect: 403 })
  ok(true, 'un miembro no exporta los datos de otra persona (403)')
  let r = await marta.api('GET', '/exportar/datos', undefined, { expect: 200 })
  ok(r.body.persona.id === MARTA && r.body.paginas.length === 3, 'cada uno exporta los suyos (todo: 3 páginas)')
  r = await admin.api('GET', `/exportar/datos?usuario=${MARTA}&proyectos=${ID_PROYECTO}`, undefined, { expect: 200 })
  const bundle = r.body
  ok(bundle.paginas.length === 2 && bundle.paginas.every(p => [ID_PROYECTO, ID_REACCION].includes(p.id)), 'el admin exporta los de cualquiera; solo el proyecto elegido')

  const res = await fetch(`${srv.base}/api/exportar/zip?usuario=${MARTA}&proyectos=${ID_PROYECTO}`, { headers: { Cookie: admin.cookie } })
  ok(res.status === 200 && res.headers.get('content-type') === 'application/zip' && /attachment/.test(res.headers.get('content-disposition')), 'ZIP: se descarga como application/zip')
  const zipBuf = Buffer.from(await res.arrayBuffer())
  const zipFile = path.join(tmp, 'export.zip')
  fs.writeFileSync(zipFile, zipBuf)
  const entries = readZip(zipBuf)
  const byName = Object.fromEntries(entries.map(e => [e.name, e.data]))
  ok(byName['LEEME.txt'] && byName['indice.json'] && byName['inventario.json'] && byName['catalogo.json'], 'ZIP: LEEME, índice, inventario y catálogo')
  const indice = JSON.parse(byName['indice.json'])
  ok(indice.paginas.length === 2 && indice.paginas.every(p => byName[p.archivo]), 'ZIP: el índice apunta a cada página')
  const pj = JSON.parse(byName[`paginas/${ID_REACCION}.svnote.json`])
  ok(pj.formato === 'svnote-pagina' && pj.tabs.length === paginaEjemplo().tabs.length, 'ZIP: cada página en JSON, entera (formato de datos/paginas)')
  ok(byName[`adjuntos/${ID_REACCION}/1H.jdx`]?.toString() === '##TITLE=1H\n##XYDATA=(X++(Y..Y))\n' && byName[`adjuntos/${ID_REACCION}/tlc.png`]?.toString('base64') === PNG, 'ZIP: los adjuntos como archivos, idénticos')
  ok(indice.paginas.find(p => p.id === ID_REACCION).adjuntos.length === 2, 'ZIP: el índice lista los adjuntos de cada página')
  const tar = process.platform === 'win32' ? 'C:\\Windows\\System32\\tar.exe' : 'bsdtar'
  const lst = spawnSync(tar, ['-tf', zipFile], { encoding: 'utf8' })
  if (lst.status === 0) ok(lst.stdout.includes(`paginas/${ID_REACCION}.svnote.json`) && lst.stdout.includes('LEEME.txt'), 'ZIP: otro programa (tar de Windows) lo abre y lista su índice')
  else console.log('  (sin bsdtar: no se comprueba con un programa externo)')
  const resEn = await fetch(`${srv.base}/api/exportar/zip?lang=en`, { headers: { Cookie: marta.cookie } })
  ok(readZip(Buffer.from(await resEn.arrayBuffer())).some(e => e.name === 'README.txt'), 'ZIP: en inglés, README.txt')

  const html = buildNotebookHtml(bundle, { lang: 'es', format: 'pdf' })
  fs.writeFileSync(path.join(tmp, 'cuaderno.html'), html)
  ok(html.startsWith('<!DOCTYPE html>') && html.includes('<title>Cuaderno de Marta Fernández</title>'), 'PDF: «Cuaderno de <nombre>»')
  ok(/@page\s*\{\s*size:\s*A4/.test(html) && html.includes('window.print()'), 'PDF: CSS de impresión A4 y window.print()')
  const secciones = html.match(/<section class="rx" id="rx-([^"]+)">/g) || []
  ok(secciones.length === 1 && html.includes(`href="#rx-${ID_REACCION}"`), 'PDF: índice al principio y una página por reacción, enlazadas')
  ok((html.match(/<section/g) || []).length === (html.match(/<\/section>/g) || []).length, 'PDF: HTML bien cerrado')
  for (const s of ['Esquema', 'Ejecuciones', 'Rendimientos', 'Caracterización', 'Procedimiento', 'Notas', '4-Bromoanisol', '80 °C', '91.0 %']) {
    if (!html.includes(s)) throw new Error(`FALLO: el PDF no incluye «${s}»`)
  }
  ok(true, 'PDF: esquema, ejecuciones, condiciones, rendimientos, caracterización, procedimiento y notas')
  ok(html.includes('Cerrada por Marta el 06/12/2026') && html.includes('a'.repeat(64)), 'PDF: la ejecución cerrada sale con su firma (usuario, fecha y huella)')
  ok(buildNotebookHtml(bundle, { lang: 'en' }).includes('Notebook of Marta Fernández'), 'PDF: también en inglés')

  const doc = buildNotebookDoc(bundle, { lang: 'es', pngs: { [ID_REACCION]: `data:image/png;base64,${PNG}` } })
  fs.writeFileSync(path.join(tmp, 'cuaderno.doc'), doc)
  const boundary = /boundary="([^"]+)"/.exec(doc)[1]
  const parts = doc.split(`--${boundary}`).slice(1, -1).map(p => {
    const [head, ...body] = p.trim().split('\r\n\r\n')
    return { head, body: body.join('\r\n\r\n') }
  })
  const htmlPart = parts.find(p => p.head.includes('text/html'))
  const docHtml = Buffer.from(htmlPart.body.replace(/\s+/g, ''), 'base64').toString('utf8')
  const img = /<img class="scheme" src="([^"]+)"/.exec(docHtml)?.[1]
  const imgPart = parts.find(p => p.head.includes('image/png'))
  ok(doc.startsWith('MIME-Version: 1.0') && docHtml.includes('urn:schemas-microsoft-com:office:word'), 'Word: MHTML con HTML de Word')
  ok(img && imgPart.head.includes(`Content-Location: file:///C:/SVNote/cuaderno/${img}`), 'Word: la imagen del esquema apunta a una parte incrustada')
  ok(Buffer.from(imgPart.body.replace(/\s+/g, ''), 'base64').subarray(1, 4).toString() === 'PNG', 'Word: la estructura va como PNG incrustado')
  ok(docHtml.includes('Cuaderno de Marta Fernández') && docHtml.includes('4-Bromoanisol') && !docHtml.includes('window.print'), 'Word: el mismo contenido (sin imprimir solo)')

  const wb = buildWorkbook(bundle, XLSX, { lang: 'es' })
  const xbuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })
  fs.writeFileSync(path.join(tmp, 'cuaderno.xlsx'), xbuf)
  const wb2 = XLSX.read(xbuf, { type: 'buffer' })
  ok(wb2.SheetNames[0] === 'Resumen' && wb2.SheetNames.length === 2, 'Excel: se lee con la librería; hoja Resumen + una por reacción')
  const resumen = XLSX.utils.sheet_to_json(wb2.Sheets.Resumen, { header: 1 })
  ok(resumen[0].slice(0, 6).join('|') === 'Reacción|Proyecto|Batch|Estado|Fecha|Rendimiento (%)' && resumen.length === 3, 'Excel: resumen (reacción, batch, estado, fecha, rendimiento), una fila por ejecución')
  ok(resumen[1][2] === 'MFG-001' && resumen[1][3] === 'Completada' && resumen[2][5] === 91, 'Excel: batch, estado (traducido) y rendimiento de cada ejecución')
  const hoja = XLSX.utils.sheet_to_json(wb2.Sheets[wb2.SheetNames[1]], { header: 1 })
  ok(hoja.some(row => row[0] === '4-Bromoanisol' && row[5] === 1) && hoja.some(row => row.includes('mmol')), 'Excel: la hoja de la reacción tiene sus tablas de estequiometría (eq numérico)')
  const used = new Set()
  ok(sheetName('a/b*c?[d]:e\\f'.repeat(5), used).length <= 31 && sheetName('X', used) === 'X' && sheetName('x', used) === 'x (2)', 'Excel: nombres de hoja válidos y sin repetir')

  const svn = JSON.parse(JSON.stringify(buildSvn(bundle)))
  ok(svn.version === '1.0' && svn.pages.length === 1 && svn.pages[0].children[0].id === ID_REACCION, '.svn: el árbol de páginas del formato de siempre')
  ok(svn.canvases[ID_REACCION] === '$RXN\n' && svn.batches[ID_REACCION] === 'MFG-001', '.svn: estructuras y batch')
  ok(svn.tabs[`${ID_REACCION}::-1`].some(t => t.type === 'reaction-data') && svn.tabs[`${ID_REACCION}::2`].some(t => t.type === 'characterization'), '.svn: pestañas por fragmento (las que lee «Abrir archivo…»)')
  ok(!JSON.stringify(svn.tabs).includes('NO DEBE SALIR'), '.svn: sin las pestañas borradas')

  console.log(`\nOK (${ok.total()} comprobaciones)`)
} finally {
  await srv.parar()
  limpiar(carpeta.tmp, KEEP)
}
