/**
 * Estados de una reacción/página.
 * - En los datos solo se guarda el CÓDIGO: draft · in-progress · complete · failed.
 * - El texto sale siempre de i18n (statusText), en el idioma actual: cambia al momento.
 * - normalizeStatus() convierte textos antiguos («Completada», «In progress»…) en el código.
 * Lo usan la app, las exportaciones, el historial y el servidor (migración al cargar).
 */
import { statusText } from '../i18n.js'

export const STATUS_CODES = ['draft', 'in-progress', 'complete', 'failed']

const COLORS = {
  'draft':       'var(--color-text-secondary)',
  'in-progress': 'var(--color-progress)',
  'complete':    'var(--color-accent)',
  'failed':      'var(--color-danger)',
}

// Textos que se han podido guardar en lugar del código (castellano e inglés, con variantes)
const ALIASES = {
  'draft': ['draft', 'borrador'],
  'in-progress': ['in-progress', 'in progress', 'inprogress', 'in_progress', 'en curso', 'en-curso', 'en progreso', 'en proceso', 'ongoing', 'running'],
  'complete': ['complete', 'completed', 'completada', 'completado', 'completa', 'completo', 'done', 'hecha', 'terminada'],
  'failed': ['failed', 'fail', 'fallida', 'fallido', 'fallada', 'error'],
}
const BY_TEXT = new Map(Object.entries(ALIASES).flatMap(([code, list]) => list.map(a => [a, code])))

/** Código del estado a partir de lo guardado (código o texto). null si no hay o no se reconoce. */
export function normalizeStatus(v) {
  if (v === null || v === undefined) return null
  const s = String(v).normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ')
  if (!s) return null
  return BY_TEXT.get(s) || null
}

/** Texto del estado en el idioma actual (o en `lang`, para exportaciones e historial) */
export const statusLabel = (value, lang) => statusText(normalizeStatus(value) || 'draft', lang)

/** { value, color, label }: `label` se traduce al leerlo, en el idioma actual */
export function statusInfo(value) {
  const code = normalizeStatus(value) || 'draft'
  return { value: code, color: COLORS[code], get label() { return statusText(code) } }
}

/** Para los menús: los cuatro estados, con su texto en el idioma actual al pintarlos */
export const STATUS_OPTIONS = STATUS_CODES.map(statusInfo)
