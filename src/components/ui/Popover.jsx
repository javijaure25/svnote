import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import '../../styles/ui.css'

/**
 * Popover anclado a un elemento (base de todos los menús).
 * - anchorEl: el elemento DOM junto al que se abre (p. ej. el botón que lo abre).
 * - Se abre debajo (o encima si no cabe), sin tapar el botón que lo abre.
 * - Se cierra con Escape o con un clic fuera.
 * - El clic que lo cierra NO llega a lo que haya debajo (se «consume»), para no
 *   activar sin querer otra opción u otra fila.
 */
export default function Popover({ anchorEl, onClose, children, align = 'start', width, className = '', role = 'dialog' }) {
  const ref = useRef(null)
  const [pos, setPos] = useState({ top: -9999, left: -9999 })

  useLayoutEffect(() => {
    if (!anchorEl || !ref.current) return
    const a = anchorEl.getBoundingClientRect()
    const p = ref.current.getBoundingClientRect()
    let top = a.bottom + 6
    if (top + p.height > window.innerHeight - 8) top = Math.max(8, a.top - p.height - 6)
    let left = align === 'end' ? a.right - p.width : a.left
    left = Math.min(Math.max(8, left), window.innerWidth - p.width - 8)
    setPos({ top, left })
  }, [anchorEl, align])

  useEffect(() => {
    const onDown = (e) => {
      if (ref.current?.contains(e.target) || anchorEl?.contains(e.target)) return
      // Consumir el clic que viene detrás de este mousedown
      const swallow = (ev) => { ev.stopPropagation(); ev.preventDefault() }
      document.addEventListener('click', swallow, { capture: true, once: true })
      setTimeout(() => document.removeEventListener('click', swallow, { capture: true }), 500)
      onClose?.()
    }
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose?.() } }
    const t = setTimeout(() => document.addEventListener('mousedown', onDown, true), 0)
    document.addEventListener('keydown', onKey, true)
    return () => {
      clearTimeout(t)
      document.removeEventListener('mousedown', onDown, true)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [anchorEl, onClose])

  return createPortal(
    <div
      ref={ref}
      className={`ui-popover ${className}`}
      role={role}
      style={{ top: pos.top, left: pos.left, width }}
    >
      {children}
    </div>,
    document.body
  )
}
