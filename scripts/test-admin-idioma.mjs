#!/usr/bin/env node
/**
 * Prueba de idioma de /admin y de la invitación EN UN NAVEGADOR DE VERDAD.
 *
 * Compila la app en una carpeta temporal, arranca el servidor con datos de prueba y abre
 * Chrome/Edge sin ventana. Recorre todo /admin (Usuarios con invitaciones, los diálogos de
 * Invitar, Reenviar, Exportar, Reasignar, Bloquear y Dar de baja, Laboratorios, Ajustes) y la
 * página de invitación, en castellano y en inglés, y falla si se ve algún texto:
 *   - en castellano, que sea una frase en inglés del diccionario sin traducir;
 *   - en inglés, con letras del castellano (á, ñ, ¿…) o que sea una traducción al castellano;
 *   - que salga IGUAL en los dos idiomas (salvo datos y lo que se escribe igual: ver IGUALES).
 * También comprueba que el cambio de idioma en /admin es al momento y queda en el perfil.
 *   node scripts/test-admin-idioma.mjs [--dejar]
 */
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { contador, carpetaTemporal, arrancarServidor, limpiar, invitarYEntrar, ROOT } from './lib/servidor-prueba.mjs'
import { abrirNavegador } from './lib/navegador.mjs'

const ok = contador()
const KEEP = process.argv.includes('--dejar')
const nav = await abrirNavegador()
if (!nav) {
  console.log('  – SALTADA: no hay Chrome ni Edge en este PC (o Node sin WebSocket). Instala uno o indica SVNOTE_CHROME.')
  console.log('\nOK (0 comprobaciones; prueba de navegador saltada)')
  process.exit(0)
}

// Diccionario (clave en inglés → castellano)
const i18n = fs.readFileSync(path.join(ROOT, 'src/i18n.js'), 'utf8').replace(/\r\n/g, '\n')
const ini = i18n.indexOf('const es = {')
const es = new Function(`return (${i18n.slice(ini + 11, i18n.indexOf('\n}\n', ini) + 2)})`)()
const valoresEs = new Map(Object.entries(es).filter(([k, v]) => k !== v).map(([k, v]) => [v, k]))

// Lo que se ve igual en los dos idiomas, con el motivo
const IGUALES = [
  [/^(?:SVNote|SV|Note|Castellano|English|Español)$/, 'marca (el logo de la entrada va en dos trozos: SV + Note), y cada idioma con su nombre en su propio idioma'],
  [/^(?:PDF|Word|Excel|ZIP|SVNote) \(\.\w+\)$/, 'formatos de archivo con su extensión'],
  [/^Mi laboratorio$/, 'nombre del laboratorio (dato; es el que pone el servidor al crearlo)'],
  [/@/, 'correos (datos)'],
  [/^(?:Ada Lovelace|Marta Ruiz|Lab Uno|Suzuki|Heck|AL|MR)(?: · .*)?$/, 'nombres de la prueba (datos)'],
  [/^(?:[A-Z]{1,4}-\d{3}|\d[\d\s/.,:-]*|—|·|\(|\)|:|✓|↗|×)$/, 'batch, números, fechas y signos'],
  [/^https?:\/\//, 'enlaces'],
  [/^(?:PDF|Word|Excel|ZIP|\.svn|CSV|JSON|ID|Email|Total)$/, 'formatos y palabras iguales en los dos idiomas'],
]
const igual = (t) => IGUALES.some(([re]) => re.test(t)) || !/[A-Za-zÀ-ÿ]{2,}/.test(t)

const carpeta = carpetaTemporal('svnote-admin-idioma-')
const dist = path.join(carpeta.tmp, 'dist')
const build = spawnSync(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', dist, '--emptyOutDir', '--logLevel', 'error'], { cwd: ROOT, encoding: 'utf8' })
if (build.status !== 0) { console.error(build.stdout, build.stderr); throw new Error('No se pudo compilar la app') }
ok(fs.existsSync(path.join(dist, 'index.html')), 'app compilada en una carpeta temporal')

const srv = await arrancarServidor(carpeta, { env: { SVNOTE_DIST: dist } })
const fallos = []
try {
  const ada = srv.cliente()
  await ada.api('POST', '/auth/primer-admin', { email: 'ada.lovelace@example.org', password: 'example-pass-ada', full_name: 'Ada Lovelace' }, { expect: 200 })
  const adaId = (await ada.yo()).id
  const marta = await invitarYEntrar(srv, ada, { email: 'marta@lab.es', nombre: 'Marta Ruiz' })
  for (const title of ['Suzuki', 'Heck']) await marta.db({ table: 'pages', op: 'insert', values: { title }, returning: true })
  await ada.api('POST', '/invitaciones', { email: 'pendiente@lab.es', role: 'guest' }, { expect: 201 })
  const cookie = ada.cookie.split('=')
  const perfil = async () => (await ada.db({ table: 'profiles', op: 'select', filters: [{ col: 'id', op: 'eq', val: adaId }], single: 'single' })).data
  const ponIdioma = (language) => ada.db({ table: 'profiles', op: 'update', values: { language }, filters: [{ col: 'id', op: 'eq', val: adaId }] })

  /** Recorre todo /admin y devuelve { pantalla: [textos] } */
  async function recorrerAdmin(lang) {
    const L = (k) => (lang === 'es' ? es[k] ?? k : k)
    await ponIdioma(lang)
    const tab = await nav.pestana()
    await tab.cookie(cookie[0], cookie.slice(1).join('='), srv.base)
    await tab.ir(`${srv.base}/admin`)
    const out = {}
    const seccion = (i) => tab.evaluar(`document.querySelectorAll('.adm-nav-item')[${i}].click() || true`)
    // Listo = el idioma del perfil ya está puesto (botón activo) y las tablas cargadas. No se mira
    // ningún texto traducido: si algo no se traduce, lo dice la comparación de abajo, no un «tiempo agotado».
    await tab.esperar(`document.querySelector('.adm-lang-btn.active')?.innerText === ${JSON.stringify(lang === 'es' ? 'Español' : 'English')} && document.querySelectorAll('.adm-table').length >= 2 && !document.querySelector('.adm-loading')`, 20000, `/admin en ${lang}`)
    out['Usuarios'] = await tab.textos()
    const dialogo = async (nombre, abrir, extra) => {
      await abrir()
      await tab.esperar(`document.querySelector('.ui-dialog')`, 5000, `diálogo ${nombre}`)
      await tab.esperar(`!document.querySelector('.ui-dialog .adm-loading')`, 5000, `${nombre} cargado`)
      if (extra) await extra()
      out[nombre] = await tab.textos()
      await tab.tecla('Escape')
      await tab.esperar(`!document.querySelector('.ui-dialog')`, 5000, `cerrar ${nombre}`)
    }
    const enFila = (email, texto) => tab.evaluar(`(() => {
      const tr = [...document.querySelectorAll('tr')].find(r => r.innerText.includes(${JSON.stringify(email)}))
      const b = tr && [...tr.querySelectorAll('button')].find(b => b.innerText.trim() === ${JSON.stringify(texto)})
      if (!b) throw new Error('No hay ' + ${JSON.stringify(texto)} + ' en ' + ${JSON.stringify(email)})
      b.click(); return true
    })()`)
    await dialogo('Invitar', () => tab.pulsar(L('Invite')))
    await dialogo('Reenviar invitación', () => enFila('pendiente@lab.es', L('Resend')))
    await dialogo('Anular invitación', () => enFila('pendiente@lab.es', L('Cancel')))
    await dialogo('Exportar datos', () => enFila('marta@lab.es', L('Export data')))
    await dialogo('Reasignar', () => enFila('marta@lab.es', L('Reassign…')), async () => {
      await tab.pulsar(L('One by one'), { dentro: '.ui-dialog' })
      await tab.esperar(`document.querySelectorAll('.adm-reassign-list input[type=checkbox]').length >= 2`, 5000, 'lista de páginas')
    })
    await dialogo('Bloquear', () => enFila('marta@lab.es', L('Block')))
    await dialogo('Dar de baja', () => enFila('marta@lab.es', L('Remove from the lab')))
    await seccion(1)
    await tab.esperar(`!document.querySelector('.adm-loading')`, 8000, 'Laboratorios')
    out['Laboratorios'] = await tab.textos()
    await seccion(2)
    await tab.esperar(`document.querySelectorAll('.adm-input').length >= 2`, 5000, 'Ajustes')
    await tab.evaluar(`(() => { const [a, b] = document.querySelectorAll('.adm-input'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
      set.call(a, 'una-clave-larga'); a.dispatchEvent(new Event('input', { bubbles: true })); set.call(b, 'otra-distinta'); b.dispatchEvent(new Event('input', { bubbles: true })); return true })()`)
    await tab.evaluar(`document.querySelector('.adm-btn-primary').click() || true`)
    await tab.esperar(`document.querySelector('.adm-msg')`, 5000, 'mensaje de contraseña')
    out['Ajustes'] = await tab.textos()
    await tab.cerrar()
    return out
  }

  /** La página de invitación (sin sesión) de una invitación en ese idioma */
  async function recorrerInvitacion(lang) {
    const inv = (await ada.api('POST', '/invitaciones', { email: `nueva-${lang}@lab.es`, role: 'member', idioma: lang }, { expect: 201 })).body
    const tab = await nav.pestana()
    await tab.ir(`${srv.base}/invitacion/${inv.token}`)
    await tab.esperar(`document.querySelector('#inv-name') && document.querySelector('.auth-lang-btn.active')?.innerText === ${JSON.stringify(lang === 'es' ? 'Español' : 'English')}`, 15000, `invitación en ${lang}`)
    const out = { 'Invitación': await tab.textos() }
    await tab.ir(`${srv.base}/invitacion/no-vale`)
    await tab.esperar(`document.querySelector('.auth-error')`, 10000, 'enlace no válido')
    // sin invitación no se sabe el idioma: se elige abajo y el error se vuelve a pedir en ese idioma
    await tab.pulsar(lang === 'es' ? 'Español' : 'English')
    await tab.esperar(`document.querySelector('.auth-error')?.innerText.startsWith(${JSON.stringify(lang === 'es' ? 'Este enlace' : 'This invitation link')})`, 8000, `error en ${lang}`)
    out['Invitación no válida'] = await tab.textos()
    await tab.cerrar()
    return { out, inv }
  }

  const admin = { es: await recorrerAdmin('es'), en: await recorrerAdmin('en') }
  const invEs = await recorrerInvitacion('es'), invEn = await recorrerInvitacion('en')
  const pantallas = { es: { ...admin.es, ...invEs.out }, en: { ...admin.en, ...invEn.out } }
  ok(Object.keys(pantallas.es).length === 12, `recorridas en los dos idiomas: ${Object.keys(pantallas.es).join(', ')}`)

  for (const p of Object.keys(pantallas.es)) {
    const tEs = pantallas.es[p], tEn = pantallas.en[p] || []
    for (const t of tEs) {
      if (es[t] !== undefined && es[t] !== t) fallos.push(`[${p}] en castellano sale en inglés: «${t}» (→ «${es[t]}»)`)
      else if (tEn.includes(t) && !igual(t)) fallos.push(`[${p}] sale igual en los dos idiomas: «${t}»`)
    }
    for (const t of tEn) {
      if (/[áéíóúñÁÉÍÓÚÑ¿¡]/.test(t) && !igual(t)) fallos.push(`[${p}] en inglés lleva castellano: «${t}»`)
      else if (valoresEs.has(t) && es[t] === undefined) fallos.push(`[${p}] en inglés sale la traducción: «${t}» (clave «${valoresEs.get(t)}»)`)
    }
  }
  ok(fallos.length === 0, `ningún texto visible sin traducir en /admin ni en la invitación${fallos.length ? `:\n      ${fallos.join('\n      ')}` : ''}`)

  // Cambiar el idioma en /admin: al momento (sin recargar) y guardado en el perfil
  await ponIdioma('es')
  const tab = await nav.pestana()
  await tab.cookie(cookie[0], cookie.slice(1).join('='), srv.base)
  await tab.ir(`${srv.base}/admin`)
  await tab.esperar(`document.querySelector('.adm-nav-item')?.innerText === 'Usuarios'`, 15000, '/admin en castellano')
  await tab.evaluar(`window.__sinRecargar = true`)
  await tab.pulsar('English')
  await tab.esperar(`document.querySelector('.adm-nav-item')?.innerText === 'Users' && window.__sinRecargar === true`, 5000, 'cambio a inglés al momento')
  ok(true, 'el botón English de /admin cambia todo al momento, sin recargar')
  await new Promise(r => setTimeout(r, 400))
  ok((await perfil()).language === 'en', 'y queda guardado en el perfil (vale también para el cuaderno)')
  await tab.cerrar()

  // El correo y la cuenta nueva siguen el idioma de la invitación
  ok(invEn.inv.idioma === 'en' && invEs.inv.idioma === 'es', 'la invitación guarda su idioma')
  const nueva = srv.cliente()
  await nueva.api('POST', `/invitacion/${invEn.inv.token}/aceptar`, { nombre: 'Nueva', password: 'contraseña-larga', password2: 'contraseña-larga' }, { expect: 200 })
  const pn = (await nueva.db({ table: 'profiles', op: 'select', filters: [{ col: 'id', op: 'eq', val: (await nueva.yo()).id }], single: 'single' })).data
  ok(pn.language === 'en', 'quien entra con una invitación en inglés tiene la cuenta en inglés')
  const err = await ada.api('POST', '/invitaciones', { email: 'marta@lab.es' }, { headers: { 'X-SVNote-Lang': 'en' } })
  const errEs = await ada.api('POST', '/invitaciones', { email: 'marta@lab.es' }, { headers: { 'X-SVNote-Lang': 'es' } })
  ok(err.body.error === 'There is already a user with that email.' && errEs.body.error === 'Ya hay un usuario con ese email.', 'los errores del servidor llegan en el idioma de la app')
  const ST = {
    es: { 'draft': 'Borrador', 'in-progress': 'En curso', 'complete': 'Completada', 'failed': 'Fallida' },
    en: { 'draft': 'Draft', 'in-progress': 'In progress', 'complete': 'Completed', 'failed': 'Failed' },
  }
  const PALABRAS_OTRO = { es: ['Draft', 'In progress', 'Completed', 'Complete', 'Failed'], en: ['Borrador', 'En curso', 'Completada', 'Fallida', 'En progreso', 'Completo', 'Fallido'] }
  const proy = (await marta.db({ table: 'pages', op: 'insert', values: { title: 'Pd' }, returning: true })).data[0].id
  const reacciones = {}
  for (const [i, code] of ['draft', 'in-progress', 'complete', 'failed'].entries()) {
    reacciones[code] = (await marta.db({ table: 'pages', op: 'insert', values: { title: `R${i + 1}`, parent_id: proy, status: code, position: i }, returning: true })).data[0].id
  }
  const martaCookie = marta.cookie.split('=')
  const ponIdiomaMarta = (language) => marta.db({ table: 'profiles', op: 'update', values: { language }, filters: [{ col: 'id', op: 'eq', val: marta.id }] })
  const fallosEstados = []
  const espera = (lang, donde, obtenido, esperado) => { if (JSON.stringify(obtenido) !== JSON.stringify(esperado)) fallosEstados.push(`[${lang}] ${donde}: ${JSON.stringify(obtenido)} (esperaba ${JSON.stringify(esperado)})`) }
  const sinOtroIdioma = (lang, donde, textos) => {
    for (const tx of textos) for (const w of PALABRAS_OTRO[lang]) if (tx === w || tx.endsWith(`: ${w}`) || tx.includes(` · ${w}`)) fallosEstados.push(`[${lang}] ${donde}: sale «${tx}» en el otro idioma`)
  }
  const leerSidebar = (tab) => tab.evaluar(`Object.fromEntries([...document.querySelectorAll('.sidebar .tree-status-dot[data-status]')].map(d => [d.closest('.tree-row')?.querySelector('.tree-label')?.innerText.trim(), [d.dataset.status, d.title, d.getAttribute('aria-label')]]))`)

  async function recorrerCuaderno(lang) {
    const S = ST[lang]
    await ponIdiomaMarta(lang)
    const tab = await nav.pestana()
    await tab.cookie(martaCookie[0], martaCookie.slice(1).join('='), srv.base)
    await tab.ir(`${srv.base}/`)
    await tab.esperar(`document.querySelectorAll('.sidebar .tree-status-dot[data-status]').length >= 4`, 20000, `cuaderno en ${lang}`)
    // Barra lateral: punto, tooltip y aria-label
    const sb = await leerSidebar(tab)
    for (const [i, code] of ['draft', 'in-progress', 'complete', 'failed'].entries()) {
      espera(lang, `barra lateral R${i + 1}`, sb[`R${i + 1}`], [code, S[code], `${lang === 'es' ? 'Estado' : 'Status'}: ${S[code]}`])
    }
    sinOtroIdioma(lang, 'barra lateral', await tab.textos())
    // Ctrl+K: cada reacción con su estado
    await tab.evaluar(`window.dispatchEvent(new Event('open-command-palette')) || true`)
    await tab.esperar(`document.querySelector('.palette')`, 5000, 'Ctrl+K')
    const pal = await tab.evaluar(`document.querySelector('.palette').innerText`)
    for (const code of Object.keys(S)) if (!pal.includes(S[code])) fallosEstados.push(`[${lang}] Ctrl+K: no sale «${S[code]}»`)
    sinOtroIdioma(lang, 'Ctrl+K', await tab.textos())
    await tab.tecla('Escape')
    // Vista de Proyecto: filtros y tarjetas
    await tab.evaluar(`[...document.querySelectorAll('.sidebar .tree-row--project')].find(r => r.innerText.trim().startsWith('Pd')).click() || true`)
    await tab.esperar(`document.querySelectorAll('.pv-filter-btn').length === 5 && document.querySelectorAll('.pv-card').length === 4`, 10000, 'vista de Proyecto')
    const filtros = await tab.evaluar(`[...document.querySelectorAll('.pv-filter-btn')].map(b => [b.dataset.status, b.innerText.trim()])`)
    espera(lang, 'filtros de Proyecto', filtros, [['all', lang === 'es' ? 'Todas' : 'All'], ...['complete', 'in-progress', 'draft', 'failed'].map(c => [c, S[c]])])
    const tarjetas = await tab.evaluar(`[...document.querySelectorAll('.pv-card-badge[data-status]')].map(b => [b.dataset.status, b.innerText.trim()]).sort()`)
    espera(lang, 'tarjetas de Proyecto', tarjetas, ['complete', 'failed', 'in-progress'].map(c => [c, S[c]]))
    // El filtro funciona por código (en los dos idiomas)
    await tab.evaluar(`document.querySelector('.pv-filter-btn[data-status=failed]').click() || true`)
    await tab.esperar(`document.querySelectorAll('.pv-card').length === 1`, 5000, 'filtro Fallida')
    espera(lang, 'filtro por estado', await tab.evaluar(`document.querySelector('.pv-card-title').innerText`), 'R4')
    sinOtroIdioma(lang, 'vista de Proyecto', await tab.textos())
    // Página de reacción: la píldora y su menú
    await tab.evaluar(`document.querySelector('.pv-card').click() || true`)
    await tab.esperar(`document.querySelector('.cv-status')`, 10000, 'página de reacción')
    espera(lang, 'píldora de estado', await tab.evaluar(`document.querySelector('.cv-status').innerText.trim()`), S.failed)
    await tab.evaluar(`document.querySelector('.cv-status').click() || true`)
    await tab.esperar(`document.querySelectorAll('.ui-popover .ui-popover-item').length >= 4`, 5000, 'menú de estado')
    const menu = await tab.evaluar(`[...document.querySelectorAll('.ui-popover .ui-popover-item')].map(b => b.innerText.trim())`)
    espera(lang, 'menú de estado', menu, ['draft', 'in-progress', 'complete', 'failed'].map(c => S[c]))
    sinOtroIdioma(lang, 'página de reacción', await tab.textos())
    // Elegir otro estado: se guarda el código
    // Se pulsa por posición (3.º = complete), no por el texto: si el texto falla, lo dice la comparación
    await tab.evaluar(`document.querySelectorAll('.ui-popover .ui-popover-item')[2].click() || true`)
    await tab.esperar(`document.querySelector('.cv-status.cv-status--complete')`, 5000, 'estado cambiado a complete')
    espera(lang, 'píldora tras cambiar el estado', await tab.evaluar(`document.querySelector('.cv-status').innerText.trim()`), S.complete)
    return tab
  }

  const tabEs = await recorrerCuaderno('es')
  // Cambiar el idioma (menú del avatar): los estados cambian al momento, sin recargar
  await tabEs.evaluar(`window.__sinRecargar = true`)
  await tabEs.evaluar(`document.querySelector('.topbar-avatar').click() || true`)
  await tabEs.pulsar('English')
  // Se espera a que el idioma esté puesto (botón marcado), no a un texto: si no cambia, lo dice la comparación
  await tabEs.esperar(`document.querySelector('.topbar-user-lang[aria-pressed=true]')?.innerText.trim() === 'English'`, 5000, 'idioma English elegido')
  await new Promise(r => setTimeout(r, 300))
  espera('es→en', 'sin recargar la página', await tabEs.evaluar('window.__sinRecargar === true'), true)
  espera('es→en', 'píldora al cambiar de idioma', await tabEs.evaluar(`document.querySelector('.cv-status').innerText.trim()`), 'Completed')
  const sbEn = await leerSidebar(tabEs)
  espera('es→en', 'barra lateral al cambiar de idioma', sbEn.R1, ['draft', 'Draft', 'Status: Draft'])
  await tabEs.cerrar()
  await new Promise(r => setTimeout(r, 400))
  const enDisco = JSON.parse(fs.readFileSync(path.join(carpeta.datos, 'paginas', `${reacciones.failed}.svnote.json`), 'utf8'))
  espera('es', 'estado guardado en disco', enDisco.status, 'complete')
  await marta.db({ table: 'pages', op: 'update', values: { status: 'failed' }, filters: [{ col: 'id', op: 'eq', val: reacciones.failed }] })
  await (await recorrerCuaderno('en')).cerrar()
  ok(fallosEstados.length === 0, `estados en castellano y en inglés en la página de reacción (píldora y menú), la barra lateral (punto, tooltip), la vista de Proyecto (filtros y tarjetas) y Ctrl+K; al cambiar de idioma cambian al momento; en disco solo el código${fallosEstados.length ? `:\n      ${fallosEstados.join('\n      ')}` : ''}`)

  ok(nav.errores.length === 0, `sin errores de JavaScript en la página${nav.errores.length ? `: ${nav.errores.join(' | ')}` : ''}`)

  console.log(`\nOK (${ok.total()} comprobaciones)`)
} finally {
  await nav.cerrar()
  await srv.parar()
  limpiar(carpeta.tmp, KEEP)
}
