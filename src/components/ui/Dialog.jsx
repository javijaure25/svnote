import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import '../../styles/ui.css'

/**
 * Diálogo modal genérico.
 * - Cierra con Escape o clic fuera (llama a onClose).
 * - Pone el foco en el primer campo o botón al abrirse y lo devuelve al cerrarse.
 */
export default function Dialog({ title, children, actions, onClose, width = 440, labelledBy }) {
  const boxRef = useRef(null)
  const prevFocus = useRef(null)

  useEffect(() => {
    prevFocus.current = document.activeElement
    const el = boxRef.current?.querySelector('input, textarea, select, button.ui-btn-primary, button')
    el?.focus()
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose?.() } }
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('keydown', onKey, true)
      prevFocus.current?.focus?.()
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  return createPortal(
    <div className="ui-dialog-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.() }}>
      <div
        ref={boxRef}
        className="ui-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        style={{ maxWidth: width }}
      >
        {title && <h2 className="ui-dialog-title" id={labelledBy}>{title}</h2>}
        <div className="ui-dialog-body">{children}</div>
        {actions && <div className="ui-dialog-actions">{actions}</div>}
      </div>
    </div>,
    document.body
  )
}
