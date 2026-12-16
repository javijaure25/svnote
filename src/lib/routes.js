/**
 * Direcciones de la app: cada pantalla tiene la suya, así funcionan
 * Atrás/Adelante del navegador y, al recargar, se vuelve a la misma pantalla.
 *
 *   /                      Inicio
 *   /pagina/<id>           una reacción o una carpeta (la carpeta se abre con la vista de Proyecto)
 *   /inventario /papelera /espectros /buscador
 *   /laboratorio/<id>      página de otra persona (solo lectura)
 *
 * Por dentro, la pantalla activa es un «id de vista»: el id de la página, `__project__::<id>`,
 * `__inventory__`, `__lab__::<id>`…
 */

const FIXED = {
  __home__: '/',
  __inventory__: '/inventario',
  __trash__: '/papelera',
  __spectra__: '/espectros',
  __molecule_finder__: '/buscador',
}
const FIXED_BACK = Object.fromEntries(Object.entries(FIXED).map(([k, v]) => [v, k]))

const enc = encodeURIComponent

export function viewToPath(view) {
  if (!view) return '/'
  if (FIXED[view]) return FIXED[view]
  if (view.startsWith('__project__::')) return `/pagina/${enc(view.slice('__project__::'.length))}`
  if (view.startsWith('__lab__::')) return `/laboratorio/${enc(view.slice('__lab__::'.length))}`
  if (view.startsWith('__')) return '/'
  return `/pagina/${enc(view)}`
}

/**
 * Dirección → vista. `isFolder(id)` dice si una página es carpeta.
 * Devuelve null si la dirección no es de la app (p. ej. /admin).
 */
export function pathToView(pathname, { isFolder = () => false } = {}) {
  const p = String(pathname || '/').replace(/\/+$/, '') || '/'
  if (FIXED_BACK[p]) return FIXED_BACK[p]
  if (p === '/inicio') return '__home__'
  let m = /^\/pagina\/([^/]+)$/.exec(p)
  if (m) {
    const id = decodeURIComponent(m[1])
    return isFolder(id) ? `__project__::${id}` : id
  }
  m = /^\/laboratorio\/([^/]+)$/.exec(p)
  if (m) return `__lab__::${decodeURIComponent(m[1])}`
  // Ya no hay visor de espectros; una dirección antigua lleva a la lista
  if (/^\/espectro\/[^/]+$/.test(p)) return '__spectra__'
  return null
}

/** id de la página de una vista (la carpeta de `__project__::X` es X), o null */
export function pageIdOfView(view) {
  if (!view) return null
  if (view.startsWith('__project__::')) return view.slice('__project__::'.length)
  if (view.startsWith('__')) return null
  return view
}
