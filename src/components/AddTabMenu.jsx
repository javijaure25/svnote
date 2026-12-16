import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X, Search } from 'lucide-react'
import { TAB_GROUPS } from '../lib/tabTypes'
import { tr, trf } from '../i18n.js'

const MULTI_ALLOWED = new Set(['table', 'notes'])

const norm = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/**
 * Ventana «Añadir pestaña» (centrada). Se cierra con Escape, con la × o con un
 * clic en el fondo. Las pestañas recuperables llevan ↺ y vuelven con sus datos.
 */
export default function AddTabMenu({ targetName, targetLabel, hideReactionData, existingTypes = [], restorableTypes = [], onSelect, onClose }) {
  const [query, setQuery] = useState('')
  const inputRef = useRef(null)

  useEffect(() => {
    inputRef.current?.focus()
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [onClose])

  const groups = useMemo(() => {
    const q = norm(query)
    // Las etiquetas de tabTypes son claves en inglés: aquí se traducen
    return TAB_GROUPS.map(g => ({
      ...g,
      label: tr(g.label),
      items: g.items.map(it => ({ ...it, label: tr(it.label), desc: tr(it.desc) })).filter(it => {
        if (hideReactionData && it.type === 'reaction-data') return false
        if (!MULTI_ALLOWED.has(it.type) && existingTypes.includes(it.type)) return false
        return !q || norm(`${it.label} ${it.desc} ${it.type}`).includes(q)
      }),
    })).filter(g => g.items.length)
  }, [query, hideReactionData, existingTypes])

  const firstItem = groups[0]?.items[0]

  return createPortal(
    <div className="atm-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="atm" role="dialog" aria-modal="true" aria-labelledby="atm-title">
        <div className="atm-head">
          <h2 className="atm-title" id="atm-title">{tr("Add tab to")} {targetName}</h2>
          <button className="atm-close" onClick={onClose} aria-label={tr("Close")}><X size={16} /></button>
        </div>
        <div className="atm-search">
          <Search size={14} />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && firstItem) onSelect(firstItem.type) }}
            placeholder={tr("Search: NMR, HPLC, notes…")}
            aria-label={tr("Search tab")}
          />
        </div>

        {groups.length === 0 && <div className="atm-empty">{tr("No tab matches.")}</div>}

        {groups.map(group => (
          <div key={group.label} className="atm-group">
            <div className="atm-group-title">{group.label.toUpperCase()}</div>
            <div className="atm-grid">
              {group.items.map(it => {
                const restorable = restorableTypes.includes(it.type)
                return (
                  <button
                    key={it.type}
                    className={`atm-item${restorable ? ' atm-item--restore' : ''}`}
                    onClick={() => onSelect(it.type)}
                    title={restorable ? trf("{name} · comes back with its data", { name: it.desc }) : it.desc}
                  >
                    <span className="atm-item-label">{it.label}</span>{restorable && <span className="atm-item-mark" aria-label={tr("Recover")}>↺</span>}
                  </button>
                )
              })}
            </div>
          </div>
        ))}

        <p className="atm-note">{trf("The ones marked with ↺ were deleted before in {target}: if you add them, they come back with the data they had.", { target: targetLabel || targetName })}</p>
      </div>
    </div>,
    document.body
  )
}
