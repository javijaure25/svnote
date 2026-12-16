import { stockBadge } from '../../lib/stock'
import { tr, trf, localeOf, getCurrentLang } from '../../i18n.js'

export const UNITS = ['mg', 'g', 'kg', 'mL', 'µL', 'L', 'mmol', 'mol', 'unidades']
/** Unidad para enseñar («unidades» se guarda así; se traduce al pintarla) */
export const unitLabel = (u) => (u === 'unidades' ? tr('units') : u)

export const emptyContainer = () => ({
  name: '', synonyms: [], cas: '', smiles: '', mw: '', density: '',
  totalAmount: '', currentAmount: '', unit: 'g', containerSize: '', barcode: '',
  locationId: '', location: '', notes: '',
})

/** Texto sin tildes y en minúsculas (para buscar «acido» y encontrar «Ácido») */
export const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

/** Fracción que queda (0–1) o null */
export function stockFraction(it) {
  const total = parseFloat(it.totalAmount), curr = parseFloat(it.currentAmount)
  if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(curr)) return null
  return Math.max(0, Math.min(1, curr / total))
}

export { stockBadge }

const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`

/** CSV (separado por «;», que es lo que abre bien Excel en español) */
export function containersToCsv(items, pathOf) {
  const head = ['Nombre', tr("Synonyms"), 'CAS', 'SMILES', 'Cantidad', 'Cantidad inicial', 'Unidades', 'Envase', tr("Barcode"), tr("Location"), tr("Safety data sheet")]
  const rows = items.map(it => [
    it.name, (it.synonyms || []).join(', '), it.cas, it.smiles, it.currentAmount, it.totalAmount, it.unit,
    it.containerSize, it.barcode, pathOf(it), it.safetySheet?.url || it.safetySheet?.path || '',
  ])
  return '\uFEFF' + [head, ...rows].map(r => r.map(csvCell).join(';')).join('\r\n')
}

export function downloadText(text, filename, type = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

/** Abre una página imprimible con la selección */
export function printContainers(items, pathOf) {
  const w = window.open('', '_blank')
  if (!w) return false
  const lang = getCurrentLang()
  const rows = items.map(it => `<tr><td>${esc(it.name)}</td><td>${esc(it.cas)}</td><td class="n">${esc(it.currentAmount)} ${esc(unitLabel(it.unit))}</td><td>${esc(it.containerSize)}</td><td>${esc(it.barcode)}</td><td>${esc(pathOf(it))}</td></tr>`).join('')
  w.document.write(`<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>${esc(tr('My selection'))} · SVNote</title>
<style>body{font:13px system-ui,sans-serif;margin:24px;color:#1F1E1B}h1{font-size:18px;margin:0 0 4px}p{color:#5F5E5A;margin:0 0 16px}
table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #E4E2DC;padding:6px 8px;text-align:left}th{font-size:11px;text-transform:uppercase;color:#8A8984}
td.n{font-family:ui-monospace,monospace;white-space:nowrap}</style></head><body>
<h1>${esc(tr('My selection'))}</h1><p>${esc(trf(items.length === 1 ? '{n} container' : '{n} containers', { n: items.length }))} · ${new Date().toLocaleString(localeOf(lang))}</p>
<table><thead><tr><th>${esc(tr('Name'))}</th><th>CAS</th><th>${esc(tr('Amount'))}</th><th>${esc(tr('Container'))}</th><th>${esc(tr('Code'))}</th><th>${esc(tr('Location'))}</th></tr></thead><tbody>${rows}</tbody></table>
<script>window.onload=()=>window.print()</script></body></html>`)
  w.document.close()
  return true
}
