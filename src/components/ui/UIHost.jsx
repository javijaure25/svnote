import { useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { subscribeUI, getUIState, resolveDialog } from '../../lib/ui'
import Dialog from './Dialog.jsx'
import Toast from './Toast.jsx'

/** Pinta los toasts y el diálogo activo de lib/ui.js. Se monta una vez en main.jsx. */
export default function UIHost() {
  const { toasts, dialogs } = useSyncExternalStore(subscribeUI, getUIState)
  const dialog = dialogs[0]

  return (
    <>
      {dialog && <StandardDialog key={dialog.id} dialog={dialog} />}
      {toasts.length > 0 && createPortal(
        <div className="ui-toast-stack" aria-live="polite">
          {toasts.map(t => <Toast key={t.id} toast={t} />)}
        </div>,
        document.body
      )}
    </>
  )
}

function StandardDialog({ dialog }) {
  const [value, setValue] = useState(dialog.defaultValue ?? '')
  const isPrompt = dialog.kind === 'prompt'
  const cancel = () => resolveDialog(dialog.id, isPrompt ? null : false)
  const canConfirm = !isPrompt || !dialog.requireText || value === dialog.requireText
  const doConfirm = () => {
    if (!canConfirm) return
    resolveDialog(dialog.id, isPrompt ? value : true)
  }

  return (
    <Dialog
      title={dialog.title}
      labelledBy={`ui-dialog-${dialog.id}`}
      onClose={cancel}
      actions={
        <>
          <button className="ui-btn" onClick={cancel}>{dialog.cancelLabel}</button>
          <button
            className={`ui-btn ${dialog.danger ? 'ui-btn-danger' : 'ui-btn-primary'}`}
            onClick={doConfirm}
            disabled={!canConfirm}
          >
            {dialog.confirmLabel}
          </button>
        </>
      }
    >
      {dialog.message && <p className="ui-dialog-msg">{dialog.message}</p>}
      {dialog.details && (
        <ul className="ui-dialog-details">
          {dialog.details.map((d, i) => <li key={i}>{d}</li>)}
        </ul>
      )}
      {isPrompt && (
        <form onSubmit={(e) => { e.preventDefault(); doConfirm() }}>
          {dialog.label && <label className="ui-field-label">{dialog.label}</label>}
          <input
            className="ui-input"
            value={value}
            placeholder={dialog.placeholder}
            onChange={(e) => setValue(e.target.value)}
            autoFocus
          />
        </form>
      )}
    </Dialog>
  )
}
