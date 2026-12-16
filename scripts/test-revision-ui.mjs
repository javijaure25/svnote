#!/usr/bin/env node
/**
 * Arreglos de pantalla tras la revisión de las partes A, A2 y A3, con Chrome sin ventana:
 *   6.  el «⋯» de una carpeta abre el menú SIN plegar ni desplegar la carpeta (clic de ratón real);
 *   7.  pestaña RMN: «Frecuencia» y «Disolvente» separados de su campo;
 *   10. vista de carpeta: «Reacciones» cuenta también las de las subcarpetas;
 *   11. al restaurar desde la Papelera se va el aviso «movido a la Papelera / Deshacer» y sale «Restaurado»;
 *   12. tarjetas del Scope: fórmulas con subíndices (C₁₁H₁₅NO);
 *   13. Ajustes → «Programas para abrir archivos»: desplegables con el estilo del resto.
 *   node scripts/test-revision-ui.mjs [--dejar]
 */
import { contador, limpiar, invitarYEntrar } from './lib/servidor-prueba.mjs'
import { abrirNavegador } from './lib/navegador.mjs'
import { servidorConApp, abrirApp } from './lib/app-prueba.mjs'

const ok = contador()
const KEEP = process.argv.includes('--dejar')
const sleep = (ms) => new Promise(r => setTimeout(r, ms))

const nav = await abrirNavegador()
if (!nav) {
  console.log('  – SALTADA: no hay Chrome ni Edge en este PC.')
  console.log(`\nOK (${ok.total()} comprobaciones)`)
  process.exit(0)
}

const { carpeta, srv } = await servidorConApp('svnote-revision-ui-')
try {
  const ada = srv.cliente()
  await ada.api('POST', '/auth/primer-admin', { email: 'ada.lovelace@example.org', password: 'example-pass-ada', full_name: 'Ada Lovelace' }, { expect: 200 })
  const marta = await invitarYEntrar(srv, ada, { email: 'marta@lab.es', nombre: 'Marta Ruiz' })
  await marta.api('POST', '/demo/convertir', {}, { expect: 200 })
  const ins = async (values) => (await marta.db({ table: 'pages', op: 'insert', values, returning: true })).data[0] || (await marta.db({ table: 'pages', op: 'insert', values, returning: true })).data
  const madre = await ins({ title: 'Carpeta madre', is_folder: true })
  const hija = await ins({ title: 'Subcarpeta hija', is_folder: true, parent_id: madre.id })
  await ins({ title: 'Reacción de dentro 1', parent_id: hija.id })
  await ins({ title: 'Reacción de dentro 2', parent_id: hija.id })
  await ins({ title: 'Reacción para la Papelera' })

  const tab = await abrirApp(nav, srv, marta)
  const fila = (t) => `[...document.querySelectorAll('.sidebar .tree-row')].find(r => r.querySelector('.tree-label')?.innerText === ${JSON.stringify(t)})`
  await tab.esperar(`!!${fila('Carpeta madre')}`, 20000, 'carpetas en la barra lateral')

  const estado = (t) => tab.evaluar(`${fila(t)}.getAttribute('aria-expanded')`)
  const idxMas = (t) => tab.evaluar(`[...document.querySelectorAll('.sidebar .row-action')].indexOf(${fila(t)}.querySelector('.row-action'))`)
  for (const t of ['Carpeta madre', 'Buchwald-Hartwig Project']) {
    for (let vez = 0; vez < 2; vez++) {
      const antes = await estado(t)
      await tab.encima('.sidebar .tree-row', await tab.evaluar(`[...document.querySelectorAll('.sidebar .tree-row')].indexOf(${fila(t)})`))
      await tab.clicRaton('.sidebar .row-action', await idxMas(t))
      const menu = await tab.evaluar(`!!document.querySelector('.row-menu-pop')`)
      ok(menu && (await estado(t)) === antes, `«${t}» ${antes === 'true' ? 'desplegada' : 'plegada'}: el «⋯» abre el menú y la carpeta sigue igual`)
      await tab.tecla('Escape')
      await sleep(200)
      // La siguiente vez, con la carpeta al revés
      await tab.evaluar(`${fila(t)}.querySelector('.chevron').click() || true`)
      await sleep(200)
    }
  }

  await tab.evaluar(`${fila('Carpeta madre')}.click() || true`)
  await tab.esperar(`document.querySelector('.pv-stat-val')`, 10000, 'vista de la carpeta')
  const nReac = await tab.evaluar(`document.querySelector('.pv-stat-val').innerText`)
  ok(nReac === '2', `vista de carpeta: «Reacciones ${nReac}» cuenta las de la subcarpeta`)

  await tab.evaluar(`${fila('Reacción para la Papelera')}.click() || true`)
  await sleep(500)
  await tab.clicRaton('.sidebar .row-action', await idxMas('Reacción para la Papelera'))
  await sleep(400) // el menú ignora clics los primeros 300 ms (para que un doble clic no elija nada)
  await tab.pulsar('Eliminar', { dentro: '.row-menu-pop' }).catch(() => tab.pulsar('Delete', { dentro: '.row-menu-pop' }))
  await tab.esperar(`document.querySelector('.ui-dialog .ui-btn-danger')`, 8000, 'confirmar mover a la Papelera')
  await tab.pulsarSel('.ui-dialog .ui-btn-danger')
  await tab.esperar(`/movido a la Papelera|moved to the Trash/.test(document.querySelector('.ui-toast-stack')?.innerText || '')`, 8000, 'aviso de la Papelera')
  await tab.evaluar(`[...document.querySelectorAll('.sidebar-nav-item')].find(b => /Papelera|Trash/.test(b.innerText)).click() || true`)
  await tab.esperar(`[...document.querySelectorAll('.trash-item')].some(e => e.innerText.includes('Reacción para la Papelera'))`, 8000, 'en la Papelera')
  await tab.evaluar(`[...document.querySelectorAll('.trash-item')].find(e => e.innerText.includes('Reacción para la Papelera')).querySelector('.ui-btn').click() || true`)
  await sleep(400)
  const avisos = await tab.evaluar(`document.querySelector('.ui-toast-stack')?.innerText || ''`)
  ok(!/movido a la Papelera|moved to the Trash|Deshacer|Undo/.test(avisos) && /Restaurado|restored/.test(avisos), `al restaurar: fuera «movido a la Papelera / Deshacer» y sale «${avisos.replace(/\s+/g, ' ').trim()}»`)

  const filaRx = `[...document.querySelectorAll('.sidebar .tree-row')].find(r => r.innerText.includes('morfolina'))`
  if (!(await tab.evaluar(`!!${filaRx}`))) await tab.evaluar(`${fila('Buchwald-Hartwig Project')}.querySelector('.chevron').click() || true`)
  await tab.esperar(`!!${filaRx}`, 5000, 'reacción de ejemplo')
  await tab.evaluar(`${filaRx}.click() || true`)
  await tab.esperar(`document.querySelectorAll('.cv-mol').length === 3`, 15000, 'esquema')
  await tab.evaluar(`document.querySelectorAll('.cv-mol')[2].click() || true`)
  await tab.esperar(`document.querySelectorAll('.panel-frag-chip').length >= 4`, 15000, 'chips')
  const panelTab = (re) => `[...document.querySelectorAll('.panel-tab')].find(t => ${re}.test(t.innerText))`
  await tab.evaluar(`document.querySelectorAll('.panel-frag-chip')[0].click() || true`)
  await tab.esperar(`!!${panelTab('/Scope/')}`, 10000, 'pestaña Scope')
  await tab.evaluar(`${panelTab('/Scope/')}.click() || true`)
  await tab.esperar(`document.querySelector('.scope-card')`, 10000, 'tarjetas del Scope')
  const formulas = await tab.evaluar(`[...document.querySelectorAll('.scope-card .scope-name')].map(e => e.innerText + ' ' + e.title).join(' | ')`)
  ok(/C₁₁H₁₅NO/.test(formulas) && !/C\d/.test(formulas), `tarjetas del Scope: fórmulas con subíndices (${formulas.slice(0, 80)}…)`)

  await tab.evaluar(`document.querySelectorAll('.panel-frag-chip')[3].click() || true`)
  await tab.esperar(`!!${panelTab('/RMN|NMR/')}`, 10000, 'pestaña RMN')
  await tab.evaluar(`${panelTab('/RMN|NMR/')}.click() || true`)
  await tab.esperar(`document.querySelector('.rmn-freq-row')`, 10000, 'RMN abierta')
  const huecos = await tab.evaluar(`(() => {
    const row = document.querySelector('.rmn-freq-row'), out = []
    const kids = [...row.children].filter(e => e.offsetParent !== null)
    for (let i = 0; i < kids.length - 1; i++) {
      const a = kids[i], b = kids[i + 1]
      if (a.classList.contains('rmn-freq-label') && b.tagName === 'INPUT') out.push(Math.round(b.getBoundingClientRect().left - a.getBoundingClientRect().right))
    }
    const inp = row.querySelector('input'), st = getComputedStyle(inp)
    return { out, borde: st.borderTopWidth, alto: Math.round(inp.getBoundingClientRect().height) }
  })()`)
  ok(huecos.out.length === 2 && huecos.out.every(g => g >= 6), `RMN: «Frecuencia» y «Disolvente» separados de su campo (${huecos.out.join(' y ')} px)`)
  ok(parseFloat(huecos.borde) >= 1 && huecos.alto >= 28, `y los campos con borde y altura de formulario (${huecos.borde}, ${huecos.alto} px)`)

  await tab.evaluar(`window.dispatchEvent(new Event('open-settings')) || true`)
  await tab.esperar(`document.querySelector('.sett-nav-item')`, 8000, 'Ajustes')
  await tab.evaluar(`[...document.querySelectorAll('.sett-nav-item')].find(b => /Programas para abrir|Programs to open/.test(b.innerText)).click() || true`)
  await tab.esperar(`document.querySelector('.ows-row select')`, 8000, 'programas para abrir archivos')
  const estilos = await tab.evaluar(`(() => {
    const ref = document.createElement('select'); ref.className = 'sett-select'; ref.dataset.ref = '1'; document.querySelector('.ows-row').appendChild(ref)
    const p = (e) => { const s = getComputedStyle(e); return [s.borderTopWidth, s.borderTopColor, s.borderRadius, s.paddingLeft, s.fontSize, s.backgroundColor].join(' ') }
    const r = { ows: [...document.querySelectorAll('.ows-row select:not([data-ref])')].map(p), ref: p(ref) }
    ref.remove(); return r
  })()`)
  ok(estilos.ows.length >= 5 && estilos.ows.every(s => s === estilos.ref), `los desplegables, con el estilo del resto de Ajustes (${estilos.ref})`)
  ok(nav.errores.length === 0, `sin errores de JavaScript${nav.errores.length ? ': ' + nav.errores.join(' | ') : ''}`)
} finally {
  await nav.cerrar()
  await srv.parar()
  limpiar(carpeta.tmp, KEEP)
}
console.log(`\nOK (${ok.total()} comprobaciones)`)
process.exit(0)
