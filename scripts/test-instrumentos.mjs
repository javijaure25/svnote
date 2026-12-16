#!/usr/bin/env node
/**
 * Archivos de los equipos: se detecta bien el tipo de cada uno (solo para el
 * icono y el programa; SVNote no lee su contenido). Usa pruebas-instrumentos/ (la crea si falta;
 * está en .gitignore). También: el .zip que hace la app de una carpeta guarda todo tal cual.
 *   node scripts/test-instrumentos.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import { contador, ROOT } from './lib/servidor-prueba.mjs'
import { crearPruebasInstrumentos } from './lib/pruebas-instrumentos.mjs'
import { detectFileType, groupOf, zipEntryNames, makeStoredZip, typeOfFile } from '../src/lib/instrumentFiles.js'
import { readZip } from '../server/zip.mjs'

const ok = contador()
const RAIZ = path.join(ROOT, 'pruebas-instrumentos')
const casos = crearPruebasInstrumentos(RAIZ)
const nombresDe = (dir) => {
  const out = []
  const walk = (d, pre) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.isDirectory()) walk(path.join(d, e.name), `${pre}${e.name}/`); else out.push(`${pre}${e.name}`) } }
  walk(dir, `${path.basename(dir)}/`)
  return out
}
for (const c of casos) {
  const nombre = path.basename(c.ruta)
  let entries = null
  if (c.carpeta) entries = nombresDe(c.ruta)
  else if (/\.zip$/i.test(nombre)) entries = zipEntryNames(fs.readFileSync(c.ruta))
  const tipo = detectFileType(c.carpeta ? `${nombre}.zip` : nombre, { entries, tab: c.tab })
  ok(tipo === c.tipo, `${path.relative(RAIZ, c.ruta)}${c.carpeta ? '/ (carpeta)' : ''} → ${tipo}${tipo === c.tipo ? '' : ` (se esperaba ${c.tipo})`}`)
  if (c.grupo) ok(groupOf(tipo, c.tab) === c.grupo, `  y su grupo para «Abrir con…» es el de la pestaña (${c.grupo})`)
}
// El .zip de una carpeta (como lo hace la app al soltarla) guarda todo tal cual
const dir = casos[0].ruta
const files = nombresDe(dir).map(n => ({ name: n, data: new Uint8Array(fs.readFileSync(path.join(path.dirname(dir), ...n.split('/')))) }))
const zip = makeStoredZip(files)
const leidos = readZip(Buffer.from(zip))
ok(leidos.length === files.length && leidos.every((e, i) => e.name === files[i].name && Buffer.compare(e.data, Buffer.from(files[i].data)) === 0), `el .zip de una carpeta guarda sus ${files.length} archivos sin cambiar ni un byte`)
ok(zipEntryNames(zip.slice(zip.length - 300)).length === files.length || zipEntryNames(zip).length === files.length, 'los nombres de dentro se leen del índice del .zip')
// Adjuntos antiguos (sin tipo guardado): se deduce del nombre
ok(typeOfFile({ name: 'viejo.jdx' }, 'rmn') === 'jcamp' && typeOfFile({ name: 'x.zip', ftype: 'nmr-bruker' }) === 'nmr-bruker', 'los adjuntos antiguos toman el tipo de su nombre; los nuevos lo llevan guardado')
console.log(`\nOK (${ok.total()} comprobaciones)`)
