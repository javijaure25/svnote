// Historial de cambios: de las entradas del servidor a frases legibles
// («Ada cambió el rendimiento de SV-003 de 77 % a 91 %»). Sin React: lo usa HistoryDialog.
import { fill } from '../i18n.js'
import { statusLabel } from './status.js'
import { tabTypeLabel } from './tabTypes.js'

const PHRASES = {
  creada: '{name} created the page',
  title: '{name} renamed the page from «{a}» to «{b}»',
  status: '{name} changed the status from {a} to {b}',
  tags: '{name} changed the tags',
  batch_id: '{name} changed the batch from {a} to {b}',
  parent_id: '{name} moved the page',
  autor: '{name} assigned the page to {b}',
  papelera: '{name} moved the page to the Trash',
  restaurada: '{name} restored the page from the Trash',
  esquema: '{name} edited the scheme',
  pestana_nueva: '{name} added the tab {tab}',
  pestana_borrada: '{name} deleted the tab {tab}',
  pestana_recuperada: '{name} recovered the tab {tab}',
  pestana_quitada: '{name} removed the tab {tab}',
  pestana: '{name} edited the tab {tab}',
  ejecucion_nueva: '{name} added the run {batch}',
  ejecucion_borrada: '{name} deleted the run {batch}',
  rendimiento: '{name} changed the yield of {batch} from {a} to {b}',
  condiciones: '{name} changed the conditions of {batch}',
  tabla: '{name} edited the table of {batch}',
  notas_ejecucion: '{name} edited the notes of {batch}',
  datos_ejecucion: '{name} changed the details of {batch}',
  cierre: '{name} closed and signed {batch}',
  reapertura: '{name} reopened {batch}: «{motivo}»',
  restaurada_version: '{name} went back to version {n}',
}
/** Las claves que hay que traducir (para que el diccionario no se quede atrás) */
export const HISTORY_PHRASES = Object.values(PHRASES).concat(['{name} changed {what}', '{name} made small changes'])

const dash = (v) => (v === null || v === undefined || v === '' ? '—' : String(v))
const pct = (v) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? `${Number(v).toFixed(0)} %` : '—')

/** Una frase por cambio. `_` es la función de traducir (useT). */
export function describeChange(c, name, _, lang = 'es', personName = null) {
  const vars = { name, a: dash(c.antes), b: dash(c.despues), batch: c.batch || _('a run'), tab: c.tipo ? _(tabTypeLabel(c.tipo)) : '', motivo: c.motivo || '', n: c.n }
  if (c.k === 'status') {
    const lbl = (v) => (v ? statusLabel(v, lang) : '—')
    vars.a = lbl(c.antes); vars.b = lbl(c.despues)
  }
  if (c.k === 'rendimiento') { vars.a = pct(c.antes); vars.b = pct(c.despues) }
  if (c.k === 'autor') { vars.a = (personName && personName(c.antes)) || dash(c.antes); vars.b = (personName && personName(c.despues)) || dash(c.despues) }
  const phrase = PHRASES[c.k]
  return phrase ? fill(_(phrase), vars) : fill(_('{name} changed {what}'), { name, what: c.k })
}

/** «hace 2 h» / «2 h ago» */
export function timeAgo(iso, lang = 'es', now = Date.now()) {
  const t = new Date(iso).getTime()
  if (!Number.isFinite(t)) return ''
  const s = Math.round((t - now) / 1000)
  const rtf = new Intl.RelativeTimeFormat(lang === 'en' ? 'en' : 'es', { numeric: 'auto', style: 'short' })
  const abs = Math.abs(s)
  if (abs < 60) return rtf.format(s, 'second')
  if (abs < 3600) return rtf.format(Math.round(s / 60), 'minute')
  if (abs < 86400) return rtf.format(Math.round(s / 3600), 'hour')
  if (abs < 86400 * 30) return rtf.format(Math.round(s / 86400), 'day')
  return new Date(t).toLocaleDateString(lang === 'en' ? 'en-GB' : 'es-ES')
}
