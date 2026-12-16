/**
 * Estilos de Ketcher aislados. El CSS de ketcher-react define variables en :root
 * (para TODA la página). Dos de ellas se llaman igual que las de la app
 * (--color-text-secondary, --color-background-primary): al abrir el editor, los textos
 * secundarios de la app se volvían azules y así seguían hasta recargar, porque el CSS de
 * Ketcher se queda cargado.
 * Solución: el CSS se carga como texto (?inline) y las variables de :root que la app ya
 * tiene pasan a valer SOLO dentro del editor (.svn-ketcher). Las demás siguen en :root
 * (las usan también los menús de Ketcher que se pintan fuera de su caja).
 */
export const KETCHER_SCOPE = 'svn-ketcher'

/**
 * css: el CSS de Ketcher · appDefines(nombre) → true si la app ya tiene esa variable.
 * Devuelve el CSS con esas variables movidas de :root a .svn-ketcher.
 */
export function scopeKetcherCss(css, appDefines) {
  return String(css).replace(/:root\s*\{([^{}]*)\}/g, (m, body) => {
    const decls = body.split(';').map(s => s.trim()).filter(Boolean)
    const mine = [], shared = []
    for (const d of decls) {
      const name = d.slice(0, d.indexOf(':')).trim()
      ;(name.startsWith('--') && appDefines(name) ? mine : shared).push(d)
    }
    return `${shared.length ? `:root{${shared.join(';')}}` : ''}${mine.length ? `.${KETCHER_SCOPE}{${mine.join(';')}}` : ''}`
  })
}

/** Pone los estilos de Ketcher en la página (una sola vez), ya aislados */
export function installKetcherStyles(css) {
  if (typeof document === 'undefined' || document.getElementById('svnote-ketcher-css')) return
  const rootStyle = getComputedStyle(document.documentElement)
  const scoped = scopeKetcherCss(css, (name) => rootStyle.getPropertyValue(name).trim() !== '')
  const el = document.createElement('style')
  el.id = 'svnote-ketcher-css'
  el.textContent = scoped
  document.head.appendChild(el)
}
