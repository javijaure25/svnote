#!/usr/bin/env node
/**
 * «Cerrar SVNote» en el navegador. Carpeta de datos TEMPORAL.
 * Menú del usuario → «Cerrar SVNote» → aviso (otra persona del laboratorio con sesión) → guarda lo
 * que se estaba escribiendo → «Puedes cerrar esta pestaña», servidor apagado, sin .tmp y con
 * todos los JSON válidos. (La parte sin navegador: test-apagar.)
 *   node scripts/test-apagar-app.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import { contador, limpiar, invitarYEntrar } from './lib/servidor-prueba.mjs'
import { servidorConApp, abrirApp } from './lib/app-prueba.mjs'
import { abrirNavegador } from './lib/navegador.mjs'

const ok = contador()
const tmps = []

function revisar(datos) {
  const archivos = []
  ;(function ver(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) ver(p); else archivos.push(p) } })(datos)
  const sueltos = archivos.filter(p => p.endsWith('.tmp')).map(p => path.relative(datos, p))
  const malos = archivos.filter(p => p.endsWith('.json')).filter(p => { try { JSON.parse(fs.readFileSync(p, 'utf8')); return false } catch { return true } }).map(p => path.relative(datos, p))
  return { sueltos, malos, n: archivos.length }
}
const terminado = (child, ms) => new Promise(res => {
  if (child.exitCode !== null) return res(child.exitCode)
  const t = setTimeout(() => res(null), ms)
  child.removeAllListeners('exit')
  child.on('exit', (code) => { clearTimeout(t); res(code ?? 0) })
})

try {
  {
    const { carpeta, srv } = await servidorConApp('svnote-apagar-app-')
    tmps.push(carpeta.tmp)
    const nav = await abrirNavegador()
    try {
      const ada = srv.cliente()
      await ada.api('POST', '/auth/primer-admin', { email: 'ada.lovelace@example.org', password: 'example-pass-ada', full_name: 'Ada' }, { expect: 200 })
      const marta = await invitarYEntrar(srv, ada, { email: 'marta@lab.es', nombre: 'Marta' })
      const id = (await ada.db({ table: 'pages', op: 'insert', values: { title: 'Suzuki' }, returning: true })).data[0].id
      const tab = await abrirApp(nav, srv, ada, `/pagina/${id}`)
      await tab.esperar(`document.querySelector('.cv-title')`, 20000, 'título de la página')
      // La app manda latidos: el servidor ve la pestaña
      await tab.esperar('true', 500)
      ok((await ada.api('GET', '/presencia')).body.pestanas >= 1, 'la pestaña de la app manda su latido al servidor')
      // Marta también está dentro
      await marta.api('POST', '/presencia', { pestana: 'marta-1' }, { expect: 200 })
      // Algo a medio escribir (el campo sigue con el foco)
      await tab.evaluar(`document.querySelector('.cv-title').focus() || true`)
      await tab.escribir('.cv-title', 'Suzuki · sin guardar aún')
      await tab.pulsarSel('.topbar-avatar')
      await tab.esperar(`document.querySelector('[data-testid=cerrar-svnote]')`, 5000, 'opción del menú')
      const texto = await tab.evaluar(`document.querySelector('[data-testid=cerrar-svnote]').innerText.trim()`)
      ok(/^(Cerrar SVNote|Close SVNote)$/.test(texto), `menú del usuario: «${texto}»`)
      await tab.pulsarSel('[data-testid=cerrar-svnote]')
      await tab.esperar(`document.querySelector('.ui-dialog')`, 5000, 'confirmación')
      const dialogo = await tab.evaluar(`document.querySelector('.ui-dialog').innerText`)
      ok(/Marta/.test(dialogo) && /(personas más del laboratorio|other people in the lab)/.test(dialogo), 'pide confirmación y avisa de que Marta tiene SVNote abierto')
      ok(srv.child.exitCode === null, 'mientras no se acepta, SVNote sigue abierto')
      await tab.pulsarSel('.ui-dialog-actions button:last-child')
      await tab.esperar(`document.querySelector('.svnote-cerrado')`, 20000, 'pantalla final')
      const fin = await tab.evaluar(`document.querySelector('.svnote-cerrado').innerText`)
      ok(/(Ya puedes cerrar esta pestaña|You can close this tab)/.test(fin), `pantalla final: «${fin.replace(/\s+/g, ' ').trim()}»`)
      const codigo = await terminado(srv.child, 20000)
      ok(codigo === 0, 'el servidor se ha apagado')
      const pg = JSON.parse(fs.readFileSync(path.join(carpeta.datos, 'paginas', `${id}.svnote.json`), 'utf8'))
      ok(pg.title === 'Suzuki · sin guardar aún', `lo que se estaba escribiendo se guardó antes de apagar («${pg.title}»)`)
      const rev = revisar(carpeta.datos)
      ok(rev.sueltos.length === 0 && rev.malos.length === 0, `sin .tmp y con todos los JSON válidos (${rev.n} archivos)`)
    } finally {
      await nav.cerrar()
      if (srv.child.exitCode === null) await srv.parar()
    }
  }
} finally {
  await new Promise(r => setTimeout(r, 300))
  for (const t of tmps) limpiar(t)
}
console.log(`\nOK (${ok.total()} comprobaciones)`)
