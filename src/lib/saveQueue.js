// ─────────────────────────────────────────────────────────────────────────────
// saveQueue.js — Cola de guardado fiable hacia el servidor
//
//   enqueue(key, fn, { delay })
//     · key: identifica QUÉ se guarda (p. ej. `tab:<id>:data`). Si llega otro
//       trabajo con la misma clave antes de ejecutarse, sustituye al anterior
//       (gana el último) y se reinicia la espera (debounce).
//     · fn: hace la escritura.
//     · delay: ms de espera antes de enviar (0 = enseguida).
//
//   Errores:
//     · De red o 5xx → reintentables: 3 reintentos (2 s, 5 s, 15 s). Si se
//       agotan, quedan en «fallidos» hasta «Reintentar» o hasta que vuelva la red.
//     · 4xx (400, 404, 409, columna inexistente, uuid inválido…) → permanentes:
//       no se reintentan, salen de la cola y se apuntan en `permanentErrors`.
//
// Estado (para SaveIndicator / SaveErrorBanner):
//   status: 'saved' | 'saving' | 'offline' | 'error'   (error = reintentos agotados)
//   permanentErrors: [{ id, key, message, code, at }]
// ─────────────────────────────────────────────────────────────────────────────

import { isUuid } from './ids'
import { isServerDown } from './storage/localBackend'

const RETRY_DELAYS = [2000, 5000, 15000]

const ID_KINDS = new Set(['page', 'tab', 'canvas', 'inv', 'cat'])

/** key → { fn, timer, attempt } trabajos esperando a ejecutarse */
const pending = new Map()
/** key → Promise   trabajos ejecutándose ahora */
const inflight = new Map()
/** key → { fn, error }   errores reintentables que agotaron los reintentos */
const failed = new Map()
/** errores permanentes (no se reintentan) */
let permanentErrors = []
let errSeq = 0
let lastSavedAt = null

let state = { status: 'saved', pending: 0, failed: 0, lastError: null, permanentErrors, busyKeys: [], failedKeys: [] }
const listeners = new Set()

// Sin red, o (modo local) con el servidor de datos caído
function isOffline() {
  return (typeof navigator !== 'undefined' && navigator.onLine === false) || isServerDown()
}

function computeStatus() {
  const busy = pending.size + inflight.size
  let status = 'saved'
  if (failed.size > 0) status = isOffline() ? 'offline' : 'error'
  else if (busy > 0) status = isOffline() ? 'offline' : 'saving'
  const lastError = failed.size ? [...failed.values()].at(-1).error : null
  state = {
    status, pending: busy, failed: failed.size, lastError, permanentErrors, lastSavedAt,
    // Claves concretas (para mostrar el estado de una pestaña)
    busyKeys: [...pending.keys(), ...inflight.keys()],
    failedKeys: [...failed.keys()],
  }
  listeners.forEach(l => l())
}

/**
 * ¿Merece la pena reintentar? Solo errores de red y 5xx.
 */
export function isRetryableError(err) {
  if (!err) return false
  const status = Number(err.status)
  if (Number.isFinite(status) && status > 0) return status >= 500 || status === 408 || status === 429
  const code = String(err.code || '')
  if (code) {
    if (/^(08|53|57|58)/.test(code)) return true
    return false
  }
  // Sin status ni code: fallo de red (fetch rechazado, sin conexión, CORS, timeout)
  const msg = String(err.message || err)
  return err.name === 'TypeError' || /fetch|network|timeout|abort|load failed/i.test(msg) || isOffline()
}

export function subscribeSave(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getSaveState() {
  return state
}

/** ¿Quedan cambios que todavía pueden guardarse? (los permanentes no cuentan) */
export function hasPendingSaves() {
  return pending.size + inflight.size + failed.size > 0
}

export function enqueue(key, fn, { delay = 0, ids = [] } = {}) {
  const [kind, id] = String(key).split(':')
  const badId = (ID_KINDS.has(kind) && !isUuid(id)) ? id : ids.find(x => x != null && !isUuid(x))
  if (badId !== undefined) {
    console.warn(`[saveQueue] Ignorado ${key}: «${badId}» no es un UUID válido`)
    return
  }
  const prev = pending.get(key)
  if (prev) clearTimeout(prev.timer)
  failed.delete(key) // un intento nuevo sustituye al que falló
  const job = { fn, attempt: 0, timer: null }
  pending.set(key, job)
  job.timer = setTimeout(() => run(key), delay)
  computeStatus()
}

function addPermanentError(key, error) {
  permanentErrors = [
    ...permanentErrors.filter(e => e.key !== key),
    {
      id: ++errSeq,
      key,
      message: error?.message || String(error),
      code: error?.code || (error?.status ? `HTTP ${error.status}` : ''),
      at: new Date().toISOString(),
    },
  ].slice(-50)
}

async function run(key) {
  const job = pending.get(key)
  if (!job) return
  // Una sola escritura en vuelo por clave: la última versión se envía la última.
  if (inflight.has(key)) {
    await inflight.get(key).catch(() => {})
    if (pending.get(key) !== job) return // otro trabajo lo sustituyó mientras esperaba
  }
  pending.delete(key)

  const p = (async () => {
    const res = await job.fn()
    if (res && res.error) {
      const e = res.error
      if (e && typeof e === 'object' && e.status == null && res.status != null) e.status = res.status
      throw e
    }
  })()
  inflight.set(key, p)
  computeStatus()

  try {
    await p
    inflight.delete(key)
    lastSavedAt = Date.now()
  } catch (error) {
    inflight.delete(key)
    if (pending.has(key)) { computeStatus(); return } // ya hay una versión más nueva en cola
    if (!isRetryableError(error)) {
      console.error(`[saveQueue] Error permanente guardando ${key} (no se reintenta):`, error)
      addPermanentError(key, error)
    } else if (job.attempt < RETRY_DELAYS.length) {
      console.warn(`[saveQueue] Error de red guardando ${key}; reintento ${job.attempt + 1}/${RETRY_DELAYS.length}`, error)
      const retry = { fn: job.fn, attempt: job.attempt + 1, timer: null }
      pending.set(key, retry)
      retry.timer = setTimeout(() => run(key), RETRY_DELAYS[job.attempt])
    } else {
      console.error(`[saveQueue] Reintentos agotados para ${key}:`, error)
      failed.set(key, { fn: job.fn, error })
    }
  }
  computeStatus()
}

/** Envía ya todo lo que está esperando su debounce. */
export function flushAll() {
  for (const [key, job] of pending) {
    clearTimeout(job.timer)
    run(key)
  }
}

/** Vuelve a intentar todo lo que agotó los reintentos (botón «Reintentar»). */
export function retryFailed() {
  const items = [...failed.entries()]
  failed.clear()
  items.forEach(([key, { fn }]) => enqueue(key, fn, { delay: 0 }))
  computeStatus()
}

/** Olvida los errores permanentes (botón «Descartar»). */
export function discardPermanentErrors() {
  permanentErrors = []
  computeStatus()
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => { if (failed.size) retryFailed(); else computeStatus() })
  window.addEventListener('offline', computeStatus)
  // Pestaña oculta (cambiar de app, minimizar): se envía todo ya.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushAll()
  })
  // Cerrar o recargar: enviar todo y avisar SOLO si quedan cambios reintentables.
  window.addEventListener('beforeunload', (e) => {
    flushAll()
    if (hasPendingSaves()) {
      e.preventDefault()
      e.returnValue = ''
    }
  })
}

/**
 * Envía lo pendiente y espera a que termine (como mucho `ms`). Se usa antes de pedir al
 * servidor algo que cambia la página entera (p. ej. cerrar y firmar una ejecución), para
 * que no llegue después un guardado viejo. Devuelve true si no queda nada por guardar.
 */
export function flushAndWait(ms = 5000) {
  flushAll()
  if (pending.size + inflight.size === 0) return Promise.resolve(true)
  return new Promise(resolve => {
    const done = (v) => { clearTimeout(timer); off(); resolve(v) }
    const off = subscribeSave(() => { if (pending.size + inflight.size === 0) done(true) })
    const timer = setTimeout(() => done(pending.size + inflight.size === 0), ms)
  })
}
