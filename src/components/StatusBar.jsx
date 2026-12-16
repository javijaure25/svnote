import { useEffect, useState } from 'react'
import { useApp } from '../store/AppContext.jsx'
import { useT } from '../store/useT.js'
import '../styles/statusbar.css'

function findPage(pages, id) {
  for (const p of pages) {
    if (p.id === id) return p
    const found = findPage(p.children, id)
    if (found) return found
  }
  return null
}

export default function StatusBar() {
  const { pages, activeId, user } = useApp()
  const active = activeId ? findPage(pages, activeId) : null
  const _ = useT()
  // ¿Datos de prueba? (lo dice el servidor en /salud)
  const [dev, setDev] = useState(false)
  useEffect(() => {
    let vivo = true
    fetch('/api/salud', { credentials: 'same-origin' })
      .then(r => (r.ok ? r.json() : null))
      .then(j => { if (vivo && j?.desarrollo) setDev(true) })
      .catch(() => {})
    return () => { vivo = false }
  }, [])

  return (
    <footer className="statusbar">
      <div className="status-left">
        <span>SVNote</span>
        <span className="status-sep">·</span>
        {user && <span>{user.full_name || user.email}</span>}
        {active && (
          <>
            <span className="status-sep">·</span>
            <span>{active.title}</span>
          </>
        )}
      </div>
      <div className="status-right">
        {dev && <span className="status-dev">{_('DEVELOPMENT MODE · test data')}</span>}
      </div>
    </footer>
  )
}