import { useEffect, useState, useSyncExternalStore } from 'react'
import { AlertCircle } from 'lucide-react'
import { subscribeSave, getSaveState, discardPermanentErrors, retryFailed } from '../lib/saveQueue'
import Dialog from './ui/Dialog.jsx'
import '../styles/save.css'
import { tr, trf, relTime } from '../i18n.js'
import { useLang } from '../store/useT'

function describeKey(key) {
  const [kind, , what] = String(key).split(':')
  const KIND = { page: tr('Page'), tab: tr('Tab'), canvas: tr('Structure'), inv: tr('Inventory'), cat: tr('Catalog'), compound: tr('Compound'), profile: tr('Profile') }
  return `${KIND[kind] || kind}${what ? ` (${what})` : ''}`
}


/**
 * Píldora de guardado de la TopBar: «Guardado · hace X s», «Guardando…»,
 * «Sin conexión», «Error al guardar». + «Error · ver detalles» si hay errores permanentes.
 */
export default function SaveIndicator() {
  const { status, pending, failed, permanentErrors, lastSavedAt } = useSyncExternalStore(subscribeSave, getSaveState)
  useLang() // se vuelve a pintar al cambiar de idioma
  const [open, setOpen] = useState(false)
  const [now, setNow] = useState(() => Date.now())

  // Refresca «hace X s» cada 5 s
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 5000)
    return () => clearInterval(id)
  }, [])

  // Textos del objeto SV de la maqueta
  const waiting = pending + failed
  const text = {
    saved: lastSavedAt ? `${tr('Saved')} · ${relTime(lastSavedAt, Math.max(now, lastSavedAt))}` : tr('Saved'),
    saving: tr('Saving…'),
    offline: trf("Offline · {n} pending", { n: waiting, s: waiting === 1 ? '' : 's' }),
    error: tr("Error saving · Retry"),
  }[status]
  const title = status === 'saving' ? trf("{n} change(s) being sent", { n: pending }) : status === 'error' ? tr("Click to try again") : text

  return (
    <>
      <button
        type="button"
        className={`save-pill save-pill--${status}`}
        role="status"
        aria-live="polite"
        title={title}
        onClick={status === 'error' || status === 'offline' ? retryFailed : undefined}
      >
        <span className="save-pill-dot" aria-hidden="true" />
        {text}
      </button>
      {permanentErrors.length > 0 && (
        <button className="save-perm-btn" onClick={() => setOpen(true)}>
          <AlertCircle size={13} /> {tr("Error · see details")}
        </button>
      )}
      {open && (
        <Dialog
          title={tr("Changes that could not be saved")}
          labelledBy="save-errors-title"
          width={560}
          onClose={() => setOpen(false)}
          actions={
            <>
              <button className="ui-btn" onClick={() => setOpen(false)}>{tr("Close")}</button>
              <button className="ui-btn ui-btn-danger" onClick={() => { discardPermanentErrors(); setOpen(false) }}>{tr("Discard")}</button>
            </>
          }
        >
          <p className="ui-dialog-msg">
            {tr('The server rejected these changes (it is not a connection problem, so they are not retried). «Discard» only clears the list.')}
          </p>
          <ul className="save-perm-list">
            {permanentErrors.map(e => (
              <li key={e.id}>
                <strong>{describeKey(e.key)}</strong>
                {e.code && <span className="mono"> · {e.code}</span>}
                <div className="save-perm-msg">{e.message}</div>
              </li>
            ))}
          </ul>
        </Dialog>
      )}
    </>
  )
}
