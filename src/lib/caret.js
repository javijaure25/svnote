// Posición del cursor (caret) dentro de un <textarea>, sin librerías.
// Técnica del «div espejo»: se crea un div invisible con EXACTAMENTE los mismos
// estilos de texto que el textarea, se copia el texto hasta el cursor y se mide
// dónde cae un <span> colocado justo en esa posición.

const PROPS = [
  'direction', 'boxSizing', 'width', 'height', 'overflowX', 'overflowY',
  'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'borderStyle',
  'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
  'fontStyle', 'fontVariant', 'fontWeight', 'fontStretch', 'fontSize', 'fontSizeAdjust', 'lineHeight', 'fontFamily',
  'textAlign', 'textTransform', 'textIndent', 'textDecoration', 'letterSpacing', 'wordSpacing', 'tabSize',
]

/**
 * @param {HTMLTextAreaElement} el
 * @param {number} position  índice del carácter (p. ej. el de la «/»)
 * @returns {{ top: number, left: number, height: number }} relativo a la esquina
 *          superior izquierda del textarea (ya descontado su scroll)
 */
export function getCaretCoordinates(el, position) {
  const div = document.createElement('div')
  document.body.appendChild(div)
  const style = div.style
  const computed = window.getComputedStyle(el)

  style.whiteSpace = 'pre-wrap'
  style.wordWrap = 'break-word'
  style.position = 'absolute'
  style.visibility = 'hidden'
  style.top = '0'
  style.left = '-9999px'
  PROPS.forEach(p => { style[p] = computed[p] })
  style.overflow = 'hidden'

  div.textContent = el.value.substring(0, position)
  const span = document.createElement('span')
  // Un carácter para que el span tenga altura aunque esté al final de línea
  span.textContent = el.value.substring(position) || '.'
  div.appendChild(span)

  const lineHeight = parseFloat(computed.lineHeight) || parseFloat(computed.fontSize) * 1.4 || 18
  const coords = {
    top: span.offsetTop + parseFloat(computed.borderTopWidth || 0) - el.scrollTop,
    left: span.offsetLeft + parseFloat(computed.borderLeftWidth || 0) - el.scrollLeft,
    height: lineHeight,
  }
  document.body.removeChild(div)
  return coords
}
