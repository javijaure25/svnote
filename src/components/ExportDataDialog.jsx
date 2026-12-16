import { useEffect, useMemo, useState } from 'react'
import Dialog from './ui/Dialog.jsx'
import { db } from '../lib/storage'
import { notify } from '../lib/ui'
import { useT } from '../store/useT'
import { useApp } from '../store/AppContext.jsx'
import { fill, t } from '../i18n.js'
import { buildNotebookHtml, buildNotebookDoc } from '../lib/export/notebook'
import { buildWorkbook } from '../lib/export/workbook'
import { buildSvn } from '../lib/export/svn'
import { downloadBlob, svgToPng, safeFileName } from '../lib/export/download'

const FORMATS = [
  { id: 'pdf', label: 'PDF (printable notebook)' },
  { id: 'doc', label: 'Word (.doc)' },
  { id: 'xlsx', label: 'Excel (.xlsx)' },
  { id: 'zip', label: 'Full ZIP (JSON + attachments)' },
  { id: 'svn', label: 'SVNote (.svn)' },
]

/**
 * «Exportar datos» de una persona. En /admin para cualquiera; en
 * Ajustes, cada uno los suyos. person: { id, nombre }
 */
export default function ExportDataDialog({ person, onClose }) {
  const _ = useT()
  const app = useApp()
  const [projects, setProjects] = useState(null)
  const [all, setAll] = useState(true)
  const [picked, setPicked] = useState(() => new Set())
  const [format, setFormat] = useState('pdf')
  const [lang, setLang] = useState(app?.lang === 'en' ? 'en' : 'es')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    db.rest.get('/paginas?alcance=lab').then(({ data }) => {
      if (!alive || !Array.isArray(data)) return
      const mine = data.filter(p => p.autor === person.id && !p.deleted_at)
      const ids = new Set(mine.map(p => p.id))
      const all2 = new Set(data.map(p => p.id))
      // Proyectos: sus páginas raíz (o cuyo padre no es suyo)
      setProjects(mine.filter(p => !p.parent_id || !all2.has(p.parent_id) || !ids.has(p.parent_id)).sort((a, b) => (a.position || 0) - (b.position || 0)))
    })
    return () => { alive = false }
  }, [person.id])

  const query = useMemo(() => {
    const q = new URLSearchParams({ usuario: person.id })
    if (!all) q.set('proyectos', [...picked].join(','))
    return q
  }, [person.id, all, picked])

  const fileBase = safeFileName(fill(t('Notebook of {name}', lang), { name: person.nombre }))

  const run = async () => {
    setBusy(true)
    try {
      if (format === 'zip') {
        const q = new URLSearchParams(query); q.set('lang', lang)
        const a = document.createElement('a')
        a.href = `/api/exportar/zip?${q}`
        document.body.appendChild(a); a.click(); a.remove()
        onClose()
        return
      }
      // PDF: la ventana se abre YA (si no, el navegador la bloquea) y se rellena después
      const win = format === 'pdf' ? window.open('', '_blank') : null
      const { data: bundle, error } = await db.rest.get(`/exportar/datos?${query}`)
      if (error) { win?.close(); throw new Error(error.message) }
      if (!bundle.paginas.length) { win?.close(); notify(_('There is nothing to export in what you chose.'), { type: 'error' }); return }
      if (format === 'pdf') {
        const html = buildNotebookHtml(bundle, { lang, format: 'pdf' })
        if (win) { win.document.open(); win.document.write(html); win.document.close() }
        else downloadBlob(html, `${fileBase}.html`, 'text/html;charset=utf-8')
      } else if (format === 'doc') {
        const pngs = {}
        for (const p of bundle.paginas) if (p.canvas?.ketcher_svg) pngs[p.id] = await svgToPng(p.canvas.ketcher_svg)
        downloadBlob(buildNotebookDoc(bundle, { lang, pngs }), `${fileBase}.doc`, 'application/msword')
      } else if (format === 'xlsx') {
        const XLSX = await import('xlsx')
        XLSX.writeFile(buildWorkbook(bundle, XLSX, { lang }), `${fileBase}.xlsx`)
      } else if (format === 'svn') {
        downloadBlob(JSON.stringify(buildSvn(bundle), null, 2), `${fileBase}.svn`, 'application/json')
      }
      onClose()
    } catch (e) {
      notify(fill(_('Could not export: {msg}'), { msg: e.message }), { type: 'error' })
    } finally {
      setBusy(false)
    }
  }

  const toggle = (id) => setPicked(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })

  return (
    <Dialog
      title={fill(_('Export data of {name}'), { name: person.nombre })}
      onClose={onClose}
      width={520}
      labelledBy="export-data-title"
      actions={<>
        <button className="ui-btn" onClick={onClose}>{_('Cancel')}</button>
        <button className="ui-btn ui-btn-primary" onClick={run} disabled={busy || (!all && picked.size === 0)}>{busy ? _('Exporting…') : _('Export')}</button>
      </>}
    >
      <fieldset className="uab-parts">
        <legend className="ui-field-label">{_('Projects')}</legend>
        <label className="uab-check"><input type="radio" checked={all} onChange={() => setAll(true)} /> {_('Everything')}</label>
        <label className="uab-check"><input type="radio" checked={!all} onChange={() => setAll(false)} /> {_('Only these projects:')}</label>
        {!all && (
          <div className="exp-projects">
            {!projects && <span className="uab-optional">{_('Loading…')}</span>}
            {projects?.length === 0 && <span className="uab-optional">{_('No projects.')}</span>}
            {projects?.map(p => (
              <label key={p.id} className="uab-check">
                <input type="checkbox" checked={picked.has(p.id)} onChange={() => toggle(p.id)} /> {p.title || _('Untitled')}
              </label>
            ))}
          </div>
        )}
      </fieldset>
      <fieldset className="uab-parts">
        <legend className="ui-field-label">{_('Format')}</legend>
        {FORMATS.map(f => (
          <label key={f.id} className="uab-check"><input type="radio" name="exp-format" checked={format === f.id} onChange={() => setFormat(f.id)} /> {_(f.label)}</label>
        ))}
      </fieldset>
      <label>
        <span className="ui-field-label">{_('Language of the export')}</span>
        <select className="ui-input" value={lang} onChange={e => setLang(e.target.value)}>
          <option value="es">Español</option>
          <option value="en">English</option>
        </select>
      </label>
    </Dialog>
  )
}
