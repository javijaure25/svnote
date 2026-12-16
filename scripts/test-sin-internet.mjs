#!/usr/bin/env node
/**
 * Sin cargas de internet: la app solo habla con PubChem, CrossRef y OPSIN. Los demás
 * enlaces (doi.org, CCDC…) son enlaces que abre el usuario, no cargas. Sin navegador.
 *   node scripts/test-sin-internet.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import { contador, ROOT } from './lib/servidor-prueba.mjs'

const ok = contador()
const PERMITIDOS = ['pubchem.ncbi.nlm.nih.gov', 'api.crossref.org', 'www.ebi.ac.uk']
const ENLACES = ['doi.org', 'www.ccdc.cam.ac.uk', 'www.w3.org'] // href de enlaces y espacios de nombres de SVG

const archivos = []
;(function walk(d) {
  if (!fs.existsSync(d)) return
  for (const f of fs.readdirSync(d)) {
    const p = path.join(d, f)
    if (fs.statSync(p).isDirectory()) walk(p)
    else if (/\.(jsx?|mjs|css|html|svg|json)$/.test(f)) archivos.push(p)
  }
})(path.join(ROOT, 'src'))
;(function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else archivos.push(p) } })(path.join(ROOT, 'public'))
archivos.push(path.join(ROOT, 'index.html'))

const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')
ok(!/<script[^>]+src=["']https?:/i.test(html), 'index.html no carga scripts de internet (antes: js.puter.com/v2/)')
ok(!fs.existsSync(path.join(ROOT, 'public/ketcher')), 'sin public/ketcher (copia de Ketcher sin usar que cargaba React de esm.sh)')

const raros = []
for (const f of archivos) {
  const txt = fs.readFileSync(f, 'utf8')
  for (const m of txt.matchAll(/https?:\/\/([a-z0-9.-]+)/gi)) {
    const host = m[1].toLowerCase()
    if (!PERMITIDOS.includes(host) && !ENLACES.includes(host)) raros.push(`${path.relative(ROOT, f)}: ${host}`)
  }
}
ok(raros.length === 0, `src/, public/ e index.html solo nombran PubChem, CrossRef, OPSIN y enlaces${raros.length ? ': ' + raros.join(', ') : ''}`)

console.log(`\nOK (${ok.total()} comprobaciones)`)
