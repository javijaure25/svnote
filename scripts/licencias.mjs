#!/usr/bin/env node
/**
 * Cuenta las licencias de los paquetes que van dentro de la app (sin los de desarrollo)
 * y escribe la tabla para THIRD_PARTY_NOTICES.md.
 *
 *   node scripts/licencias.mjs
 *
 * Un paquete = un nombre@versión distinto de `npm ls --omit=dev --all`.
 * Si un paquete no declara licencia en su package.json, se mira su fichero LICENSE.
 */
import { execSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

// npm ls sale con error si algún paquete tiene una versión distinta de la pedida
// (p. ej. draft-js dentro de Ketcher), pero la lista que da es buena
let salida
try {
  salida = execSync('npm ls --omit=dev --all --parseable', { cwd: ROOT, encoding: 'utf8', maxBuffer: 1e8, stdio: ['ignore', 'pipe', 'ignore'] })
} catch (e) {
  salida = e.stdout
}
const carpetas = [...new Set(salida.trim().split(/\r?\n/).slice(1))]

function licenciaDelFichero(dir) {
  const f = fs.readdirSync(dir).find(n => /^licen[cs]e/i.test(n))
  if (!f) return null
  const t = fs.readFileSync(path.join(dir, f), 'utf8')
  if (/Apache License[\s\S]*Version 2\.0/.test(t)) return 'Apache-2.0'
  if (/Permission is hereby granted, free of charge/.test(t)) return 'MIT'
  if (/Permission to use, copy, modify, and\/or distribute/.test(t)) return 'ISC'
  return null
}

const paquetes = new Map() // nombre@versión → { nombre, licencia }
for (const dir of carpetas) {
  let pj
  try { pj = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')) } catch { continue }
  let lic = pj.license
  if (lic && typeof lic === 'object') lic = lic.type
  if (!lic && Array.isArray(pj.licenses)) lic = pj.licenses.map(l => l.type || l).join(' OR ')
  if (!lic) {
    const delFichero = licenciaDelFichero(dir)
    lic = delFichero ? `${delFichero} (in its LICENSE file; not declared in package.json)` : '(unknown)'
  }
  paquetes.set(`${pj.name}@${pj.version}`, { nombre: pj.name, licencia: lic })
}

const porLicencia = new Map()
for (const { nombre, licencia } of paquetes.values()) {
  if (!porLicencia.has(licencia)) porLicencia.set(licencia, [])
  porLicencia.get(licencia).push(nombre)
}

// Nombres repetidos con licencias distintas (dos versiones): se distinguen con la versión
const licenciasDe = new Map()
for (const { nombre, licencia } of paquetes.values()) {
  if (!licenciasDe.has(nombre)) licenciasDe.set(nombre, new Set())
  licenciasDe.get(nombre).add(licencia)
}
const etiqueta = (nombre, licencia) => {
  if (licenciasDe.get(nombre).size < 2) return nombre
  const v = [...paquetes].find(([, p]) => p.nombre === nombre && p.licencia === licencia)[0].split('@').pop()
  return `${nombre} ${v}`
}

const filas = [...porLicencia].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
console.log(`## All runtime packages, by license (${paquetes.size} in total)\n`)
console.log(`Counted with \`node scripts/licencias.mjs\` on ${new Date().toISOString().slice(0, 10)}.\n`)
console.log('| License | Packages |')
console.log('|---|---|')
for (const [lic, nombres] of filas) {
  const lista = nombres.length > 20 ? '' : ` (${[...new Set(nombres.map(n => etiqueta(n, lic)))].sort().join(', ')})`
  console.log(`| ${lic} | ${nombres.length}${lista} |`)
}
