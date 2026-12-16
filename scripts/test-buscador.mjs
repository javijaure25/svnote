#!/usr/bin/env node
/**
 * Buscador de moléculas. Antes daba siempre 0 resultados.
 * Los tres casos: por nombre («Morfolina»), por fórmula («C4H9NO») y por subestructura
 * («C1COCCN1»), en reacciones, Scope e inventario. Primero con el módulo (datos del servidor)
 * y después en la app, con Chrome sin ventana.   node scripts/test-buscador.mjs [--dejar]
 * El MISMO nombre en la tabla, el esquema y los chips (el de la tabla si existe y, si no,
 * el de PubChem); el Buscador encuentra por CUALQUIER nombre (tabla, PubChem, IUPAC), sin
 * distinguir mayúsculas ni tildes: «morpholine», «Morfolina» y «morfolina» encuentran la 2a.
 */
import { contador, limpiar, invitarYEntrar } from './lib/servidor-prueba.mjs'
import { abrirNavegador } from './lib/navegador.mjs'
import { servidorConApp, abrirApp } from './lib/app-prueba.mjs'
import { buildCompounds, searchCompounds } from '../src/lib/moleculeSearch.js'
import { looksLikeFormula } from '../src/lib/formula.js'
import { matchTableNames, normalizeName } from '../src/lib/compoundNames.js'

const ok = contador()
const KEEP = process.argv.includes('--dejar')
const sleep = (ms) => new Promise(r => setTimeout(r, ms))

ok(looksLikeFormula('C4H9NO') && looksLikeFormula('C11H15NO2') && !looksLikeFormula('CCO') && !looksLikeFormula('Morfolina') && !looksLikeFormula('C1COCCN1'), 'looksLikeFormula: «C4H9NO» es fórmula; «CCO», «Morfolina» y «C1COCCN1» no')

// Emparejar las moléculas del dibujo con las filas de la tabla (sin SMILES en las filas)
const fr = [{ kind: 'Reactivo', smiles: 'COc1ccc(Br)cc1', weight: 187.04 }, { kind: 'Reactivo', smiles: 'C1COCCN1', weight: 87.12 }, { kind: 'Producto', smiles: 'COc1ccc(N2CCOCC2)cc1', weight: 193.25 }]
const filas = [
  { name: '4-bromoanisol', mw: '187.04', role: 'reactivo' }, { name: 'Morfolina', mw: '87.12', role: 'reactivo' },
  { name: 'Pd(OAc)₂', mw: '224.51', role: 'catalizador' }, { name: 'Tolueno', mw: '92.14', role: 'disolvente' },
  { name: '4-(4-metoxifenil)morfolina', mw: '193.24', role: 'producto' },
]
ok(matchTableNames({ fragments: fr, rowsList: [filas] }).join('|') === '4-bromoanisol|Morfolina|4-(4-metoxifenil)morfolina', 'cada molécula del dibujo toma el nombre de SU fila de la tabla, aunque haya catalizador y disolvente y las filas no tengan SMILES')
ok(matchTableNames({ fragments: fr, rowsList: [[filas[1], filas[0], filas[4]]] }).join('|') === '4-bromoanisol|Morfolina|4-(4-metoxifenil)morfolina', 'por peso molecular, aunque las filas estén en otro orden')
ok(matchTableNames({ fragments: fr, rowsList: [[{ name: 'Reactivo 1', role: 'reactivo' }]] }).every(n => n === ''), '«Reactivo 1» no es un nombre (se usa el de PubChem)')
ok(normalizeName('Morfolína ') === 'morfolina' && normalizeName('MORPHOLINE') === 'morpholine', 'los nombres se comparan sin mayúsculas ni tildes')

const { carpeta, srv } = await servidorConApp('svnote-buscador-')
let nav = null
try {
  const ada = srv.cliente()
  await ada.api('POST', '/auth/primer-admin', { email: 'ada.lovelace@example.org', password: 'example-pass-ada', full_name: 'Ada Lovelace' }, { expect: 200 })
  const marta = await invitarYEntrar(srv, ada, { email: 'marta@lab.es', nombre: 'Marta Ruiz' })
  await marta.api('POST', '/demo/convertir', {}, { expect: 200 })
  // Inventario: un frasco de morfolina
  await marta.db({ table: 'lab_inventory', op: 'insert', values: { name: 'Morfolina (frasco 1 L)', smiles: 'C1COCCN1', cas: '110-91-8' } })

  // Nombres de PubChem ya guardados de la morfolina (la app los guarda al pedirlos a PubChem)
  await marta.api('POST', '/db', { table: 'compound_data', op: 'upsert', values: { user_id: marta.id, canonical_smiles: 'C1COCCN1', names: { pubchem: 'Morpholine', iupac: 'morpholine' } }, onConflict: 'user_id,canonical_smiles' }, { expect: 200 })

  const pages = (await marta.db({ table: 'pages', op: 'select' })).data.filter(p => !p.deleted_at)
  const canvases = Object.fromEntries((await marta.db({ table: 'canvases', op: 'select' })).data.map(c => [c.page_id, c.molfile]))
  const tabs = (await marta.db({ table: 'tabs_data', op: 'select' })).data
  const inventory = (await marta.db({ table: 'lab_inventory', op: 'select' })).data
  const compoundData = (await marta.db({ table: 'compound_data', op: 'select' })).data
  const compounds = buildCompounds({ pages, canvases, tabs, inventory, compoundData })
  const fuentes = (rs) => [...new Set(rs.map(r => r.source))].sort().join(',')

  const porNombre = searchCompounds(compounds, { query: 'Morfolina', mode: 'name' })
  ok(porNombre.some(r => r.source === 'canvas' && r.name === 'Morfolina') && porNombre.some(r => r.source === 'inventory'), `por nombre «Morfolina»: ${porNombre.length} resultados (${fuentes(porNombre)}), con el nombre de la tabla de reactivos`)
  for (const q of ['morpholine', 'Morfolina', 'morfolina', 'MORFOLÍNA', 'Morpholine']) {
    const rs = searchCompounds(compounds, { query: q, mode: 'name' })
    const rx = rs.find(r => r.source === 'canvas' && r.formula === 'C4H9NO')
    ok(rx && rx.pageTitle.includes('morfolina') && rx.name === 'Morfolina' && rx.fragIdx === 1, `«${q}» encuentra la 2a de la Buchwald, con el nombre de la tabla (${rs.length} resultados)`)
  }
  const porFormula = searchCompounds(compounds, { query: 'C4H9NO', mode: 'name' })
  ok(porFormula.length >= 2 && porFormula.every(r => r.formula === 'C4H9NO') && fuentes(porFormula) === 'canvas,inventory', `por fórmula «C4H9NO»: ${porFormula.length} (${fuentes(porFormula)})`)
  ok(searchCompounds(compounds, { query: 'C9H10NO', mode: 'name' }).length === 0 && searchCompounds(compounds, { query: 'ONC4H9', mode: 'name' }).length === porFormula.length, 'la fórmula da igual en qué orden se escriban los elementos; una que no está, 0')
  const sub = searchCompounds(compounds, { query: 'C1COCCN1', mode: 'substructure' })
  const scopeSub = sub.filter(r => r.source === 'scope')
  ok(sub[0]?.cs && sub.slice(0, 2).every(r => r.formula === 'C4H9NO'), 'por subestructura «C1COCCN1»: primero las coincidencias exactas (morfolina)')
  ok(scopeSub.length === 20 && sub.some(r => r.source === 'canvas' && r.formula === 'C11H15NO2'), `y después todo lo que la contiene: el producto del esquema y las 20 entradas del Scope (${sub.length} en total)`)
  ok(searchCompounds(compounds, { query: 'C1COCCN1', mode: 'exact' }).every(r => r.formula === 'C4H9NO'), 'exacta «C1COCCN1»: solo la morfolina')

  nav = await abrirNavegador()
  if (!nav) {
    console.log('  – SALTADA la parte del navegador: no hay Chrome ni Edge en este PC.')
  } else {
    const tab = await abrirApp(nav, srv, marta)
    await tab.esperar(`[...document.querySelectorAll('.sidebar .tree-row')].some(r => r.innerText.includes('Buchwald'))`, 20000, 'proyecto de ejemplo')
    await tab.evaluar(`[...document.querySelectorAll('.sidebar-nav-item')].find(b => /Buscador|Finder/.test(b.innerText)).click() || true`)
    await tab.esperar(`document.querySelector('.mf-input')`, 10000, 'Buscador')
    const buscar = async (modo, texto) => {
      await tab.evaluar(`[...document.querySelectorAll('.mf-mode-btn')][${['name', 'exact', 'substructure'].indexOf(modo)}].click() || true`)
      await tab.escribir('.mf-input', texto)
      await tab.evaluar(`document.querySelector('.mf-search-btn').click() || true`)
      await tab.esperar(`document.querySelector('.mf-results-header')`, 15000, 'resultados')
      await sleep(300)
      return tab.evaluar(`({ n: document.querySelectorAll('.mf-card').length, cabecera: document.querySelector('.mf-results-header').innerText, nombres: [...document.querySelectorAll('.mf-card-name')].map(e => e.innerText) })`)
    }
    const a = await buscar('name', 'Morfolina')
    ok(a.n === porNombre.length && a.nombres.includes('Morfolina'), `en la app, por nombre: «${a.cabecera.split('\n')[0]}»`)
    await tab.evaluar(`(() => { const i = document.querySelector('.mf-input'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, ''); i.dispatchEvent(new Event('input', { bubbles: true })); return true })()`)
    const a2 = await buscar('name', 'morpholine')
    ok(a2.nombres.includes('Morfolina'), `en la app, «morpholine» (nombre de PubChem) encuentra la Morfolina (${a2.n} resultados)`)
    await tab.evaluar(`(() => { const i = document.querySelector('.mf-input'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, ''); i.dispatchEvent(new Event('input', { bubbles: true })); return true })()`)
    const b = await buscar('name', 'C4H9NO')
    ok(b.n === porFormula.length, `en la app, por fórmula C4H9NO: ${b.n} resultados`)
    await tab.evaluar(`(() => { const i = document.querySelector('.mf-input'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, ''); i.dispatchEvent(new Event('input', { bubbles: true })); return true })()`)
    const c = await buscar('substructure', 'C1COCCN1')
    ok(c.n === sub.length && c.n > 20, `en la app, por subestructura C1COCCN1: ${c.n} resultados`)
    ok(await tab.evaluar(`[...document.querySelectorAll('.mf-badge')].map(b => b.innerText).every(t => ['Reacción', 'Scope', 'Inventario', 'Laboratorio'].includes(t))`), 'el origen de cada resultado, traducido (Reacción, Scope, Inventario)')
    // El mismo nombre en la tabla, en el esquema y en los chips
    await tab.evaluar(`(document.querySelector('.sidebar-nav-item.active') || document.body).click() || true`)
    const filaRx = `[...document.querySelectorAll('.sidebar .tree-row')].find(r => r.innerText.includes('morfolina'))`
    if (!(await tab.evaluar(`!!${filaRx}`))) await tab.evaluar(`[...document.querySelectorAll('.sidebar .tree-row')].find(r => r.innerText.includes('Buchwald')).querySelector('.chevron, .tree-chevron')?.click() || true`)
    await tab.esperar(`!!${filaRx}`, 5000, 'reacción de ejemplo')
    await tab.evaluar(`${filaRx}.click() || true`)
    await tab.esperar(`document.querySelectorAll('.cv-mol').length === 3`, 15000, 'esquema')
    await tab.evaluar(`document.querySelectorAll('.cv-mol')[2].click() || true`)
    await tab.esperar(`document.querySelectorAll('.panel-frag-chip').length >= 4`, 15000, 'chips')
    await sleep(800)
    const vista = await tab.evaluar(`({ chips: [...document.querySelectorAll('.panel-frag-chip .chip-text')].map(e => e.innerText), esquema: [...document.querySelectorAll('.cv-mol')].map(e => e.innerText.replace(/\\s+/g, ' ')) })`)
    ok(vista.chips[0] === '1a · 4-bromoanisol' && vista.chips[1] === '2a · Morfolina' && vista.chips[2].startsWith('3a · 4-(4-metoxifenil'), `chips con el nombre de la tabla (${vista.chips.join(', ')})`)
    ok(vista.esquema[1].includes('Morfolina') && !vista.esquema.join(' ').includes('Morpholine'), `y el esquema también (${vista.esquema[1]})`)
    ok(nav.errores.length === 0, `sin errores de JavaScript${nav.errores.length ? ': ' + nav.errores.join(' | ') : ''}`)
  }
  console.log(`\nOK (${ok.total()} comprobaciones)`)
} finally {
  if (nav) await nav.cerrar()
  await srv.parar()
  limpiar(carpeta.tmp, KEEP)
}
