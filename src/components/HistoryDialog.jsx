import { useEffect, useState } from 'react'
import { Eye, RotateCcw } from 'lucide-react'
import Dialog from './ui/Dialog.jsx'
import { useApp } from '../store/AppContext.jsx'
import { useT } from '../store/useT'
import { fill } from '../i18n.js'
import { db } from '../lib/storage'
import { notify, confirmDialog } from '../lib/ui'
import { describeChange, timeAgo } from '../lib/history'
import LabPageView from './LabPageView.jsx'
import '../styles/history.css'

/**
 * Historial de una página. Lista legible de cambios, del más nuevo al más
 * viejo. «Ver esta versión» la enseña en solo lectura; «Volver a esta versión» solo lo tiene
 * quien puede editar la página (canRestore), pide confirmación y también queda anotado.
 */
export default function HistoryDialog({ pageId, canRestore = false, onClose }) {
  const _ = useT()
  const { personName, lang, applyRestoredPage } = useApp()
  const [entries, setEntries] = useState(null)
  const [error, setError] = useState('')
  const [viewing, setViewing] = useState(null) // { n, page }
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    db.rest.get(`/paginas/${encodeURIComponent(pageId)}/historial`).then(({ data, error: err }) => {
      if (!alive) return
      if (err) setError(err.message)
      else setEntries([...(data || [])].reverse())
    })
    return () => { alive = false }
  }, [pageId])

  const who = (e) => (e.sistema || (!e.usuario && !e.nombre) ? _('SVNote (automatic)') : (personName(e.usuario, { marcarBaja: false }) || e.nombre || _('Someone')))
  const last = entries?.[0]?.n

  const view = async (n) => {
    const { data, error: err } = await db.rest.get(`/paginas/${encodeURIComponent(pageId)}/historial/${n}`)
    if (err) { notify(err.message, { type: 'error' }); return }
    setViewing({ n, page: data })
  }

  const restore = async (e) => {
    const ok = await confirmDialog({
      title: _('Go back to this version?'),
      message: fill(_('The page will be as it was after change {n} ({when}). The current state stays in the history, so you can undo it.'), { n: e.n, when: timeAgo(e.fin || e.fecha, lang) }),
      confirmLabel: _('Go back to this version'),
      cancelLabel: _('Cancel'),
    })
    if (!ok) return
    setBusy(true)
    const { data, error: err } = await db.rest.post(`/paginas/${encodeURIComponent(pageId)}/historial/${e.n}/restaurar`, {})
    setBusy(false)
    if (err) { notify(err.message, { type: 'error' }); return }
    applyRestoredPage(data)
    notify(fill(_('Page restored to version {n}.'), { n: e.n }), { type: 'success' })
    onClose()
  }

  if (viewing) {
    return (
      <Dialog
        title={fill(_('Version {n}'), { n: viewing.n })}
        onClose={() => setViewing(null)}
        width={900}
        actions={<>
          <button className="ui-btn" onClick={() => setViewing(null)}>{_('Back to the history')}</button>
          {canRestore && viewing.n !== last && (
            <button className="ui-btn ui-btn-primary" disabled={busy} onClick={() => restore(entries.find(x => x.n === viewing.n))}>
              {_('Go back to this version')}
            </button>
          )}
        </>}
      >
        <div className="hist-version">
          <LabPageView pageId={pageId} page={viewing.page} versionLabel={fill(_('Version {n}'), { n: viewing.n })} />
        </div>
      </Dialog>
    )
  }

  return (
    <Dialog title={_('History')} onClose={onClose} width={620}
      actions={<button className="ui-btn" onClick={onClose}>{_('Close')}</button>}>
      {error && <p className="ui-dialog-msg">{error}</p>}
      {!error && !entries && <p className="ui-dialog-msg">{_('Loading…')}</p>}
      {entries && entries.length === 0 && <p className="ui-dialog-msg">{_('No changes recorded yet.')}</p>}
      {entries && entries.length > 0 && (
        <ol className="hist-list">
          {entries.map(e => (
            <li key={e.n} className={`hist-item${e.restaura ? ' hist-item--restore' : ''}`}>
              <ul className="hist-changes">
                {e.cambios.length === 0
                  ? <li>{fill(_('{name} made small changes'), { name: who(e) })}</li>
                  : e.cambios.map((c, i) => <li key={`${c.k}-${i}`}>{describeChange(c, who(e), _, lang, (id) => personName(id, { marcarBaja: false }))}</li>)}
              </ul>
              <div className="hist-meta">
                <span title={new Date(e.fin || e.fecha).toLocaleString(lang === 'en' ? 'en-GB' : 'es-ES')}>
                  {timeAgo(e.fin || e.fecha, lang)}
                </span>
                {e.n === last && <span className="hist-current">{_('current')}</span>}
                <span className="hist-actions">
                  <button className="hist-btn" onClick={() => view(e.n)}><Eye size={13} aria-hidden="true" /> {_('View this version')}</button>
                  {canRestore && e.n !== last && (
                    <button className="hist-btn" disabled={busy} onClick={() => restore(e)}><RotateCcw size={13} aria-hidden="true" /> {_('Go back to this version')}</button>
                  )}
                </span>
              </div>
            </li>
          ))}
        </ol>
      )}
    </Dialog>
  )
}
