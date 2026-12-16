/**
 * Excel de una persona con la librería xlsx (ya instalada).
 * - Hoja «Resumen»: una fila por ejecución (reacción, batch, fecha, rendimiento…).
 * - Una hoja por reacción con sus tablas de estequiometría (una por ejecución).
 * XLSX se pasa como parámetro: así sirve en el navegador y en las pruebas de Node.
 */
import { notebookEntries } from './notebook.js'
import { t } from '../../i18n.js'
import { statusLabel } from '../status.js'

/** Nombre de hoja válido (≤31, sin []:*?/\) y sin repetir */
export function sheetName(base, used) {
  const clean = String(base || 'Hoja').replace(/[[\]:*?/\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 31) || 'Hoja'
  let name = clean, n = 1
  while (used.has(name.toLowerCase())) { const suf = ` (${++n})`; name = clean.slice(0, 31 - suf.length) + suf }
  used.add(name.toLowerCase())
  return name
}

const num = (s) => { const v = parseFloat(String(s).replace(',', '.')); return Number.isFinite(v) ? v : (s || '') }

export function buildWorkbook(bundle, XLSX, { lang = 'es' } = {}) {
  const _ = (s) => t(s, lang)
  const entries = notebookEntries(bundle, { lang })
  const wb = XLSX.utils.book_new()
  const used = new Set()

  const resumen = [[_('Reaction'), _('Project'), _('Batch'), _('Status'), _('Date'), _('Yield') + ' (%)', _('Obtained') + ' (mg)', _('Sheet')]]
  const sheets = []
  for (const { proyecto, report: r } of entries) {
    const name = sheetName(r.batch ? `${r.batch} ${r.title}` : r.title, used)
    const runs = r.ejecuciones.length ? r.ejecuciones : [null]
    for (const run of runs) {
      resumen.push([r.title, proyecto, run?.batch || r.batch, r.status ? statusLabel(r.status, lang) : '', run?.fecha || '', run?.rendimiento ?? '', run?.obtenido ?? '', name])
    }
    const aoa = [[r.title], [_('Project'), proyecto], [_('Batch'), r.batch], [_('Status'), r.status ? statusLabel(r.status, lang) : ''], []]
    for (const run of r.ejecuciones) {
      aoa.push([`${_('Run')}: ${run.label}`, run.batch, run.fecha, run.rendimiento !== null ? `${run.rendimiento.toFixed(1)} %` : ''])
      aoa.push([_('Compound'), _('Role'), _('MW (g/mol)'), _('Amount'), 'mmol', 'eq', _('Obtained'), 'CAS', 'SMILES'])
      for (const f of run.filas) aoa.push([f.nombre, f.rol, num(f.mw), f.cantidad, num(f.mmol), num(f.eq), f.obtenido, f.cas, f.smiles])
      for (const c of run.condiciones) aoa.push([_(c.label), c.value])
      if (run.cierre) aoa.push([_('Closed'), run.cierre.nombre, run.cierre.fecha, run.cierre.hash])
      aoa.push([])
    }
    sheets.push([name, aoa])
  }
  const ws = XLSX.utils.aoa_to_sheet(resumen)
  ws['!cols'] = [{ wch: 36 }, { wch: 24 }, { wch: 12 }, { wch: 14 }, { wch: 12 }, { wch: 12 }, { wch: 14 }, { wch: 28 }]
  XLSX.utils.book_append_sheet(wb, ws, sheetName(_('Summary'), used))
  for (const [name, aoa] of sheets) {
    const s = XLSX.utils.aoa_to_sheet(aoa)
    s['!cols'] = [{ wch: 28 }, { wch: 14 }, { wch: 12 }, { wch: 14 }, { wch: 10 }, { wch: 8 }, { wch: 12 }, { wch: 14 }, { wch: 30 }]
    XLSX.utils.book_append_sheet(wb, s, name)
  }
  return wb
}
