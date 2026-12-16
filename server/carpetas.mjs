/**
 * Carpetas: una página es carpeta si tiene `is_folder: true`.
 *
 * migrarCarpetas(): antes no había este campo. Una vez, al arrancar, cada página sin él recibe:
 *   - true  si tiene páginas dentro, o si está en la raíz sin dibujo ni pestañas (un proyecto vacío);
 *   - false en el resto (una reacción).
 * Solo añade el campo: no cambia nada más. Las páginas huérfanas (su carpeta ya no existe)
 * pasan a la raíz, con `parent_id_antes`. Se puede llamar siempre.
 */
export function esCarpetaAntigua(p, tieneHijas) {
  if (tieneHijas) return true
  const vacia = !p.canvas && !(p.tabs || []).some(t => !t.deleted_at)
  return !p.parent_id && vacia
}

export function migrarCarpetas(almacen) {
  const { state, save } = almacen
  const conHijas = new Set()
  for (const p of state.pages.values()) if (p.parent_id) conHijas.add(p.parent_id)
  let n = 0
  // Huérfanas (su carpeta ya no existe): a la raíz, para que no desaparezcan del árbol.
  // Se guarda de dónde venían en parent_id_antes.
  for (const p of state.pages.values()) {
    // Una carpeta dañada (no se pudo leer) sigue existiendo: sus páginas se quedan dentro
    if (!p.parent_id || state.pages.has(p.parent_id) || state.danadas?.has(p.parent_id)) continue
    p.parent_id_antes = p.parent_id
    p.parent_id = null
    save.page(p, { keepDate: true })
    n++
  }
  for (const p of state.pages.values()) {
    if (typeof p.is_folder === 'boolean') continue
    p.is_folder = esCarpetaAntigua(p, conHijas.has(p.id))
    save.page(p, { keepDate: true })
    n++
  }
  return n
}

/** ids de todas las páginas por debajo de `id` (a cualquier profundidad) */
export function descendientes(pages, id) {
  const hijas = new Map()
  for (const p of pages.values()) {
    if (!p.parent_id) continue
    if (!hijas.has(p.parent_id)) hijas.set(p.parent_id, [])
    hijas.get(p.parent_id).push(p.id)
  }
  const out = []
  const visto = new Set([id])
  const pila = [...(hijas.get(id) || [])]
  while (pila.length) {
    const x = pila.pop()
    if (visto.has(x)) continue
    visto.add(x)
    out.push(x)
    pila.push(...(hijas.get(x) || []))
  }
  return out
}
