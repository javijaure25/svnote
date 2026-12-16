import { useState, useEffect, useRef } from 'react'
import { Trash2 } from 'lucide-react'
import { db } from '../lib/storage'
import { useApp } from '../store/AppContext.jsx'
import '../styles/labmembers.css'
import { useT } from '../store/useT'

// Papel y estado: se guardan como código; esto es su texto (clave en inglés)
const ROLE_TEXT = { admin: 'Administrator', member: 'Member', guest: 'Guest' }
const STATUS_TEXT = { active: 'active', blocked: 'blocked', pending: 'pending', invited: 'invited' }

export default function LabMembers({ onClose }) {
  const _ = useT()
  const { user } = useApp()
  const [labId, setLabId] = useState(null)
  const [members, setMembers] = useState([])
  const [isAdmin, setIsAdmin] = useState(false)
  const [loading, setLoading] = useState(true)
  const ref = useRef(null)

  // Se cierra con Esc o con un clic fuera
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }
    document.addEventListener('keydown', onKey, true)
    ref.current?.focus()
    return () => document.removeEventListener('keydown', onKey, true)
  }, [onClose])

  useEffect(() => {
    if (!user) return
    ;(async () => {
      const { data: profile } = await db
        .from('profiles').select('lab_id').eq('id', user.id).single()
      if (!profile?.lab_id) { setLoading(false); return }
      setLabId(profile.lab_id)
      const { data: rows } = await db
        .from('lab_members').select('*').eq('lab_id', profile.lab_id)
      if (rows) {
        setMembers(rows)
        const me = rows.find(m => m.user_id === user.id)
        setIsAdmin(me?.role === 'admin')
      }
      setLoading(false)
    })()
  }, [user?.id])

  const removeMember = async (memberId) => {
    if (!labId) return
    await db.from('lab_members').delete().eq('id', memberId).eq('lab_id', labId)
    setMembers(m => m.filter(x => x.id !== memberId))
  }

  const displayName = (m) => m.full_name || m.email?.split('@')[0] || '?'

  return (
    <>
      <div className="labmembers-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div ref={ref} className="labmembers-panel" role="dialog" aria-modal="true" aria-label={_('Lab members')} tabIndex={-1}>
        <div className="labmembers-header">
          <span className="labmembers-title">{_('Lab members')}</span>
          <button className="labmembers-close" onClick={onClose} aria-label={_('Close')} title={_('Close')}>×</button>
        </div>

        <div className="labmembers-list">
          {loading ? (
            <div style={{ padding: '12px 14px', fontSize: 12, color: 'var(--text-muted)' }}>{_('Loading…')}</div>
          ) : members.length === 0 ? (
            <div style={{ padding: '12px 14px', fontSize: 12, color: 'var(--text-muted)' }}>{_('No members yet.')}</div>
          ) : members.map(m => (
            <div key={m.id} className="labmembers-row">
              <div className="lm-avatar">{displayName(m).charAt(0).toUpperCase()}</div>
              <div className="lm-info">
                <div className="lm-name">{displayName(m)}</div>
                <div className="lm-email">{m.email}</div>
              </div>
              <span className={`lm-badge ${m.role}`}>{_(ROLE_TEXT[m.role] || m.role)}</span>
              <span className={`lm-status-badge ${m.status}`}>{_(STATUS_TEXT[m.status] || m.status)}</span>
              {isAdmin && m.user_id !== user?.id && (
                <button className="lm-del" onClick={() => removeMember(m.id)} title={_('Remove member')}>
                  <Trash2 size={12} />
                </button>
              )}
            </div>
          ))}
        </div>

        {/* En local se invita desde /admin → Usuarios (enlace de un solo uso) */}
        {isAdmin && (
          <div className="labmembers-invite">
            <a className="lm-invite-btn" href="/admin">{_('Invite from Admin → Users')}</a>
          </div>
        )}
      </div>
      </div>

    </>
  )
}
