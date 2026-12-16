/**
 * CSV de las ejecuciones de una reacción.
 * Una fila por reactivo y ejecución; cada fila lleva SU ejecución, SUS condiciones y SU rendimiento.
 * Separado por «;» y con BOM, que es lo que abre bien Excel en español.
 */
import { getRuns, runLabel } from '../runs.js'
import { runReport, ROLE_LABELS } from '../pageReport.js'

const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`

/**
 * @param data  JSON de la pestaña «Datos de reacción»
 * @param _     traductor (clave en inglés → texto)
 * @returns el texto del CSV, o '' si no hay ninguna fila
 */
export function runsToCsv(data, _ = (s) => s) {
  const runs = getRuns(data)
  const head = [_('Run'), 'Batch', _('Date'), _('Temperature'), _('Time'), _('Other conditions'), _('Yield') + ' (%)',
    _('Compound'), _('Role'), _('MW (g/mol)'), _('Amount'), 'mmol', _('Equiv.'), _('Obtained'), 'CAS', 'SMILES']
  const lines = []
  runs.forEach((run, i) => {
    const rep = runReport(run, i)
    const cond = (k) => rep.condiciones.find(c => c.key === k)?.value || ''
    const otras = rep.condiciones.filter(c => c.key !== 'temp' && c.key !== 'time').map(c => `${_(c.label)}: ${c.value}`).join(' | ')
    const common = [runLabel(run, i), rep.batch, rep.fecha, cond('temp'), cond('time'), otras, rep.rendimiento !== null ? rep.rendimiento.toFixed(1) : '']
    if (!rep.filas.length) { lines.push([...common, '', '', '', '', '', '', '', '', '']); return }
    for (const f of rep.filas) {
      lines.push([...common, f.nombre, ROLE_LABELS[f.rol] ? _(ROLE_LABELS[f.rol]) : f.rol, f.mw, f.cantidad, f.mmol, f.eq, f.obtenido, f.cas, f.smiles])
    }
  })
  if (!lines.length) return ''
  return '﻿' + [head, ...lines].map(r => r.map(cell).join(';')).join('\r\n')
}

export function csvFileName(title, date = new Date()) {
  const base = String(title || 'reaccion').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w\- ]+/g, ' ').trim().replace(/\s+/g, '-').slice(0, 60) || 'reaccion'
  return `${base}-${date.toISOString().slice(0, 10)}.csv`
}
