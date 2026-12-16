
import { tr } from '../i18n.js'// ─────────────────────────────────────────────────────────────────────────────
// ui.js — API imperativa para avisos y diálogos (sustituye a alert/confirm/prompt)
// El estado vive aquí (fuera de React) y lo pinta <UIHost/>, montado en main.jsx,
// así funciona desde cualquier sitio: componentes, AppContext, login, admin…
// ─────────────────────────────────────────────────────────────────────────────

let state = { toasts: [], dialogs: [] }
const listeners = new Set()
let seq = 0

function setState(patch) {
  state = { ...state, ...patch }
  listeners.forEach(l => l())
}

export function subscribeUI(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getUIState() {
  return state
}

const timers = new Map()

export function dismissToast(id) {
  clearTimeout(timers.get(id))
  timers.delete(id)
  setState({ toasts: state.toasts.filter(t => t.id !== id) })
}

/**
 * Muestra un aviso no bloqueante.
 * @param {string} message
 * @param {{ type?: 'info'|'success'|'error'|'warning', undo?: () => void, undoLabel?: string, duration?: number }} [opts]
 * @returns {number} id del aviso
 */
export function notify(message, opts = {}) {
  const id = ++seq
  const type = opts.type || 'info'
  const duration = opts.duration ?? (opts.undo ? 10000 : type === 'error' ? 8000 : 5000)
  const toast = { id, message, type, undo: opts.undo || null, undoLabel: opts.undoLabel || tr('Undo') }
  setState({ toasts: [...state.toasts.slice(-4), toast] })
  if (duration > 0) timers.set(id, setTimeout(() => dismissToast(id), duration))
  return id
}

// ── Diálogos (cola: se muestran de uno en uno) ──

function pushDialog(dialog) {
  return new Promise(resolve => {
    const id = ++seq
    setState({ dialogs: [...state.dialogs, { ...dialog, id, resolve }] })
  })
}

export function resolveDialog(id, value) {
  const d = state.dialogs.find(x => x.id === id)
  setState({ dialogs: state.dialogs.filter(x => x.id !== id) })
  d?.resolve(value)
}

/**
 * Pide confirmación. Devuelve true/false.
 * @param {string | { title?: string, message?: string, confirmLabel?: string, cancelLabel?: string, danger?: boolean, details?: string[] }} opts
 */
export function confirmDialog(opts) {
  const o = typeof opts === 'string' ? { message: opts } : opts
  return pushDialog({
    kind: 'confirm',
    title: o.title || tr("Are you sure?"),
    message: o.message || '',
    details: o.details || null,
    confirmLabel: o.confirmLabel || 'Aceptar',
    cancelLabel: o.cancelLabel || tr("Cancel"),
    danger: !!o.danger,
  })
}

/**
 * Pide un texto. Devuelve el texto o null si se cancela.
 * @param {{ title?: string, label?: string, defaultValue?: string, placeholder?: string, confirmLabel?: string, requireText?: string }} opts
 *   requireText: el botón solo se activa si el usuario escribe exactamente ese texto.
 */
export function promptDialog(opts = {}) {
  return pushDialog({
    kind: 'prompt',
    title: opts.title || '',
    label: opts.label || '',
    defaultValue: opts.defaultValue ?? '',
    placeholder: opts.placeholder || '',
    confirmLabel: opts.confirmLabel || 'Aceptar',
    cancelLabel: tr("Cancel"),
    requireText: opts.requireText || null,
    danger: !!opts.danger,
  })
}
