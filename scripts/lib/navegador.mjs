/**
 * Navegador para las pruebas: Chrome o Edge sin ventana, manejado por el
 * protocolo de DevTools con el WebSocket que ya trae Node (sin librerías nuevas).
 * Si no hay ninguno instalado, abrirNavegador() devuelve null y la prueba lo dice.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'

const sleep = (ms) => new Promise(r => setTimeout(r, ms))

export function buscarNavegador() {
  const pf = [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean)
  const candidatos = [
    process.env.SVNOTE_CHROME,
    ...pf.flatMap(d => [path.join(d, 'Google/Chrome/Application/chrome.exe'), path.join(d, 'Microsoft/Edge/Application/msedge.exe')]),
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].filter(Boolean)
  return candidatos.find(f => { try { return fs.statSync(f).isFile() } catch { return false } }) || null
}

export async function abrirNavegador() {
  const exe = buscarNavegador()
  if (!exe || typeof WebSocket === 'undefined') return null
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'svnote-nav-'))
  const child = spawn(exe, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--no-first-run',
    '--no-default-browser-check', '--disable-gpu', '--disable-extensions', '--window-size=1400,1000', 'about:blank'], { stdio: ['ignore', 'pipe', 'pipe'] })
  const wsUrl = await new Promise((resolve, reject) => {
    let out = ''
    const onData = (d) => { out += d; const m = /DevTools listening on (ws:\S+)/.exec(out); if (m) resolve(m[1]) }
    child.stderr.on('data', onData); child.stdout.on('data', onData)
    child.on('exit', code => reject(new Error(`El navegador se cerró (${code}):\n${out}`)))
    setTimeout(() => reject(new Error(`El navegador no arrancó:\n${out}`)), 20000).unref()
  })
  const ws = new WebSocket(wsUrl)
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject })
  let n = 0
  const pendientes = new Map()
  const errores = []
  const eventos = new Map() // sessionId → fn(m) para los eventos de cada pestaña
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data)
    if (m.method && m.sessionId && eventos.has(m.sessionId)) eventos.get(m.sessionId)(m)
    if (m.id && pendientes.has(m.id)) {
      const { resolve, reject } = pendientes.get(m.id)
      pendientes.delete(m.id)
      if (m.error) reject(new Error(m.error.message)); else resolve(m.result)
    } else if (m.method === 'Runtime.exceptionThrown') {
      errores.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text)
    }
  }
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++n
    pendientes.set(id, { resolve, reject })
    ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }))
  })

  /** Pestaña en un contexto propio (sus cookies y su localStorage, como un navegador nuevo) */
  async function pestana() {
    const { browserContextId } = await send('Target.createBrowserContext')
    const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId })
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
    const s = (m, p) => send(m, p, sessionId)
    await s('Page.enable'); await s('Runtime.enable'); await s('Network.enable')
    // Sin internet: las pruebas no usan servicios externos (PubChem…); solo el servidor local
    await s('Network.setBlockedURLs', { urls: ['https://*', 'http://*.com/*', 'http://*.org/*', 'http://*.gov/*', 'http://*.io/*'] })
    let interceptar = null // { patron: RegExp, status }
    eventos.set(sessionId, (m) => {
      if (m.method !== 'Fetch.requestPaused') return
      const { requestId, request } = m.params
      if (interceptar && interceptar.patron.test(request.url) && request.method !== 'GET') {
        const body = Buffer.from(JSON.stringify({ error: interceptar.mensaje || 'Prueba: fallo forzado' })).toString('base64')
        s('Fetch.fulfillRequest', { requestId, responseCode: interceptar.status, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }], body }).catch(() => {})
      } else s('Fetch.continueRequest', { requestId }).catch(() => {})
    })
    const evaluar = async (expression) => {
      const r = await s('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text)
      return r.result.value
    }
    const t = {
      evaluar,
      cookie: (name, value, url) => s('Network.setCookie', { name, value, url }),
      ir: async (url) => { await s('Page.navigate', { url }); await sleep(200) },
      async esperar(expr, ms = 15000, que = expr) {
        const t0 = Date.now()
        let ultimo
        while (Date.now() - t0 < ms) {
          try { if (await evaluar(`!!(${expr})`)) return true } catch (e) { ultimo = e }
          await sleep(100)
        }
        throw new Error(`Tiempo agotado esperando: ${que}${ultimo ? ` (${ultimo.message})` : ''}`)
      },
      /** Pulsa el botón (o enlace, o radio con etiqueta) cuyo texto visible es exactamente este */
      async pulsar(texto, { dentro = 'document' } = {}) {
        const ok = await evaluar(`(() => {
          const raiz = ${dentro === 'document' ? 'document' : `document.querySelector(${JSON.stringify(dentro)})`}
          const el = [...raiz.querySelectorAll('button, a, label, [role=menuitem], [role=tab], [role=option]')].find(b => b.innerText.replace(/\\s+/g, ' ').trim() === ${JSON.stringify(texto)})
          if (!el) return false
          el.click(); return true
        })()`)
        if (!ok) throw new Error(`No hay ningún botón «${texto}»`)
        await sleep(150)
      },
      tecla: async (key) => { await s('Input.dispatchKeyEvent', { type: 'keyDown', key }); await s('Input.dispatchKeyEvent', { type: 'keyUp', key }); await sleep(150) },
      /** Todo el texto que se ve: nodos de texto, placeholder/title/aria-label y opciones de los desplegables */
      textos: (excluir = [], { ruta = false } = {}) => evaluar(`(() => {
        const out = new Set(), donde = {}
        const camino = (el) => { const r = []; for (let e = el; e && e !== document.body && r.length < 4; e = e.parentElement) r.unshift(e.tagName.toLowerCase() + (e.classList[0] ? '.' + e.classList[0] : '')); return r.join('>') }
        const add = (t, el) => { out.add(t); if (!(t in donde)) donde[t] = camino(el) }
        const fuera = ${JSON.stringify(excluir)}
        const excluido = (el) => fuera.some(s => el.closest(s))
        const visible = (el) => { if (excluido(el)) return false; const st = getComputedStyle(el); return st.display !== 'none' && st.visibility !== 'hidden' && el.getClientRects().length > 0 }
        const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
        while (w.nextNode()) {
          const nd = w.currentNode, p = nd.parentElement
          const t = nd.nodeValue.replace(/\\s+/g, ' ').trim()
          if (!t || !p || ['SCRIPT', 'STYLE', 'OPTION'].includes(p.tagName) || !visible(p)) continue
          add(t, p)
        }
        for (const el of document.querySelectorAll('[placeholder], [title], [aria-label]')) {
          if (!visible(el)) continue
          for (const a of ['placeholder', 'title', 'aria-label']) { const v = el.getAttribute(a); if (v && v.trim()) add(v.trim(), el) }
        }
        for (const sel of document.querySelectorAll('select')) if (visible(sel)) for (const o of sel.options) add(o.textContent.replace(/\\s+/g, ' ').trim(), sel)
        return ${ruta} ? [[...out], donde] : [...out]
      })()`),
      /** Pulsa el elemento n.º i que cumple el selector */
      async pulsarSel(sel, i = 0) {
        const ok = await evaluar(`(() => { const el = document.querySelectorAll(${JSON.stringify(sel)})[${i}]; if (!el) return false; el.scrollIntoView({ block: 'center' }); el.click(); return true })()`)
        if (!ok) throw new Error(`No hay «${sel}» n.º ${i}`)
        await sleep(200)
      },
      cuantos: (sel) => evaluar(`document.querySelectorAll(${JSON.stringify(sel)}).length`),
      /** Escribe en un campo como si fuera el teclado (React se entera) */
      async escribir(sel, texto, i = 0) {
        const ok = await evaluar(`(() => { const el = document.querySelectorAll(${JSON.stringify(sel)})[${i}]; if (!el) return false
          const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype
          Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(texto)})
          el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return true })()`)
        if (!ok) throw new Error(`No hay campo «${sel}»`)
        await sleep(150)
      },
      /** Ratón encima (menús que se abren al pasar) */
      async encima(sel, i = 0) {
        const r = await evaluar(`(() => { const el = document.querySelectorAll(${JSON.stringify(sel)})[${i}]; if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 } })()`)
        if (!r) throw new Error(`No hay «${sel}» n.º ${i}`)
        await s('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x, y: r.y }); await sleep(250)
      },
      /** Clic con el ratón de verdad (pulsar y soltar en el centro del elemento), como el usuario */
      async clicRaton(sel, i = 0, { boton = 'left' } = {}) {
        const r = await evaluar(`(() => { const el = document.querySelectorAll(${JSON.stringify(sel)})[${i}]; if (!el) return null; el.scrollIntoView({ block: 'center' }); const b = el.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 } })()`)
        if (!r) throw new Error(`No hay «${sel}» n.º ${i}`)
        await s('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x, y: r.y }); await sleep(120)
        await s('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: boton, clickCount: 1 })
        await s('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: boton, clickCount: 1 }); await sleep(250)
      },
      /** Sin red (navigator.onLine = false y las peticiones fallan) */
      sinRed: (on) => s('Network.emulateNetworkConditions', { offline: !!on, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }),
      /** Las escrituras a la API que cumplan el patrón reciben este error (null = normal) */
      async forzarError(patron, status, mensaje) {
        interceptar = patron ? { patron, status, mensaje } : null
        if (patron) await s('Fetch.enable', { patterns: [{ urlPattern: '*/api/*' }] })
        else await s('Fetch.disable')
      },
      cerrar: () => { eventos.delete(sessionId); return send('Target.disposeBrowserContext', { browserContextId }).catch(() => {}) },
    }
    return t
  }

  return {
    exe,
    errores,
    pestana,
    async cerrar() {
      try { await send('Browser.close') } catch { /* ya cerrado */ }
      try { ws.close() } catch { /* nada */ }
      await sleep(300)
      child.kill()
      try { fs.rmSync(dir, { recursive: true, force: true }) } catch { /* Windows tarda en soltarla */ }
    },
  }
}
