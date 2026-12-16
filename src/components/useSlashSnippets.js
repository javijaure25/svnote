import { useEffect, useRef, useState } from 'react'
import { mergeSnippets, filterSnippets } from '../lib/snippets'
import { getCaretCoordinates } from '../lib/caret'

const MENU_WIDTH = 320

// Posición del menú junto a la «/» (relativa al contenedor posicionado del textarea)
function menuPositionFor(ta, index) {
  if (!ta) return null
  const c = getCaretCoordinates(ta, index)
  let left = ta.offsetLeft + c.left
  const maxLeft = ta.offsetLeft + ta.clientWidth - MENU_WIDTH
  if (left > maxLeft) left = Math.max(ta.offsetLeft, maxLeft)
  return { top: ta.offsetTop + c.top + c.height + 4, left }
}

/**
 * Menú «/» de snippets para un textarea (Notas y Procedimiento).
 * - Se abre al escribir «/» al principio de una línea.
 * - Filtra con lo que se escribe después de la «/».
 * - Se cierra al borrar la «/», con Escape, al perder el foco o con un clic fuera.
 * - ↑ ↓ Enter desde el propio textarea (el foco nunca sale de él).
 */
export function useSlashSnippets({ text, onTextChange, textareaRef, userSnippets }) {
  const [open, setOpen] = useState(false)
  const [start, setStart] = useState(null)   // posición de la «/»
  const [filter, setFilter] = useState('')
  const [focused, setFocused] = useState(0)
  const [position, setPosition] = useState(null)   // { top, left } junto al cursor
  const menuRef = useRef(null)

  const items = filterSnippets(mergeSnippets(userSnippets), filter)

  const close = () => { setOpen(false); setStart(null); setFilter(''); setFocused(0) }

  const handleChange = (e) => {
    const val = e.target.value
    const pos = e.target.selectionStart
    onTextChange(val)
    const lineStart = val.lastIndexOf('\n', pos - 1) + 1
    if (val.slice(lineStart, pos) === '/') {
      setStart(lineStart); setFilter(''); setFocused(0); setOpen(true)
      setPosition(menuPositionFor(e.target, lineStart))
      return
    }
    if (!open || start === null) return
    // Se borró la «/» (o el cursor quedó antes): cerrar
    if (val[start] !== '/' || pos <= start) { close(); return }
    const typed = val.slice(start + 1, pos)
    if (/[\n\r]/.test(typed)) { close(); return }
    setFilter(typed)
    setFocused(0)
  }

  const apply = (snippet) => {
    if (start === null) return
    const end = start + 1 + filter.length
    const newText = text.slice(0, start) + snippet.text + text.slice(end)
    const caret = start + snippet.text.length
    onTextChange(newText)
    close()
    setTimeout(() => {
      const ta = textareaRef.current
      if (!ta) return
      ta.focus()
      ta.setSelectionRange(caret, caret)
    }, 0)
  }

  const handleKeyDown = (e) => {
    if (!open) return
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close() }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setFocused(f => Math.min(f + 1, Math.max(0, items.length - 1))) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setFocused(f => Math.max(f - 1, 0)) }
    else if (e.key === 'Enter' && items[focused]) { e.preventDefault(); apply(items[focused]) }
  }

  // Al perder el foco: cerrar (los botones del menú usan onMouseDown + preventDefault,
  // así que pulsar uno no quita el foco al textarea)
  const handleBlur = () => { if (open) close() }

  // Clic fuera del menú y del textarea: cerrar
  useEffect(() => {
    if (!open) return
    const onDown = (e) => {
      if (menuRef.current?.contains(e.target) || textareaRef.current?.contains(e.target)) return
      setOpen(false); setStart(null); setFilter(''); setFocused(0)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open, textareaRef])

  return { open, items, filter, focused, setFocused, menuRef, position, handleChange, handleKeyDown, handleBlur, apply, close }
}
