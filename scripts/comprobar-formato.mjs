#!/usr/bin/env node
/**
 * Comprueba unas páginas hechas fuera de SVNote ANTES de ponerlas en datos/.
 *
 *   node scripts/comprobar-formato.mjs <carpeta>
 *
 * <carpeta> tiene la misma forma que datos/: paginas/<id>.svnote.json y adjuntos/<id>/…
 * Copia todo a una carpeta temporal, arranca el servidor de verdad (nunca toca datos/),
 * crea una cuenta de administrador y comprueba que:
 *   - el servidor lee todas las páginas y no tiene que arreglar nada al arrancar;
 *   - la jerarquía es buena (cada parent_id existe y es carpeta) y no hay ids repetidos;
 *   - en cada pestaña de molécula, frag_smiles coincide con la molécula frag_idx del dibujo;
 *   - las ejecuciones tienen el rendimiento que calcula la app;
 *   - cada adjunto citado existe y el servidor lo entrega.
 */
import fs from 'node:fs'
import path from 'node:path'
import { contador, carpetaTemporal, arrancarServidor, limpiar } from './lib/servidor-prueba.mjs'
import { fragmentKeys } from '../src/lib/fragTabs.js'
import { withStats } from '../src/lib/runs.js'

const origen = process.argv[2]
if (!origen || !fs.existsSync(path.join(origen, 'paginas'))) {
  console.error('Uso: node scripts/comprobar-formato.mjs <carpeta con paginas/ y adjuntos/>')
  process.exit(2)
}
const ok = contador()
const carpeta = carpetaTemporal('svnote-formato-')
const { datos, tmp } = carpeta
fs.cpSync(origen, datos, { recursive: true })

const ficheros = fs.readdirSync(path.join(datos, 'paginas')).filter(f => f.endsWith('.svnote.json'))
const antes = Object.fromEntries(ficheros.map(f => [f, fs.readFileSync(path.join(datos, 'paginas', f), 'utf8')]))
const paginas = ficheros.map(f => JSON.parse(antes[f]))
const porId = new Map(paginas.map(p => [p.id, p]))

ok(paginas.every((p, i) => ficheros[i] === `${p.id}.svnote.json` && p.formato === 'svnote-pagina' && p.version === 1), 'nombre del fichero = <id>.svnote.json; formato y versión')
const ids = [...paginas.map(p => p.id), ...paginas.flatMap(p => p.tabs.map(t => t.id))]
ok(new Set(ids).size === ids.length, 'ningún id repetido (páginas y pestañas)')
ok(paginas.every(p => typeof p.is_folder === 'boolean'), 'todas llevan is_folder')
ok(paginas.every(p => !p.parent_id || porId.get(p.parent_id)?.is_folder === true), 'cada parent_id existe y es una carpeta')
ok(paginas.filter(p => p.is_folder).every(p => !p.canvas && !p.tabs.length), 'las carpetas no llevan dibujo ni pestañas')

let fragMal = []
for (const p of paginas) {
  const claves = fragmentKeys(p.canvas?.molfile)
  for (const t of p.tabs) if (t.frag_idx >= 0 && t.frag_smiles !== claves[t.frag_idx]) fragMal.push(`${p.title} › ${t.tab_type} (frag ${t.frag_idx})`)
}
ok(!fragMal.length, `frag_smiles = molécula frag_idx del dibujo${fragMal.length ? ': ' + fragMal.join('; ') : ''}`)

let rendMal = []
for (const p of paginas) for (const t of p.tabs) for (const r of t.data?.runs || []) {
  const y = withStats(r).rendimiento
  if ((y ?? null) !== (r.rendimiento ?? null) && Math.abs((y ?? 0) - (r.rendimiento ?? 0)) > 1e-6) rendMal.push(`${p.title} › ${r.nombre || r.batch || r.id}`)
}
ok(!rendMal.length, `rendimiento de cada ejecución = el que calcula la app${rendMal.length ? ': ' + rendMal.join('; ') : ''}`)

const adjuntos = []
const buscar = (v) => { if (Array.isArray(v)) v.forEach(buscar); else if (v && typeof v === 'object') { if (typeof v.path === 'string' && v.path.startsWith('adjuntos/')) adjuntos.push(v.path); Object.values(v).forEach(buscar) } }
paginas.forEach(p => buscar(p.tabs))
ok(adjuntos.every(a => fs.existsSync(path.join(datos, a))), `los ${adjuntos.length} adjuntos citados existen`)

const srv = await arrancarServidor(carpeta)
try {
  await new Promise(r => setTimeout(r, 1500)) // migraciones de arranque
  const cambiadas = ficheros.filter(f => fs.readFileSync(path.join(datos, 'paginas', f), 'utf8') !== antes[f])
  ok(!cambiadas.length, `el servidor no tiene que arreglar nada al arrancar${cambiadas.length ? ' (cambió: ' + cambiadas.join(', ') + ')' : ''}`)
  const admin = srv.cliente()
  await admin.api('POST', '/auth/primer-admin', { email: 'admin@ejemplo.es', password: 'contraseña-larga', full_name: 'Admin' }, { expect: 200 })
  const leidas = (await admin.db({ table: 'pages', op: 'select', scope: 'lab' })).data || []
  ok(paginas.every(p => leidas.some(l => l.id === p.id)), `el servidor entrega las ${paginas.length} páginas`)
  let fallan = []
  for (const a of adjuntos) if ((await admin.api('GET', '/' + a.split('/').map(encodeURIComponent).join('/'))).status !== 200) fallan.push(a)
  ok(!fallan.length, `el servidor entrega los adjuntos${fallan.length ? ' (fallan: ' + fallan.join(', ') + ')' : ''}`)
} finally {
  await srv.parar()
  limpiar(tmp)
}
console.log(`OK (${ok.total()} comprobaciones)`)
