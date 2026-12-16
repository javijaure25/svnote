import { useEffect, useRef, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import Popover from './ui/Popover.jsx'

/**
 * Menú de opciones (p. ej. el «⋯» de la barra lateral), sobre el Popover común:
 * se cierra con Escape y con clic fuera, y ese clic no activa nada de debajo.
 * Además ignora clics durante los primeros 300 ms (un doble clic sobre «⋯» no
 * puede elegir la primera opción sin querer).
 */
export default function RowMenu({ anchorEl, items, onClose }) {
  const [submenuItem, setSubmenuItem] = useState(null)
  const openedAt = useRef(Infinity)
  useEffect(() => { openedAt.current = performance.now() }, [])

  const choose = (fn) => (e) => {
    e.stopPropagation()
    // e.timeStamp usa el mismo reloj que performance.now()
    if (e.timeStamp - openedAt.current < 300) return
    fn()
    onClose()
  }

  return (
    <Popover anchorEl={anchorEl} onClose={onClose} align="end" width={210} className="row-menu-pop" role="menu">
      {items.map((it, i) => {
        if (it.sep) return <div key={i} className="row-menu-sep" />
        return (
          <div
            key={i}
            role="menuitem"
            tabIndex={-1}
            className={`row-menu-item ${it.danger ? 'danger' : ''} ${it.children ? 'has-sub' : ''}`}
            onMouseEnter={() => it.children ? setSubmenuItem(i) : setSubmenuItem(null)}
            onClick={it.children ? (e) => { e.stopPropagation(); setSubmenuItem(i) } : choose(it.onClick)}
          >
            {it.icon && <it.icon size={14} />}
            <span style={{ flex: 1 }}>{it.label}</span>
            {it.children && <ChevronRight size={12} />}
            {it.children && submenuItem === i && (
              <div className="row-submenu">
                {it.children.map((sub, j) => (
                  <button
                    key={j}
                    role="menuitem"
                    className={`row-menu-item ${sub.danger ? 'danger' : ''}`}
                    onClick={choose(sub.onClick)}
                  >
                    {sub.icon && <sub.icon size={14} />}
                    <span>{sub.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )
      })}
    </Popover>
  )
}
