import { useState } from 'react'
import { ChevronRight, ChevronDown, MapPin } from 'lucide-react'
import Popover from '../ui/Popover.jsx'
import { tr } from '../../i18n.js'

/**
 * Árbol de ubicaciones (solo para elegir). `renderActions(node)` añade botones a cada fila.
 * - selectedId: nodo marcado · onSelect(id)
 * - disabledIds: Set de ids que no se pueden elegir (p. ej. al mover, el nodo y sus hijos)
 */
export function LocationTree({ loc, selectedId, onSelect, disabledIds, renderActions, showCounts = true, defaultOpen = true }) {
  const [closed, setClosed] = useState(() => new Set())
  const toggle = (id) => setClosed(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })

  const renderNode = (node, depth) => {
    const kids = loc.childrenOf.get(node.id) || []
    const open = defaultOpen ? !closed.has(node.id) : closed.has(node.id)
    const disabled = disabledIds?.has(node.id)
    const total = loc.counts.total.get(node.id) || 0
    return (
      <li key={node.id} role="treeitem" aria-expanded={kids.length ? open : undefined} aria-selected={selectedId === node.id}>
        <div className={`invt-row${selectedId === node.id ? ' active' : ''}${disabled ? ' disabled' : ''}`} style={{ paddingLeft: 6 + depth * 16 }}>
          {kids.length
            ? <button className="invt-twisty" onClick={() => toggle(node.id)} aria-label={open ? 'Plegar' : 'Desplegar'}>
                {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              </button>
            : <span className="invt-twisty" />}
          <button className="invt-name" disabled={disabled} onClick={() => onSelect?.(node.id)} title={loc.pathOf(node.id)}>
            <MapPin size={12} className="invt-pin" /> {node.name}
          </button>
          {showCounts && <span className="invt-count" title={tr("Containers here (and inside)")}>{total}</span>}
          {renderActions?.(node)}
        </div>
        {kids.length > 0 && open && <ul role="group">{kids.map(k => renderNode(k, depth + 1))}</ul>}
      </li>
    )
  }

  const roots = loc.childrenOf.get(null) || []
  if (!roots.length) return <div className="invt-empty">{tr("No locations yet.")}</div>
  return <ul className="invt-tree" role="tree">{roots.map(r => renderNode(r, 0))}</ul>
}

/** Popover para elegir una ubicación (con «Todas las ubicaciones» opcional). */
export function LocationPicker({ anchorEl, loc, value, onPick, onClose, allowAll = true, allLabel = tr("All locations"), disabledIds, title = tr("Choose a location") }) {
  return (
    <Popover anchorEl={anchorEl} onClose={onClose} width={320} className="invt-picker">
      <div className="ui-popover-title">{title}</div>
      {allowAll && (
        <button className={`invt-all${!value ? ' active' : ''}`} onClick={() => { onPick(null); onClose() }}>
          {allLabel}
        </button>
      )}
      <div className="invt-picker-scroll">
        <LocationTree loc={loc} selectedId={value} disabledIds={disabledIds} onSelect={(id) => { onPick(id); onClose() }} />
      </div>
    </Popover>
  )
}
