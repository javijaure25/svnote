import '../styles/snippets.css'
import { tr } from '../i18n.js'

/**
 * Menú «/» de snippets (solo pinta: la lógica está en useSlashSnippets).
 * Los botones usan onMouseDown + preventDefault para no quitar el foco al textarea.
 */
export default function SnippetMenu({ menu }) {
  const { items, filter, focused, setFocused, menuRef, apply, close, position } = menu
  // Junto al cursor (div espejo en lib/caret.js); si no se pudo calcular, debajo del cuadro
  const style = position ? { top: position.top, left: position.left } : undefined
  return (
    <div className="snippet-menu" ref={menuRef} role="listbox" aria-label={tr("Snippets")} style={style}>
      <div className="snippet-menu-header">
        <span className="snippet-menu-icon">/</span>
        <span className="snippet-menu-filter">{filter || tr("Type to filter…")}</span>
        <button
          className="snippet-menu-close"
          onMouseDown={(e) => { e.preventDefault(); close() }}
          aria-label={tr("Close")}
        >
          ×
        </button>
      </div>

      {items.length === 0 && (
        <div style={{ padding: '12px', fontSize: 12, color: 'var(--text-muted)', textAlign: 'center' }}>
          {tr("No matching snippets")}
        </div>
      )}

      {items.map((s, i) => (
        <button
          key={s.id}
          className={`snippet-item ${i === focused ? 'focused' : ''}`}
          role="option"
          aria-selected={i === focused}
          onMouseDown={(e) => { e.preventDefault(); apply(s) }}
          onMouseEnter={() => setFocused(i)}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span className="snippet-item-name">{s.name}</span>
            <span className={`snippet-item-badge ${s.kind}`}>{s.kind === 'system' ? tr("built-in") : tr("mine")}</span>
          </div>
          <span className="snippet-item-preview">{(s.text || '').slice(0, 80)}…</span>
        </button>
      ))}
    </div>
  )
}
