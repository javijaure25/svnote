import { X } from 'lucide-react'
import { dismissToast } from '../../lib/ui'
import '../../styles/ui.css'
import { tr } from '../../i18n.js'

/** Un aviso de la pila de toasts. Con `undo`, muestra el botón «Deshacer». */
export default function Toast({ toast }) {
  const { id, message, type, undo, undoLabel } = toast
  return (
    <div className={`ui-toast ui-toast-${type}`} role={type === 'error' ? 'alert' : 'status'}>
      <span className="ui-toast-msg">{message}</span>
      {undo && (
        <button
          className="ui-toast-undo"
          onClick={() => { dismissToast(id); undo() }}
        >
          {undoLabel}
        </button>
      )}
      <button className="ui-toast-close" onClick={() => dismissToast(id)} aria-label={tr("Close notice")}>
        <X size={14} />
      </button>
    </div>
  )
}
