/**
 * «Cuaderno de <nombre>»: las páginas de una persona en un HTML
 * imprimible (PDF con window.print()) o para Word (.doc = MHTML con los PNG dentro).
 * Sin React ni DOM: se usa en el navegador y en las pruebas de Node.
 *
 * bundle (GET /api/exportar/datos): { persona: {id, nombre, email}, laboratorio, generado,
 *   personas: {id: nombre}, paginas: [páginas completas] }
 */
import { buildPageReport, bestYield, svgToDataUrl, ROLE_LABELS } from '../pageReport.js'
import { t, fill } from '../../i18n.js'
import { fmtFecha } from '../runs.js'
import { statusLabel } from '../status.js'

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const nl2br = (s) => esc(s).replace(/\n/g, '<br>')

/** Páginas en el orden del árbol, con su proyecto y su informe */
export function notebookEntries(bundle, { lang = 'es' } = {}) {
  const pages = (bundle.paginas || []).filter(p => !p.deleted_at)
  const ids = new Set(pages.map(p => p.id))
  const byParent = {}
  pages.forEach(p => { (byParent[ids.has(p.parent_id) ? p.parent_id : ''] ||= []).push(p) })
  Object.values(byParent).forEach(list => list.sort((a, b) => (a.position || 0) - (b.position || 0)))
  const personName = (id) => {
    const n = bundle.personas?.[id]
    return n ? (n.baja ? `${n.nombre} (${t('former member', lang)})` : n.nombre) : ''
  }
  const out = []
  const walk = (p, proyecto) => {
    const kids = byParent[p.id] || []
    const report = buildPageReport(p, { personName, fragmentLabel: (i) => fill(t('Molecule {n}', lang), { n: i + 1 }) })
    const hasContent = report.ejecuciones.length || report.esquemaSvg || report.caracterizacion.length || report.procedimiento || report.notas || report.otras.length
    if (!kids.length || hasContent) out.push({ page: p, proyecto: proyecto?.title || '', report })
    kids.forEach(k => walk(k, proyecto || p))
  }
  ;(byParent[''] || []).forEach(p => walk(p, (byParent[p.id] || []).length ? p : null))
  return out
}

const CSS = `
@page { size: A4; margin: 18mm 16mm 18mm 16mm; }
* { box-sizing: border-box; }
body { font-family: "Segoe UI", Calibri, Arial, sans-serif; font-size: 10.5pt; color: #1F1E1B; line-height: 1.4; margin: 0; }
h1 { font-size: 22pt; margin: 0 0 6pt; }
h2 { font-size: 15pt; margin: 0 0 4pt; }
h3 { font-size: 11pt; text-transform: uppercase; letter-spacing: .03em; color: #5F5E5A; border-bottom: 1px solid #E4E2DC; padding-bottom: 2pt; margin: 14pt 0 6pt; }
h4 { font-size: 10.5pt; margin: 8pt 0 4pt; }
.cover { padding: 40mm 0 10mm; }
.cover p { color: #5F5E5A; margin: 2pt 0; }
.toc ol { padding-left: 18pt; }
.toc li { margin: 2pt 0; }
.toc .dim, .dim { color: #5F5E5A; }
.toc a { color: #1F1E1B; text-decoration: none; }
.rx { page-break-before: always; break-before: page; }
.proj { font-size: 9pt; color: #5F5E5A; text-transform: uppercase; letter-spacing: .04em; }
.meta { color: #5F5E5A; margin: 0 0 6pt; }
.scheme { max-width: 100%; max-height: 90mm; }
table { border-collapse: collapse; width: 100%; margin: 4pt 0; page-break-inside: avoid; }
th, td { border: 1px solid #D9D6CF; padding: 2pt 5pt; text-align: left; vertical-align: top; font-size: 9.5pt; }
th { background: #F6F5F2; }
td.num, th.num { text-align: right; }
dl { margin: 4pt 0; }
dt { font-weight: 600; float: left; clear: left; width: 42mm; }
dd { margin: 0 0 2pt 44mm; }
.run { page-break-inside: avoid; margin-bottom: 8pt; }
.sign { margin-top: 4pt; padding: 4pt 6pt; border: 1px solid #9FD3BC; background: #F4FAF7; font-size: 9pt; }
.sign code { font-family: Consolas, monospace; font-size: 8pt; word-break: break-all; }
.text { white-space: pre-wrap; }
@media screen { body { max-width: 190mm; margin: 0 auto; padding: 10mm; } .rx { border-top: 2px dashed #E4E2DC; padding-top: 10mm; margin-top: 10mm; } }
`

function runHtml(run, _) {
  const rows = run.filas.map(f => `<tr><td>${esc(f.nombre || '—')}</td><td>${esc(ROLE_LABELS[f.rol] ? _(ROLE_LABELS[f.rol]) : f.rol)}</td><td class="num">${esc(f.mw)}</td><td class="num">${esc(f.cantidad)}</td><td class="num">${esc(f.mmol)}</td><td class="num">${esc(f.eq)}</td><td class="num">${esc(f.obtenido)}</td></tr>`).join('')
  const conds = run.condiciones.map(c => `<dt>${esc(_(c.label))}</dt><dd>${esc(c.value)}</dd>`).join('')
  const head = [esc(run.label), run.batch && run.batch !== run.label ? esc(run.batch) : '', run.fecha ? esc(fmtFecha(run.fecha)) : '',
    run.rendimiento !== null ? `${run.rendimiento.toFixed(0)} %` : ''].filter(Boolean).join(' · ')
  const sign = run.cierre ? `<div class="sign">🔒 ${esc(fill(_('Closed by {name} on {date}'), { name: run.cierre.nombre || '', date: fmtFecha(String(run.cierre.fecha || '').slice(0, 10)) }))} · ${esc(_('Fingerprint (SHA-256)'))}: <code>${esc(run.cierre.hash || '')}</code></div>` : ''
  return `<div class="run"><h4>${head}</h4>
${rows ? `<table><thead><tr><th>${esc(_('Compound'))}</th><th>${esc(_('Role'))}</th><th class="num">MW</th><th class="num">${esc(_('Amount'))}</th><th class="num">mmol</th><th class="num">eq</th><th class="num">${esc(_('Obtained'))}</th></tr></thead><tbody>${rows}</tbody></table>` : ''}
${conds ? `<dl>${conds}</dl>` : ''}${run.notas ? `<p class="text">${nl2br(run.notas)}</p>` : ''}${sign}</div>`
}

/**
 * @param opts.format 'pdf' | 'doc'
 * @param opts.images { [pageId]: src } — por defecto, el SVG del esquema como data URL
 */
export function buildNotebookHtml(bundle, { lang = 'es', format = 'pdf', images = null } = {}) {
  const _ = (s) => t(s, lang)
  const entries = notebookEntries(bundle, { lang })
  const nombre = bundle.persona?.nombre || ''
  const title = fill(_('Notebook of {name}'), { name: nombre })
  const fecha = new Date(bundle.generado || Date.now()).toLocaleDateString(lang === 'en' ? 'en-GB' : 'es-ES')

  const toc = entries.map(({ page, proyecto, report }) => {
    const y = bestYield(report)
    return `<li><a href="#rx-${esc(page.id)}">${esc(report.title || _('Untitled'))}</a>${report.batch ? ` <span class="dim">· ${esc(report.batch)}</span>` : ''}${proyecto ? ` <span class="dim">· ${esc(proyecto)}</span>` : ''}${y !== null ? ` <span class="dim">· ${y.toFixed(0)} %</span>` : ''}</li>`
  }).join('\n')

  const sections = entries.map(({ page, proyecto, report: r }) => {
    const st = r.status ? statusLabel(r.status, lang) : ''
    const meta = [r.batch, st, fill(_('Author: {name}'), { name: r.autorNombre || nombre }),
      r.created_at ? fill(_('Created {date}'), { date: fmtFecha(r.created_at.slice(0, 10)) }) : '',
      r.updated_at ? fill(_('Updated {date}'), { date: fmtFecha(r.updated_at.slice(0, 10)) }) : ''].filter(Boolean).map(esc).join(' · ')
    const img = images ? images[page.id] : (r.esquemaSvg ? svgToDataUrl(r.esquemaSvg) : '')
    const yields = r.ejecuciones.filter(x => x.rendimiento !== null || x.obtenido !== null)
    return `<section class="rx" id="rx-${esc(page.id)}">
${proyecto ? `<div class="proj">${esc(proyecto)}</div>` : ''}<h2>${esc(r.title || _('Untitled'))}</h2>
<p class="meta">${meta}</p>
${img ? `<h3>${esc(_('Scheme'))}</h3><img class="scheme" src="${esc(img)}" alt="${esc(_('Reaction scheme'))}">` : ''}
${r.ejecuciones.length ? `<h3>${esc(_('Runs'))}</h3>${r.ejecuciones.map(run => runHtml(run, _)).join('\n')}` : ''}
${yields.length ? `<h3>${esc(_('Yields'))}</h3><table><thead><tr><th>${esc(_('Run'))}</th><th>${esc(_('Date'))}</th><th class="num">${esc(_('Yield'))}</th><th class="num">${esc(_('Obtained'))}</th></tr></thead><tbody>${yields.map(x => `<tr><td>${esc(x.label)}</td><td>${esc(fmtFecha(x.fecha))}</td><td class="num">${x.rendimiento !== null ? `${x.rendimiento.toFixed(1)} %` : ''}</td><td class="num">${x.obtenido !== null ? `${x.obtenido.toFixed(1)} mg` : ''}</td></tr>`).join('')}</tbody></table>` : ''}
${r.caracterizacion.length ? `<h3>${esc(_('Characterization'))}</h3>${r.caracterizacion.map(c => `${c.donde ? `<h4>${esc(c.donde)}</h4>` : ''}<dl>${c.campos.map(f => `<dt>${esc(_(f.label))}</dt><dd>${esc(f.value)}</dd>`).join('')}</dl>`).join('')}` : ''}
${r.procedimiento ? `<h3>${esc(_('Procedure'))}</h3><p class="text">${nl2br(r.procedimiento)}</p>` : ''}
${r.notas ? `<h3>${esc(_('Notes'))}</h3><p class="text">${nl2br(r.notas)}</p>` : ''}
${r.adjuntos.length ? `<h3>${esc(_('Spectra and attachments'))}</h3><ul>${r.adjuntos.map(a => `<li>${esc(a.name)} <span class="dim">· ${esc(a.pestana)}${a.donde ? ` · ${esc(a.donde)}` : ''}</span></li>`).join('')}</ul>` : ''}
</section>`
  }).join('\n')

  const htmlAttrs = format === 'doc'
    ? `xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"`
    : ''
  const wordHead = format === 'doc' ? '<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom></w:WordDocument></xml><![endif]-->' : ''
  const printScript = format === 'pdf' ? `<script>window.addEventListener('load', function () { setTimeout(function () { window.print() }, 400) })</script>` : ''

  return `<!DOCTYPE html>
<html lang="${lang}" ${htmlAttrs}>
<head><meta charset="utf-8"><title>${esc(title)}</title>${wordHead}<style>${CSS}</style></head>
<body>
<header class="cover"><h1>${esc(title)}</h1>
<p>${esc(bundle.laboratorio || '')}</p>
<p>${esc(fill(_('Exported on {date}'), { date: fecha }))} · ${esc(fill(_('{n} reactions'), { n: entries.length }))}</p></header>
<nav class="toc"><h2>${esc(_('Contents'))}</h2><ol>
${toc}
</ol></nav>
${sections}
${printScript}
</body>
</html>`
}

const toBase64 = (str) => {
  const bytes = new TextEncoder().encode(str)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}
const wrap76 = (b64) => b64.replace(/.{1,76}/g, '$&\r\n').trimEnd()

/**
 * Cuaderno para Word (.doc). pngs: { [pageId]: 'data:image/png;base64,…' } (los esquemas ya
 * pasados a PNG en el navegador). Devuelve el texto del archivo .doc (MHTML).
 */
export function buildNotebookDoc(bundle, { lang = 'es', pngs = {} } = {}) {
  const BASE = 'file:///C:/SVNote/cuaderno'
  const parts = []
  const images = {}
  let n = 0
  for (const [pageId, dataUrl] of Object.entries(pngs)) {
    const m = /^data:image\/png;base64,(.+)$/.exec(dataUrl || '')
    if (!m) continue
    const name = `cuaderno_files/esquema${++n}.png`
    images[pageId] = name
    parts.push({ location: `${BASE}/${name}`, type: 'image/png', base64: m[1] })
  }
  // Las páginas sin PNG van sin imagen (Word no abre SVG en data URL)
  const html = buildNotebookHtml(bundle, { lang, format: 'doc', images })
  const boundary = '----=_NextPart_SVNote_Cuaderno'
  const out = [
    'MIME-Version: 1.0',
    `Content-Type: multipart/related; boundary="${boundary}"; type="text/html"`,
    '',
    `--${boundary}`,
    'Content-Type: text/html; charset="utf-8"',
    'Content-Transfer-Encoding: base64',
    `Content-Location: ${BASE}/cuaderno.htm`,
    '',
    wrap76(toBase64(html)),
  ]
  for (const p of parts) {
    out.push('', `--${boundary}`, `Content-Type: ${p.type}`, 'Content-Transfer-Encoding: base64', `Content-Location: ${p.location}`, '', wrap76(p.base64))
  }
  out.push('', `--${boundary}--`, '')
  return out.join('\r\n')
}
