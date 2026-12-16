/**
 * Ayuda para las pruebas que abren la app en un navegador: compila la app una vez en
 * una carpeta temporal y arranca un servidor con datos de prueba que la sirve (SVNOTE_DIST).
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { carpetaTemporal, arrancarServidor, ROOT } from './servidor-prueba.mjs'

// La app compilada se guarda en la carpeta temporal del sistema, con una «huella» de
// src/, index.html, public/, vite.config.js y package-lock.json. Si nada de eso ha cambiado,
// las pruebas reutilizan la compilación anterior (no vuelven a compilar).
const CACHE = path.join(os.tmpdir(), 'svnote-dist-cache')

/** Huella de lo que entra en la compilación: ruta, tamaño y fecha de cada archivo */
export function huellaFuente() {
  const h = crypto.createHash('sha1')
  const add = (p) => {
    if (!fs.existsSync(p)) return
    const st = fs.statSync(p)
    if (st.isDirectory()) { for (const f of fs.readdirSync(p).sort()) add(path.join(p, f)); return }
    h.update(`${path.relative(ROOT, p)}|${st.size}|${Math.floor(st.mtimeMs)}\n`)
  }
  for (const p of ['src', 'public', 'index.html', 'vite.config.js', 'package-lock.json']) add(path.join(ROOT, p))
  return h.digest('hex').slice(0, 16)
}

let distCache = null
/** Compila la app (o reutiliza la última compilación si no ha cambiado nada). Devuelve la carpeta dist. */
export function compilarApp() {
  if (distCache) return distCache
  const final = path.join(CACHE, huellaFuente())
  if (fs.existsSync(path.join(final, 'index.html'))) return (distCache = final)
  fs.mkdirSync(CACHE, { recursive: true })
  const dist = path.join(carpetaTemporal('svnote-dist-').tmp, 'dist')
  const r = spawnSync(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', dist, '--emptyOutDir', '--logLevel', 'error'], { cwd: ROOT, encoding: 'utf8' })
  if (r.status !== 0 || !fs.existsSync(path.join(dist, 'index.html'))) { console.error(r.stdout, r.stderr); throw new Error('No se pudo compilar la app') }
  // Otra prueba en paralelo puede haber terminado antes: entonces se usa la suya
  try { fs.renameSync(dist, final) } catch { /* ya existe */ }
  try { fs.rmSync(path.dirname(dist), { recursive: true, force: true }) } catch { /* nada */ }
  if (!fs.existsSync(path.join(final, 'index.html'))) throw new Error('No se pudo guardar la app compilada')
  // Se borran las compilaciones viejas (solo las de esta carpeta de caché)
  for (const f of fs.readdirSync(CACHE)) {
    if (f !== path.basename(final)) try { fs.rmSync(path.join(CACHE, f), { recursive: true, force: true }) } catch { /* en uso */ }
  }
  return (distCache = final)
}

/** Servidor con datos de prueba (carpeta temporal) que sirve la app compilada. */
export async function servidorConApp(prefijo = 'svnote-app-') {
  const carpeta = carpetaTemporal(prefijo)
  const srv = await arrancarServidor(carpeta, { env: { SVNOTE_DIST: compilarApp() } })
  return { carpeta, srv }
}

/** Abre una pestaña del navegador ya con la sesión de un cliente y la app cargada. */
export async function abrirApp(nav, srv, cliente, ruta = '/') {
  const tab = await nav.pestana()
  const [n, ...v] = cliente.cookie.split('=')
  await tab.cookie(n, v.join('='), srv.base)
  await tab.ir(`${srv.base}${ruta}`)
  await tab.esperar(`document.querySelector('.sidebar') && document.querySelector('.topbar')`, 20000, 'app cargada')
  return tab
}
