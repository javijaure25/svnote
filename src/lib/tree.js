/**
 * Árbol de páginas y carpetas: funciones puras.
 * Nodo: { id, title, is_folder, children: [...] }
 */

/** Las carpetas por encima de una página, de la raíz hacia abajo: [nodo, …] (sin la página) */
export function ancestorsOf(nodes, id, acc = []) {
  for (const n of nodes || []) {
    if (n.id === id) return acc
    const found = ancestorsOf(n.children, id, [...acc, n])
    if (found) return found
  }
  return null
}

/** ¿`id` está dentro de `ancestorId` (a cualquier profundidad), o es el mismo? */
export function isSelfOrDescendant(nodes, ancestorId, id) {
  if (ancestorId === id) return true
  const chain = ancestorsOf(nodes, id)
  return !!chain && chain.some(n => n.id === ancestorId)
}

/** ¿Se puede mover `id` dentro de `targetParentId` (null = raíz)? Nunca dentro de sí misma ni de sus subcarpetas */
export function canMoveInto(nodes, id, targetParentId) {
  if (!id) return false
  if (targetParentId == null) return true
  return !isSelfOrDescendant(nodes, id, targetParentId)
}

/** Todos los ids de un nodo y lo que tiene dentro */
export function subtreeIds(node, acc = []) {
  if (!node) return acc
  acc.push(node.id)
  for (const c of node.children || []) subtreeIds(c, acc)
  return acc
}

/**
 * Orden nuevo de los hermanos tras mover `id` a `parentId` en la posición `index`.
 * Devuelve [{ id, position }] para guardar (posiciones 0, 1, 2…).
 */
export function siblingPositions(nodes, id, parentId, index) {
  const find = (list, pid) => {
    if (pid == null) return list
    for (const n of list) {
      if (n.id === pid) return n.children || []
      const r = find(n.children || [], pid)
      if (r) return r
    }
    return null
  }
  const siblings = (find(nodes, parentId) || []).filter(n => n.id !== id).map(n => n.id)
  siblings.splice(Math.max(0, Math.min(index, siblings.length)), 0, id)
  return siblings.map((sid, position) => ({ id: sid, position }))
}

/** Filas planas → conjunto de ids escondidos por la papelera (borrados o dentro de algo borrado) */
export function hiddenByTrash(rows) {
  const byId = new Map(rows.map(r => [r.id, r]))
  const out = new Set()
  for (const r of rows) {
    let cur = r
    const seen = new Set()
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id)
      if (cur.deleted_at) { out.add(r.id); break }
      cur = cur.parent_id ? byId.get(cur.parent_id) : null
    }
  }
  return out
}

/** ¿Es una carpeta? (campo is_folder; sin él, si tiene páginas dentro) */
export const isFolderNode = (n) => !!n && (n.is_folder === true || (n.is_folder === undefined && (n.children?.length || 0) > 0))

export function findNodeIn(nodes, id) {
  for (const n of nodes || []) {
    if (n.id === id) return n
    const f = findNodeIn(n.children, id)
    if (f) return f
  }
  return null
}

/**
 * Dónde cae lo que se arrastra: encima (before), debajo (after) o dentro
 * (inside, solo en carpetas). Devuelve { parentId, index } para movePage, o null si no se puede.
 */
export function dropTarget(pages, draggedId, overId, pos) {
  const over = findNodeIn(pages, overId)
  if (!over || draggedId === overId) return null
  if (pos === 'inside') {
    if (!isFolderNode(over) || !canMoveInto(pages, draggedId, over.id)) return null
    return { parentId: over.id, index: Infinity }
  }
  const parent = ancestorsOf(pages, overId)?.slice(-1)[0] || null
  const parentId = parent?.id ?? null
  if (!canMoveInto(pages, draggedId, parentId)) return null
  const siblings = (parent ? parent.children : pages).filter(n => n.id !== draggedId)
  const i = siblings.findIndex(n => n.id === overId)
  return { parentId, index: pos === 'after' ? i + 1 : i }
}

