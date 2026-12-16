#!/usr/bin/env node
/**
 * Revisión de idioma de TODA la app en un navegador de verdad.
 *
 * Compila la app, y para cada idioma (castellano e inglés) arranca un servidor con los
 * MISMOS datos de prueba y recorre con Chrome/Edge sin ventana:
 *   primer arranque y entrar · barra superior, avatar y su menú, Exportar, Ctrl+K · barra lateral
 *   y sus menús «⋯» · barra de estado · Inicio, Buscador, Inventario (secciones y diálogos),
 *   Espectros, Papelera, vista de Proyecto, página de otra persona · página de reacción (cabecera,
 *   estados, etiquetas, esquema, chips, «⋯») · TODOS los tipos de pestaña para la reacción, un
 *   reactivo y el producto, con «Añadir pestaña» · ejecuciones (repetir, comparar, cerrar y
 *   reabrir), Optimización, Scope y su ficha, SI (diálogo y vista previa), historial, comentarios
 *   · Ajustes (todas las secciones), Exportar datos, Miembros, calculadora, snippets, PDF ·
 *   borrar (diálogo), aviso con Deshacer, y los 4 estados del indicador de guardado (se fuerzan
 *   «sin conexión» y «error»).
 * Luego compara pantalla a pantalla (ver scripts/lib/revision-idioma.mjs) y revisa que los
 * números con decimales siguen el idioma (91,1 / 91.1).
 *
 *   node scripts/test-app-idioma.mjs [--dejar] [--solo es|en] [--lista]
 */
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { contador, carpetaTemporal, arrancarServidor, limpiar, invitarYEntrar, ROOT } from './lib/servidor-prueba.mjs'
import { abrirNavegador } from './lib/navegador.mjs'
import { cargarDiccionario, crearRevisor, leerDatos } from './lib/revision-idioma.mjs'

const ok = contador()
const KEEP = process.argv.includes('--dejar')
const LISTA = process.argv.includes('--lista')
const sleep = (ms) => new Promise(r => setTimeout(r, ms))
const nav = await abrirNavegador()
if (!nav) {
  console.log('  – SALTADA: no hay Chrome ni Edge en este PC (o Node sin WebSocket). Instala uno o indica SVNOTE_CHROME.')
  console.log('\nOK (0 comprobaciones; prueba de navegador saltada)')
  process.exit(0)
}
const es = cargarDiccionario(ROOT)

// Lo que se ve igual en los dos idiomas, con el motivo (solo nombres, fórmulas, unidades, CAS,
// SMILES, nombres de compuestos y el formato de la SI)
const IGUALES = [
  [/^(?:Ada Lovelace|Marta Ruiz|AL|MR|Mi laboratorio|SVNote|Note)$/, 'nombres (personas, laboratorio, la app; el logo de la entrada va en dos trozos: SV + Note)'],
  [/^(?:R|P|S)\d*$/, 'letras de los esquemas (R1, P, S…)'],
  [/^(?:Base|Batch|Batch ID|\+ Batch ID|Scope|Snippets|Total|Normal|General|Ion|logP|Equiv\.|tR|t_R \(min\)|Rf|PSA \(Å²\)|UV.Vis|HRMS calc\.)$/, 'palabras y símbolos que se escriben igual en los dos idiomas'],
  [/^HRMS \(m\/z\): calcd .* found /, 'formato de la SI (HRMS, siempre en inglés)'],
  [/^datos\/$/, 'nombre de una carpeta'],
  [/^.+ · Scope \w+$/, '«Aparece en» de la ficha: título de la página (un dato) y la entrada del Scope'],
  [/^SVNote [\d.]+ \(beta\) · React \+ Vite$/, 'nombre y versión de la app y de sus piezas'],
]
// Zonas que son datos o tienen su propio idioma: no se revisan
const EXCLUIR = [
  '.si-preview-doc', '.si-doc', '.sip-doc',           // la SI tiene su propio selector de idioma (formato de la SI)
  '.chip-text', '.cv-frag-name', '.frag-name',        // nombres de compuestos
  'input', 'textarea', 'select option[value=""]',     // lo que escribe el usuario
  '.sett-path', 'kbd',                                // rutas de carpetas y nombres de teclas
  '.ketcher-root', 'iframe',
]

const dist = path.join(carpetaTemporal('svnote-app-idioma-dist-').tmp, 'dist')
const build = spawnSync(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', dist, '--emptyOutDir', '--logLevel', 'error'], { cwd: ROOT, encoding: 'utf8' })
if (build.status !== 0) { console.error(build.stdout, build.stderr); throw new Error('No se pudo compilar la app') }
ok(fs.existsSync(path.join(dist, 'index.html')), 'app compilada en una carpeta temporal')

/** Recorre toda la app en un idioma. Devuelve { pantallas, pasos (los que fallaron), datos } */
async function recorrer(lang) {
  const L = (k) => (lang === 'es' ? es[k] ?? k : k)
  const carpeta = carpetaTemporal(`svnote-app-${lang}-`)
  const srv = await arrancarServidor(carpeta, { env: { SVNOTE_DIST: dist } })
  const pantallas = {}, pasos = [], rutas = {}, formatos = {}
  const tab = await nav.pestana()
  const captura = async (nombre) => { const [t, d] = await tab.textos(EXCLUIR, { ruta: true }); pantallas[nombre] = t; Object.assign(rutas, Object.fromEntries(Object.entries(d).filter(([k]) => !(k in rutas)))) }
  const t0 = Date.now()
  const paso = async (nombre, fn) => {
    // avance (a stderr): si se cuelga, se ve en qué paso
    process.stderr.write(`    · [${lang}] ${((Date.now() - t0) / 1000).toFixed(0)} s · ${nombre}\n`)
    try { await fn() } catch (e) { pasos.push(`[${lang}] ${nombre}: ${e.message.split('\n')[0]}`) }
    // Cierra lo que se haya quedado abierto
    await tab.evaluar(`(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return true })()`).catch(() => {})
    await sleep(150)
  }
  const esperar = (expr, que, ms = 10000) => tab.esperar(expr, ms, que)
  const listo = () => esperar(`document.querySelector('.sidebar') && document.querySelector('.topbar')`, 'app cargada', 20000)
  const cerrarDialogo = async () => { await tab.tecla('Escape'); await sleep(200) }
  const pulsarTexto = async (clave, dentro) => tab.pulsar(L(clave), dentro ? { dentro } : undefined)

  try {
    // ── Primer arranque (sin usuarios) ──
    // El navegador empieza en el idioma elegido (como si ya lo hubiera usado)
    await tab.ir(`${srv.base}/`)
    await tab.evaluar(`localStorage.setItem('svnote-lang', ${JSON.stringify(lang)}) || true`)
    await tab.ir(`${srv.base}/`)
    await paso('primer arranque', async () => { await esperar(`document.querySelector('.auth-page input[type=password]')`, 'pantalla de primer arranque'); await captura('Primer arranque') })

    // Datos de prueba (los mismos en los dos idiomas)
    const ada = srv.cliente()
    await ada.api('POST', '/auth/primer-admin', { email: 'ada.lovelace@example.org', password: 'example-pass-ada', full_name: 'Ada Lovelace' }, { expect: 200 })
    const adaId = (await ada.yo()).id
    await ada.db({ table: 'profiles', op: 'update', values: { language: lang }, filters: [{ col: 'id', op: 'eq', val: adaId }] })
    const marta = await invitarYEntrar(srv, ada, { email: 'marta@lab.es', nombre: 'Marta Ruiz' })
    await marta.db({ table: 'profiles', op: 'update', values: { language: lang }, filters: [{ col: 'id', op: 'eq', val: marta.id }] })
    await ada.api('POST', '/demo/convertir', {})
    // Una página que va a la Papelera y una de Ada (para LABORATORIO)
    const borrar = (await marta.db({ table: 'pages', op: 'insert', values: { title: 'Borrador viejo' }, returning: true })).data[0].id
    await marta.api('POST', `/paginas/${borrar}/papelera`, {})
    // Inventario: una ubicación y dos contenedores
    await marta.api('POST', '/ubicaciones', { name: 'Armario A' })
    for (const [name, cas] of [['Morpholine', '110-91-8'], ['4-Bromoanisole', '104-92-7']]) {
      await marta.db({ table: 'lab_inventory', op: 'insert', values: { name, cas, total_amount: 100, current_amount: 5, unit: 'g' } })
    }

    // ── Entrar ──
    await paso('entrar', async () => {
      await tab.ir(`${srv.base}/`)
      await esperar(`document.querySelector('.auth-page input[type=email]')`, 'pantalla de entrar')
      await captura('Entrar')
      await tab.escribir('.auth-page input[type=email]', 'marta@lab.es')
      await tab.escribir('.auth-page input[type=password]', 'contraseña-larga')
      await tab.pulsarSel('.auth-submit')
      await listo()
      await esperar(`document.querySelectorAll('.sidebar .tree-row').length >= 2`, 'proyectos en la barra lateral', 15000)
      await sleep(800)
    })
    await paso('Inicio', async () => { await tab.pulsarSel('.sidebar-nav-item', 0); await sleep(500); await captura('Inicio') })

    // ── Barra superior ──
    await paso('avatar', async () => { await tab.pulsarSel('.topbar-avatar'); await esperar(`document.querySelector('.topbar-user-head')`, 'menú del avatar'); await captura('Menú del avatar') })
    await paso('Exportar (menú)', async () => { await tab.pulsarSel('.topbar-ghost'); await sleep(200); await captura('Menú Exportar') })
    await paso('Ctrl+K', async () => {
      await tab.evaluar(`window.dispatchEvent(new Event('open-command-palette')) || true`)
      await esperar(`document.querySelector('.palette')`, 'Ctrl+K'); await captura('Ctrl+K')
      await tab.escribir('.palette-input', 'mor'); await sleep(300); await captura('Ctrl+K (búsqueda)')
      await tab.escribir('.palette-input', 'zzzz'); await sleep(200); await captura('Ctrl+K (sin resultados)')
    })

    // ── Barra lateral y sus menús «⋯» ──
    await paso('menú ⋯ de proyecto', async () => {
      await tab.encima('.sidebar .tree-row--project', 0)
      await tab.pulsarSel('.sidebar .tree-row--project .row-action', 0); await sleep(200); await captura('Barra lateral: menú de proyecto')
    })
    await paso('menú ⋯ de reacción', async () => {
      await tab.encima('.sidebar .tree-row--reaction', 0)
      await tab.pulsarSel('.sidebar .tree-row--reaction .row-action', 0); await sleep(200); await captura('Barra lateral: menú de reacción')
      // submenú «Cambiar estado»
      const n = await tab.cuantos('.row-menu-item.has-sub')
      for (let i = 0; i < n; i++) { await tab.pulsarSel('.row-menu-item.has-sub', i); await sleep(250); await captura(`Barra lateral: submenú ${i + 1}`) }
    })
    await paso('LABORATORIO', async () => {
      if (await tab.cuantos('.lab-section-header')) { await tab.pulsarSel('.lab-section-header'); await sleep(200); if (await tab.cuantos('.lab-person')) await tab.pulsarSel('.lab-person'); await sleep(200); await captura('Barra lateral: LABORATORIO') }
      if (await tab.cuantos('.lab-reaction')) { await tab.pulsarSel('.lab-reaction'); await esperar(`document.querySelector('.page-readonly .canvas')`, 'página de otra persona'); await sleep(500); await captura('Página de otra persona') }
    })

    // ── Secciones ──
    await paso('Buscador', async () => { await tab.pulsarSel('.sidebar-nav-item', 1); await sleep(600); await captura('Buscador de moléculas') })
    await paso('Inventario', async () => {
      await tab.pulsarSel('.sidebar-nav-item', 2); await esperar(`document.querySelector('.inv-nav')`, 'Inventario')
      const n = await tab.cuantos('.inv-nav-item')
      for (let i = 0; i < n; i++) {
        await tab.pulsarSel('.inv-nav-item', i); await sleep(400); await captura(`Inventario: sección ${i + 1}`)
        // diálogos de la sección: botones principales de su cabecera
        const b = await tab.cuantos('.inv-top button, .inv-toolbar button')
        for (let j = 0; j < Math.min(b, 4); j++) {
          await tab.pulsarSel('.inv-top button, .inv-toolbar button', j).catch(() => {}); await sleep(300)
          if (await tab.cuantos('.ui-dialog, [role=dialog], .ui-popover')) { await captura(`Inventario: sección ${i + 1}, diálogo ${j + 1}`); await cerrarDialogo() }
        }
        // detalle de un contenedor
        if (await tab.cuantos('.inv-table tbody tr')) { await tab.pulsarSel('.inv-table tbody tr', 0); await sleep(300); await captura(`Inventario: sección ${i + 1}, detalle`); await cerrarDialogo() }
      }
    })
    await paso('Espectros', async () => { await tab.pulsarSel('.sidebar-nav-item', 3); await sleep(600); await captura('Espectros') })
    await paso('Papelera', async () => { await tab.pulsarSel('.sidebar-nav-item', 4); await sleep(500); await captura('Papelera') })
    await paso('Proyecto', async () => {
      await tab.evaluar(`[...document.querySelectorAll('.sidebar .tree-row--project')].find(r => r.querySelector('.chevron svg'))?.click() || true`)
      await esperar(`document.querySelector('.pv-root')`, 'vista de Proyecto'); await sleep(300); await captura('Vista de Proyecto')
    })
    await paso('Barras y diálogos de la paleta', async () => {
      for (const [ev, nombre] of [['open-scale-calc', 'Calculadora de escala'], ['open-lab-inventory', 'Inventario del laboratorio (diálogo)'], ['open-snippets', 'Mis snippets'], ['export-pdf', 'Exportar PDF']]) {
        await tab.evaluar(`window.dispatchEvent(new Event(${JSON.stringify(ev)})) || true`); await sleep(500); await captura(nombre)
        if (ev === 'export-pdf') formatos.fechaPdf = await tab.evaluar(`document.querySelector('.pdfd-footer span')?.innerText || ''`)
        await cerrarDialogo()
        // algunos se cierran con su botón
        await tab.evaluar(`(() => { const b = document.querySelector('.modal-close, .ui-dialog-close, [aria-label="${L('Close')}"]'); b && b.click(); return true })()`); await sleep(200)
      }
    })

    // ── Página de reacción ──
    const abrirReaccion = async () => {
      await tab.evaluar(`[...document.querySelectorAll('.sidebar .tree-row--reaction')].find(r => r.querySelector('.tree-status-dot'))?.click() || true`)
      await esperar(`document.querySelector('.cv-status')`, 'página de reacción', 15000)
      await sleep(800)
    }
    await paso('reacción: cabecera', async () => { await abrirReaccion(); await captura('Reacción: cabecera y pestañas') })
    await paso('reacción: estado', async () => { await tab.pulsarSel('.cv-status'); await sleep(200); await captura('Reacción: menú de estado') })
    await paso('reacción: batch', async () => { await tab.pulsarSel('.cv-batch', 0); await sleep(200); await captura('Reacción: batch') })
    await paso('reacción: ⋯', async () => { await tab.pulsarSel('.cv-more-btn'); await sleep(200); await captura('Reacción: menú ⋯') })
    await paso('reacción: etiquetas', async () => { await tab.escribir('.cv-tag-input', 'pd'); await sleep(300); await captura('Reacción: etiquetas (autocompletar)'); await tab.escribir('.cv-tag-input', '') })
    await paso('historial', async () => {
      await tab.pulsarSel('.cv-more-btn'); await sleep(200)
      await pulsarTexto('History', '.row-menu-pop'); await esperar(`document.querySelector('.ui-dialog')`, 'historial'); await sleep(500); await captura('Historial'); await cerrarDialogo()
    })
    await paso('usar como base', async () => {
      await tab.pulsarSel('.cv-more-btn'); await sleep(200)
      await pulsarTexto('Use as base…', '.row-menu-pop'); await esperar(`document.querySelector('.ui-dialog')`, 'usar como base'); await captura('Usar como base'); await cerrarDialogo()
    })
    await paso('comentarios', async () => {
      if (await tab.cuantos('.cmt-section textarea, .cmt-form textarea')) {
        await tab.escribir('.cmt-section textarea, .cmt-form textarea', 'Revisar el rendimiento')
        await tab.pulsarSel('.cmt-form button[type=submit], .cmt-section button.cmt-send'); await sleep(600)
      }
      await captura('Comentarios')
    })

    // Pestañas que ya hay (reacción) y todas las del menú «Añadir pestaña», para reacción, un reactivo y el producto
    const fragmentos = await tab.cuantos('.panel-frag-chip')
    const chips = [0, 1, Math.max(1, fragmentos - 1)].filter((v, i, a) => v < fragmentos && a.indexOf(v) === i)
    for (const c of chips) {
      const quien = c === 0 ? 'reacción' : c === fragmentos - 1 ? 'producto' : 'reactivo'
      await paso(`pestañas de ${quien}`, async () => {
        await tab.pulsarSel('.panel-frag-chip', c); await sleep(500)
        const n = await tab.cuantos('.panel-tab')
        for (let i = 0; i < n; i++) { await tab.pulsarSel('.panel-tab', i); await sleep(400); await captura(`Pestaña de ${quien} n.º ${i + 1}`) }
        await tab.pulsarSel('.panel-tab-add'); await esperar(`document.querySelector('.atm')`, 'Añadir pestaña'); await captura(`Añadir pestaña (${quien})`)
        const tipos = await tab.cuantos('.atm-item')
        await cerrarDialogo()
        // Cada tipo añadido puede desaparecer del menú: se sigue mientras quede alguno por probar
        for (let i = 0; i < tipos; i++) {
          await tab.pulsarSel('.panel-tab-add'); await esperar(`document.querySelector('.atm')`, 'Añadir pestaña')
          const hay = await tab.cuantos('.atm-item:not([disabled])')
          if (!hay) { await cerrarDialogo(); break }
          await tab.pulsarSel('.atm-item:not([disabled])', Math.min(i, hay - 1)); await sleep(600)
          await captura(`Nueva pestaña de ${quien}: tipo ${i + 1}`)
          // diálogos que abre la pestaña nada más crearla (Optimización…)
          if (await tab.cuantos('.ui-dialog')) { await captura(`Nueva pestaña de ${quien}: tipo ${i + 1} (diálogo)`); await cerrarDialogo() }
        }
      })
    }

    // ── Ejecuciones ──
    await paso('ejecuciones', async () => {
      await tab.pulsarSel('.panel-frag-chip', 0); await sleep(400)
      await tab.evaluar(`[...document.querySelectorAll('.panel-tab')][0].click() || true`); await sleep(500)
      await esperar(`document.querySelector('.run-repeat-btn')`, 'pestaña de reacción con ejecuciones')
      await tab.pulsarSel('.run-repeat-btn'); await sleep(800); await captura('Ejecuciones: tras repetir (y comparar)')
      await tab.pulsarSel('.run-chip-more'); await sleep(200); await captura('Ejecuciones: menú de una ejecución')
      // Cerrar y firmar (penúltimo grupo del menú): se busca por la clave traducida
      await pulsarTexto('Close and sign…', '.ui-popover'); await esperar(`document.querySelector('.ui-dialog')`, 'confirmar cierre'); await captura('Ejecuciones: confirmar cierre')
      await tab.pulsarSel('.ui-dialog .ui-btn-primary, .ui-dialog .ui-btn-danger'); await esperar(`document.querySelector('.run-closed-band')`, 'ejecución cerrada'); await sleep(300); await captura('Ejecuciones: cerrada y firmada')
      await tab.pulsarSel('.run-closed-reopen'); await esperar(`document.querySelector('.ui-dialog')`, 'reabrir'); await captura('Ejecuciones: reabrir (motivo)')
      await tab.escribir('.ui-dialog input, .ui-dialog textarea', 'Error al pesar')
      await tab.pulsarSel('.ui-dialog .ui-btn-primary'); await sleep(800); await captura('Ejecuciones: reabierta')
    })
    // Fechas y números: lo que se lee sigue el idioma; los campos que se editan siguen con punto
    await paso('formatos', async () => {
      formatos.editables = await tab.evaluar(`[...document.querySelectorAll('.rxn-input.num, .rxn-input.mono')].map(i => i.value).filter(v => /\\d[.,]\\d/.test(v))`)
      formatos.metricas = await tab.evaluar(`[...document.querySelectorAll('.rx-metric-value')].map(e => e.innerText)`)
      formatos.fechas = await tab.evaluar(`[...document.querySelectorAll('.run-compare-table td.mono')].map(e => e.innerText).filter(v => /\\d{2}\\/\\d{2}\\/\\d{4}/.test(v))`)
    })
    await paso('Optimización', async () => {
      const n = await tab.cuantos('.panel-tab')
      for (let i = 0; i < n; i++) {
        await tab.pulsarSel('.panel-tab', i); await sleep(300)
        if (await tab.cuantos('.opt2-btn')) {
          await captura('Optimización (tabla y gráfica)')
          await tab.pulsarSel('.opt2-btn', 0); await sleep(400); if (await tab.cuantos('.ui-dialog')) { await captura('Optimización: diálogo'); await cerrarDialogo() }
          break
        }
      }
    })
    await paso('Scope, ficha y SI', async () => {
      const n = await tab.cuantos('.panel-tab')
      for (let i = 0; i < n; i++) {
        await tab.pulsarSel('.panel-tab', i); await sleep(300)
        if (await tab.cuantos('.scope-toolbar')) {
          await captura('Scope')
          if (await tab.cuantos('.scope-card')) { await tab.pulsarSel('.scope-card', 0); await sleep(500); await captura('Scope: ficha'); await cerrarDialogo() }
          if (await tab.cuantos('.scope-btn-si')) { await tab.pulsarSel('.scope-btn-si'); await sleep(800); await captura('SI: diálogo y vista previa'); await cerrarDialogo() }
          break
        }
      }
    })

    // ── Borrar, Deshacer y avisos ──
    await paso('borrar (diálogo)', async () => {
      await tab.encima('.sidebar .tree-row--reaction', 0)
      await tab.pulsarSel('.sidebar .tree-row--reaction .row-action', 0); await sleep(200)
      await tab.pulsarSel('.row-menu-item.danger')
      await esperar(`document.querySelector('.ui-dialog')`, 'diálogo de borrar'); await captura('Borrar: confirmar'); await cerrarDialogo()
    })
    await paso('Deshacer', async () => {
      await abrirReaccion()
      const n = await tab.cuantos('.panel-tab-close')
      if (!n) throw new Error('no hay pestañas que cerrar')
      await tab.pulsarSel('.panel-tab-close', n - 1); await sleep(300)
      if (await tab.cuantos('.ui-dialog')) { await captura('Borrar pestaña: confirmar'); await tab.pulsarSel('.ui-dialog .ui-btn-danger, .ui-dialog .ui-btn-primary'); await sleep(300) }
      await esperar(`document.querySelector('.ui-toast')`, 'aviso con Deshacer', 5000); await captura('Aviso con Deshacer')
    })

    // ── Indicador de guardado: guardado, guardando, sin conexión, error ──
    const cambiar = async (t) => { await tab.escribir('.cv-tag-input', t); await tab.evaluar(`document.querySelector('.cv-tag-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) || true`); await sleep(100) }
    await paso('guardado', async () => { await esperar(`document.querySelector('.save-pill--saved')`, 'guardado', 15000); await captura('Guardado') })
    await paso('sin conexión', async () => {
      await tab.sinRed(true); await cambiar('sinred')
      await esperar(`document.querySelector('.save-pill--offline')`, 'sin conexión', 15000); await captura('Sin conexión')
      await tab.sinRed(false); await tab.pulsarSel('.save-pill'); await esperar(`document.querySelector('.save-pill--saved')`, 'vuelve a guardar', 20000)
    })
    await paso('error al guardar', async () => {
      await tab.forzarError(/\/api\/db/, 503, 'Prueba: servidor no disponible')
      await cambiar('error503')
      await esperar(`document.querySelector('.save-pill--saving')`, 'guardando', 5000).then(() => captura('Guardando…')).catch(() => {})
      await esperar(`document.querySelector('.save-pill--error')`, 'error al guardar', 40000); await captura('Error al guardar')
      await tab.forzarError(/\/api\/db/, 400, lang === 'es' ? 'Prueba: dato no válido' : 'Test: invalid value')
      await tab.pulsarSel('.save-pill'); await esperar(`document.querySelector('.save-perm-btn')`, 'error permanente', 15000); await captura('Error permanente')
      await tab.pulsarSel('.save-perm-btn'); await esperar(`document.querySelector('.ui-dialog')`, 'detalles del error'); await captura('Error permanente: detalles')
      await tab.forzarError(null); await cerrarDialogo()
      // que lo pendiente acabe guardado (así las etiquetas de la prueba quedan en los datos)
      await tab.evaluar(`document.querySelector('.save-pill')?.click() || true`); await esperar(`document.querySelector('.save-pill--saved')`, 'vuelve a guardar', 20000).catch(() => {})
    })

    // ── Ajustes, Exportar datos, Miembros ──
    await paso('Ajustes', async () => {
      await tab.pulsarSel('.topbar-avatar'); await esperar(`document.querySelector('.topbar-user-head')`, 'menú del avatar')
      await tab.pulsarSel('.ui-popover .ui-popover-item', 0); await esperar(`document.querySelector('.sett-nav-item')`, 'Ajustes')
      const n = await tab.cuantos('.sett-nav-item')
      for (let i = 0; i < n; i++) {
        await tab.pulsarSel('.sett-nav-item', i); await sleep(400); await captura(`Ajustes: sección ${i + 1}`)
        const exp = await tab.evaluar(`[...document.querySelectorAll('.sett-content button, .sett-body button')].findIndex(b => b.innerText.trim() === ${JSON.stringify(L('Export data'))} || b.innerText.trim().startsWith(${JSON.stringify(L('Export my data'))}))`)
        if (exp >= 0) { await tab.evaluar(`[...document.querySelectorAll('.sett-content button, .sett-body button')][${exp}].click() || true`); await sleep(400); await captura('Exportar mis datos'); await tab.tecla('Escape') }
      }
      await cerrarDialogo()
    })
    await paso('Miembros', async () => {
      await tab.pulsarSel('.topbar-avatar'); await esperar(`document.querySelector('.topbar-user-head')`, 'menú del avatar')
      await pulsarTexto('Lab members', '.ui-popover'); await sleep(600); await captura('Miembros del laboratorio')
    })
    await captura('Barra de estado y barra superior (final)')
  } finally {
    await tab.cerrar()
    await srv.parar()
  }
  const datos = leerDatos(carpeta.datos)
  limpiar(carpeta.tmp, KEEP)
  return { pantallas, pasos, datos, rutas, formatos }
}

const SOLO = process.argv.includes('--solo') ? process.argv[process.argv.indexOf('--solo') + 1] : null
const res = {}
for (const lang of ['es', 'en']) res[lang] = await recorrer(lang)
await nav.cerrar()
limpiar(path.dirname(dist), KEEP)

const revisor = crearRevisor(es, { iguales: IGUALES })
// Lo que teclea la propia prueba también son datos (la etiqueta del error forzado no llega a guardarse)
const TECLEADO = ['sinred', 'error503', 'Revisar el rendimiento', 'Error al pesar']
const datos = [...new Set([...res.es.datos, ...res.en.datos, ...TECLEADO])].sort((a, b) => b.length - a.length)
const nombres = [...new Set([...Object.keys(res.es.pantallas), ...Object.keys(res.en.pantallas)])]
const fallos = []
for (const p of nombres) {
  const textos = { es: res.es.pantallas[p] || [], en: res.en.pantallas[p] || [] }
  if (SOLO) textos[SOLO === 'es' ? 'en' : 'es'] = []
  fallos.push(...revisor.revisar(p, textos, datos))
}
const numeros = []
for (const lang of ['es', 'en']) for (const [p, t] of Object.entries(res[lang].pantallas)) numeros.push(...revisor.revisarNumeros(p, lang, t, datos))
const unicos = [...new Set(fallos)], unicosNum = [...new Set(numeros)]
const pasos = [...res.es.pasos, ...res.en.pasos]

if (LISTA) {
  // Por texto (para arreglarlos), con las pantallas donde sale
  const porTexto = new Map()
  for (const f of unicos) { const m = /^\[(.+?)\] (.*)$/.exec(f); const k = m[2]; porTexto.set(k, [...(porTexto.get(k) || []), m[1]]) }
  const rutas = { ...res.en.rutas, ...res.es.rutas }
  for (const [k, ps] of porTexto) { const t = /«(.*)»/.exec(k)?.[1]; const r = /^en inglés/.test(k) ? res.en.rutas[t] : res.es.rutas[t] || res.en.rutas[t]; console.log(`${k.slice(0, 200)}   ⟵ ${ps.slice(0, 2).join(' | ')}${ps.length > 2 ? ` (+${ps.length - 2})` : ''}   @ ${r || '?'}`) }
  console.log(`\n${porTexto.size} textos distintos; números: ${unicosNum.length}; pasos que fallaron: ${pasos.length}`)
  const nums = new Map(); for (const f of unicosNum) { const m = /^\[(.+?)\] (.*)$/.exec(f); nums.set(m[2], [...(nums.get(m[2]) || []), m[1]]) }
  for (const [k, ps] of nums) { const t = /«(.*)»/.exec(k)?.[1]; const rutas = /inglés/.test(k) ? res.en.rutas : res.es.rutas; console.log(`  # ${k.slice(0, 160)}   ⟵ ${ps[0]}${ps.length > 1 ? ` (+${ps.length - 1})` : ''}   @ ${rutas[t] || '?'}`) }
  pasos.forEach(p => console.log('  !', p))
}
ok(nombres.length >= 60, `pantallas recorridas en los dos idiomas: ${nombres.length}`)
ok(pasos.length === 0, `todos los pasos del recorrido se han podido hacer${pasos.length ? `:\n      ${pasos.join('\n      ')}` : ''}`)
ok(unicos.length === 0, `ningún texto visible (ni title, placeholder, aria-label u opción) en el idioma equivocado${unicos.length ? ` — ${unicos.length}:\n      ${unicos.slice(0, 60).join('\n      ')}${unicos.length > 60 ? '\n      …' : ''}` : ''}`)
ok(unicosNum.length === 0, `números con decimales en el formato del idioma (91,1 / 91.1)${unicosNum.length ? `:\n      ${unicosNum.slice(0, 30).join('\n      ')}` : ''}`)
for (const lang of ['es', 'en']) {
  const f = res[lang].formatos
  ok(f.editables?.length > 0 && f.editables.every(v => !/\d,\d/.test(v)), `[${lang}] los campos editables de la tabla siguen con punto: ${(f.editables || []).slice(0, 4).join(' · ')}`)
  const dec = (f.metricas || []).filter(v => /\d[.,]\d/.test(v))
  ok(dec.length > 0 && dec.every(v => (lang === 'es' ? /\d,\d/ : /\d\.\d/).test(v)), `[${lang}] las métricas se leen con ${lang === 'es' ? 'coma' : 'punto'}: ${dec.slice(0, 4).join(' · ')}`)
  ok(f.fechas?.length > 0 && f.fechas.every(v => /^\d{2}\/\d{2}\/\d{4}/.test(v)), `[${lang}] fechas día/mes/año: ${(f.fechas || []).slice(0, 2).join(' · ')}`)
  // Mes en letra y en su idioma («11 dic 2026» / «11 Dec 2026»)
  ok(lang === 'es' ? /\b\d{1,2} [a-z]{3,4} \d{4}$/.test(f.fechaPdf) : /\b\d{1,2} [A-Z][a-z]{2,3} \d{4}$/.test(f.fechaPdf), `[${lang}] la fecha del PDF va en su idioma: «${f.fechaPdf}»`)
}
ok(nav.errores.length === 0, `sin errores de JavaScript en la página${nav.errores.length ? `: ${nav.errores.slice(0, 5).join(' | ')}` : ''}`)
console.log(`\nOK (${ok.total()} comprobaciones)`)
