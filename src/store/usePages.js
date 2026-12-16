import { useState } from 'react'

import { tr } from '../i18n.js'
import { isFolderNode } from '../lib/tree.js'

export function usePages() {
  const [pages, setPages] = useState([])
  const [activeId, setActiveId] = useState(null)
  const [expanded, setExpanded] = useState(new Set())

  // savedExpanded: carpetas abiertas recordadas; sin ellas, las de la raíz.
  // No abre ninguna página: la pantalla la decide la dirección (/pagina/<id>) o Inicio.
  const loadPages = (flatRows, savedExpanded = null) => {
    if (!flatRows?.length) return
    setPages(buildTree(flatRows))
    const ids = new Set(flatRows.map(r => r.id))
    setExpanded(Array.isArray(savedExpanded)
      ? new Set(savedExpanded.filter(id => ids.has(id)))
      : new Set(flatRows.filter(r => !r.parent_id).map(r => r.id)))
  }

  const expandIds = (list) => {
    setExpanded(s => (list.every(id => s.has(id)) ? s : new Set([...s, ...list])))
  }

  const addPage = (parentId = null, providedId = null, { folder = false, title = null } = {}) => {
    const id = providedId ?? crypto.randomUUID()
    const icon = folder ? '📁' : '📄'
    const newPage = { id, title: title || tr("Untitled"), icon, is_folder: folder, children: [] }
    if (parentId === null) {
      setPages(ps => [...ps, newPage])
    } else {
      setPages(ps => addChild(ps, parentId, newPage))
      setExpanded(s => new Set(s).add(parentId))
    }
    setActiveId(id)
    return id
  }

  const renamePage = (id, title) => {
    setPages(ps => updatePage(ps, id, p => ({ ...p, title })))
  }

  const deletePage = (id) => {
    setPages(ps => removePage(ps, id))
  }

  // Vuelve a poner en el árbol una página (con sus subpáginas) sacada de la Papelera.
  // Si su carpeta padre ya no existe, se coloca en la raíz.
  const restoreNode = (node, parentId = null, index = Infinity) => {
    setPages(ps => {
      const parentExists = parentId && findNode(ps, parentId)
      if (!parentExists) {
        const copy = ps.filter(p => p.id !== node.id)
        copy.splice(Math.min(index, copy.length), 0, node)
        return copy
      }
      return insertChild(ps, parentId, node, index)
    })
    if (parentId) setExpanded(s => new Set(s).add(parentId))
  }

  const toggleExpanded = (id) => {
    setExpanded(s => {
      const next = new Set(s)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }

  const movePage = (pageId, newParentId, newIndex) => {
    setPages(prev => {
      const clone = JSON.parse(JSON.stringify(prev))
      let extracted = null
      const extract = (nodes) => {
        for (let i = 0; i < nodes.length; i++) {
          if (nodes[i].id === pageId) { extracted = nodes.splice(i, 1)[0]; return true }
          if (nodes[i].children?.length && extract(nodes[i].children)) return true
        }
        return false
      }
      extract(clone)
      if (!extracted) return prev
      if (newParentId === null) {
        clone.splice(Math.max(0, Math.min(newIndex, clone.length)), 0, extracted)
      } else {
        const findParent = (nodes) => {
          for (const n of nodes) {
            if (n.id === newParentId) { n.children.splice(Math.max(0, Math.min(newIndex, n.children.length)), 0, extracted); return true }
            if (n.children?.length && findParent(n.children)) return true
          }
          return false
        }
        findParent(clone)
      }
      return clone
    })
    if (newParentId) setExpanded(s => new Set(s).add(newParentId))
  }

  return {
    pages, activeId, expanded, loadPages,
    setActiveId, addPage, renamePage, deletePage, restoreNode, toggleExpanded, movePage, expandIds
  }
}

export function findNode(pages, id) {
  for (const p of pages) {
    if (p.id === id) return p
    const found = findNode(p.children || [], id)
    if (found) return found
  }
  return null
}

/** Devuelve { node, parentId, index } de una página del árbol, o null. */
export function locateNode(pages, id, parentId = null) {
  for (let i = 0; i < pages.length; i++) {
    if (pages[i].id === id) return { node: pages[i], parentId, index: i }
    const found = locateNode(pages[i].children || [], id, pages[i].id)
    if (found) return found
  }
  return null
}

function insertChild(pages, parentId, child, index) {
  return pages.map(p => {
    if (p.id === parentId) {
      const children = p.children.filter(c => c.id !== child.id)
      children.splice(Math.min(index, children.length), 0, child)
      return { ...p, children }
    }
    return { ...p, children: insertChild(p.children, parentId, child, index) }
  })
}

export function buildTree(rows) {
  const sorted = [...rows].sort((a, b) => (a.position || 0) - (b.position || 0))
  const map = {}
  sorted.forEach(r => {
    map[r.id] = { id: r.id, title: r.title, icon: '📄', is_folder: typeof r.is_folder === 'boolean' ? r.is_folder : undefined, children: [], ...(r.danada ? { danada: true } : {}) }
  })
  const roots = []
  sorted.forEach(r => {
    if (r.parent_id && map[r.parent_id]) {
      map[r.parent_id].children.push(map[r.id])
    } else if (!r.parent_id || r.danada) {
      // Una dañada cuya carpeta no está a la vista (o no se sabe cuál es) va a la raíz
      roots.push(map[r.id])
    }
  })
  // Sin el campo (datos antiguos aún sin migrar): carpeta si tiene páginas dentro
  Object.values(map).forEach(n => {
    if (n.is_folder === undefined) n.is_folder = n.children.length > 0
    n.icon = n.is_folder ? '📁' : '📄'
  })
  return roots
}

/** ¿Es una carpeta? (está en lib/tree.js) */
export { isFolderNode }

function addChild(pages, parentId, child) {
  return pages.map(p => {
    if (p.id === parentId) return { ...p, children: [...p.children, child] }
    return { ...p, children: addChild(p.children, parentId, child) }
  })
}

function updatePage(pages, id, fn) {
  return pages.map(p => {
    if (p.id === id) return fn(p)
    return { ...p, children: updatePage(p.children, id, fn) }
  })
}

function removePage(pages, id) {
  return pages
    .filter(p => p.id !== id)
    .map(p => ({ ...p, children: removePage(p.children, id) }))
}

