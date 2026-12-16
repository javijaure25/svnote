import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { X, Printer, FileDown, RefreshCw, AlertTriangle } from 'lucide-react'
import { useApp } from '../../store/AppContext.jsx'
import { buildSI, wrapSI } from '../../lib/si'
import { collectSI } from './collectSI'
import { notify } from '../../lib/ui'
import '../../styles/si.css'
import { tr, trf } from '../../i18n.js'

const safeFile = (s) => String(s || 'reaccion').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'reaccion'

/** Imprime un documento HTML en un iframe oculto (sin ventana emergente) */
function printHtml(html) {
  const frame = document.createElement('iframe')
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;'
  document.body.appendChild(frame)
  const doc = frame.contentDocument
  doc.open(); doc.write(html); doc.close()
  const go = () => {
    try { frame.contentWindow.focus(); frame.contentWindow.print() } finally {
      setTimeout(() => frame.remove(), 1500)
    }
  }
  // Espera a que carguen las imágenes
  const imgs = [...doc.images]
  if (!imgs.length) setTimeout(go, 50)
  else Promise.all(imgs.map(i => (i.complete ? null : new Promise(r => { i.onload = r; i.onerror = r })))).then(() => setTimeout(go, 50))
}

/**
 * Vista previa a pantalla completa de la SI.
 * request: { order, lang, options, format } del diálogo · entries: entradas del Scope
 */
export default function SIPreview({ request, entries, onClose, onOpenEntry }) {
  const { activeId, pages, getCompoundData, getTabsForFrag, getCanvas } = useApp()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [tick, setTick] = useState(0)

  const pageTitle = useMemo(() => {
    const find = (nodes) => { for (const n of nodes) { if (n.id === activeId) return n; const f = find(n.children || []); if (f) return f } return null }
    return find(pages)?.title || ''
  }, [pages, activeId])

  useEffect(() => {
    let alive = true
    const chosen = request.order.map(id => entries.find(e => e.id === id)).filter(Boolean)
    collectSI(chosen, { pageId: activeId, pageTitle, getCompoundData, getTabsForFrag, getCanvas }, { structures: request.options.structures })
      .then(d => { if (alive) { setData(d); setError('') } })
      .catch(e => { if (alive) setError(e.message || String(e)) })
    return () => { alive = false }
  }, [tick]) // eslint-disable-line react-hooks/exhaustive-deps

  const built = useMemo(() => (data ? buildSI({ ...data, lang: request.lang, options: request.options }) : null), [data, request])
  const previewDoc = useMemo(() => (built ? wrapSI(built.html, { mode: 'preview', title: 'SI' }) : ''), [built])

  const fileBase = `SI_${safeFile(data?.reactionName || pageTitle)}_${new Date().toISOString().slice(0, 10)}`

  const exportPdf = () => {
    if (!built) return
    printHtml(wrapSI(built.html, { mode: 'print', title: fileBase }))
  }
  const exportWord = () => {
    if (!built) return
    const html = wrapSI(built.html, { mode: 'word', title: fileBase })
    const url = URL.createObjectURL(new Blob(['﻿', html], { type: 'application/msword' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `${fileBase}.doc`
    document.body.appendChild(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1500)
    notify(trf("Downloaded {name}.doc", { name: fileBase }), { type: 'success' })
  }

  const productMissing = built ? built.missing.filter(m => m.id !== '__procedure__') : []
  const procMissing = built ? built.missing.find(m => m.id === '__procedure__') : null

  return createPortal(
    <div className="si-preview" role="dialog" aria-modal="true" aria-label={tr("SI preview")}>
      <header className="si-preview-bar">
        <b>{tr("SI preview")}</b>
        <span className="si-muted">{tr(request.lang === 'en' ? 'In English' : 'In Spanish')} · {trf(request.order.length === 1 ? '{n} product' : '{n} products', { n: request.order.length })}</span>
        <span className="si-spacer" />
        <button className="ui-btn" onClick={() => { setData(null); setTick(t => t + 1) }} title={tr("Read the data again (if you have completed any record)")}>
          <RefreshCw size={14} /> {tr("Refresh")}
        </button>
        <button className={`ui-btn${request.format === 'pdf' ? ' ui-btn-primary' : ''}`} onClick={exportPdf} disabled={!built}>
          <Printer size={14} /> {tr("Export PDF")}
        </button>
        <button className={`ui-btn${request.format === 'word' ? ' ui-btn-primary' : ''}`} onClick={exportWord} disabled={!built}>
          <FileDown size={14} /> {tr("Download Word")}
        </button>
        <button className="si-close" onClick={onClose} aria-label={tr("Close the preview")}><X size={18} /></button>
      </header>

      {built && (productMissing.length > 0 || procMissing) && (
        <div className="si-missing-summary" role="status">
          <AlertTriangle size={15} />
          <span>
            <b>{productMissing.length ? trf("Data missing in {n} product(s)", { n: productMissing.length, s: productMissing.length === 1 ? '' : 's' }) : tr("The general procedure is missing")}</b>
            {productMissing.map(m => (
              <span key={m.id}>
                {' · '}
                <button className="si-link" onClick={() => onOpenEntry(m.id)} title={trf("Open the record: missing {what}", { what: m.items.join(', ') })}>{m.label || '?'}</button>
                <span className="si-muted"> ({m.items.join(', ')})</span>
              </span>
            ))}
            {procMissing && productMissing.length > 0 && <span className="si-muted"> {tr("· the general procedure is missing (Procedure tab of the reaction)")}</span>}
          </span>
        </div>
      )}

      <div className="si-preview-body">
        {error && <div className="si-error">{tr("Could not prepare the SI:")} {error}</div>}
        {!built && !error && <div className="si-loading">{tr("Gathering data (characterization, PubChem names, structures)…")}</div>}
        {built && <iframe className="si-frame" title="SI" srcDoc={previewDoc} />}
      </div>
    </div>,
    document.body,
  )
}
