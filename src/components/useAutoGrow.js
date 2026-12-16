import { useLayoutEffect } from 'react'

/**
 * El <textarea> crece en altura con el texto: sin scroll propio.
 * Se recalcula cada vez que cambia `value` (y al cambiar el ancho de la ventana).
 */
export function useAutoGrow(ref, value) {
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const fit = () => {
      el.style.height = 'auto'
      el.style.height = `${el.scrollHeight + 2}px` // +2: bordes
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [ref, value])
}
