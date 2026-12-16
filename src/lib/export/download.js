export function downloadBlob(data, name, type = 'application/octet-stream') {
  const blob = data instanceof Blob ? data : new Blob([data], { type })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}

/** SVG (texto) → PNG (data URL) con fondo blanco, por el canvas del navegador */
export function svgToPng(svg, maxW = 1200) {
  return new Promise((resolve) => {
    if (!svg) { resolve(null); return }
    const img = new Image()
    img.onload = () => {
      const w0 = img.naturalWidth || 800, h0 = img.naturalHeight || 400
      const k = Math.min(1, maxW / w0) * 2 // el doble de resolución, para que se imprima nítido
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(w0 * k)); canvas.height = Math.max(1, Math.round(h0 * k))
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = '#FFFFFF'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      try { resolve(canvas.toDataURL('image/png')) } catch { resolve(null) }
    }
    img.onerror = () => resolve(null)
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  })
}

/** Nombre de archivo sin caracteres que Windows no admite */
export const safeFileName = (s) => String(s || 'SVNote').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim()
