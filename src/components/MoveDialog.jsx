import { useState } from 'react'
import { Folder, ChevronRight, ChevronDown } from 'lucide-react'
import Dialog from './ui/Dialog.jsx'
import { useApp } from '../store/AppContext.jsx'
import { isFolderNode } from '../store/usePages'
import { canMoveInto, ancestorsOf } from '../lib/tree.js'
import { useT } from '../store/useT'

/**
 * «Mover a…»: elige la carpeta de destino en el árbol.
 * No se puede elegir la propia carpeta ni sus subcarpetas (salen deshabilitadas).
 */
export default function MoveDialog({ pageId, onClose }) {
  const _ = useT()
  const { pages, movePage } = useApp()
  const node = (function find(list) { for (const n of list) { if (n.id === pageId) return n; const f = find(n.children || []); if (f) return f } return null })(pages)
  const currentParent = ancestorsOf(pages, pageId)?.slice(-1)[0]?.id ?? null
  const [target, setTarget] = useState(currentParent)
  const [open, setOpen] = useState(() => new Set((ancestorsOf(pages, pageId) || []).map(n => n.id)))

  const toggle = (id) => setOpen(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const ok = target !== currentParent && canMoveInto(pages, pageId, target)

  const row = (n, depth) => {
    if (!isFolderNode(n)) return null
    const allowed = canMoveInto(pages, pageId, n.id)
    const subfolders = (n.children || []).filter(isFolderNode)
    const isOpen = open.has(n.id)
    return (
      <div key={n.id}>
        <div
          className={`move-row${target === n.id ? ' selected' : ''}${allowed ? '' : ' disabled'}`}
          style={{ paddingLeft: 8 + depth * 14 }}
          role="treeitem"
          aria-selected={target === n.id}
          aria-disabled={!allowed}
          onClick={() => allowed && setTarget(n.id)}
          title={n.title}
        >
          <span className="move-chevron" onClick={(e) => { e.stopPropagation(); toggle(n.id) }}>
            {subfolders.length ? (isOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />) : null}
          </span>
          <Folder size={14} />
          <span className="move-label">{n.title || _('Untitled')}</span>
          {n.id === currentParent && <span className="move-here">{_('(current)')}</span>}
        </div>
        {isOpen && subfolders.map(c => row(c, depth + 1))}
      </div>
    )
  }

  return (
    <Dialog
      title={`${_('Move to…')} «${node?.title || _('Untitled')}»`}
      onClose={onClose}
      width={420}
      actions={<>
        <button className="ui-btn" onClick={onClose}>{_('Cancel')}</button>
        <button className="ui-btn ui-btn-primary" disabled={!ok} onClick={() => { if (movePage(pageId, target, Infinity)) onClose() }}>{_('Move here')}</button>
      </>}
    >
      <div className="move-tree" role="tree">
        <div className={`move-row${target === null ? ' selected' : ''}`} style={{ paddingLeft: 8 }} role="treeitem" aria-selected={target === null} onClick={() => setTarget(null)}>
          <span className="move-chevron" />
          <Folder size={14} />
          <span className="move-label">{_('Projects')} ({_('top level')})</span>
          {currentParent === null && <span className="move-here">{_('(current)')}</span>}
        </div>
        {pages.map(n => row(n, 1))}
      </div>
    </Dialog>
  )
}
