import { useState, useEffect } from 'react'
import { db } from '../lib/storage'
import AdminUsersLocal from './AdminUsersLocal.jsx'
import '../styles/admin.css'
import { useT, useLang } from '../store/useT'
import { setCurrentLang, localeOf } from '../i18n.js'

// Claves en inglés: se traducen al pintarlas
const NAV = ['Users', 'Labs', 'Settings']
const LANGS = [['es', 'Español'], ['en', 'English']]

export default function AdminPanel({ session }) {
  const _ = useT()
  const lang = useLang()
  const [section, setSection] = useState('Users')
  const userId = session?.user?.id

  // /admin va fuera de AppProvider: el idioma sale del perfil del admin
  useEffect(() => {
    if (!userId) return
    let alive = true
    db.from('profiles').select('language').eq('id', userId).maybeSingle().then(({ data }) => {
      if (alive && data?.language) setCurrentLang(data.language)
    })
    return () => { alive = false }
  }, [userId])
  // Cambiarlo aquí lo cambia al momento y lo guarda en el perfil (vale también para el cuaderno)
  const changeLang = async (l) => {
    setCurrentLang(l)
    if (userId) await db.from('profiles').update({ language: l }).eq('id', userId)
  }

  const handleLogout = () => db.auth.signOut()

  return (
    <div className="adm-root">
      <div className="adm-topbar">
        <span className="adm-brand">SVNote <span className="adm-admin-tag">{_('Admin')}</span></span>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <div className="adm-lang" role="group" aria-label={_('Language')}>
            {LANGS.map(([code, label]) => (
              <button key={code} className={`adm-lang-btn${lang === code ? ' active' : ''}`} aria-pressed={lang === code} onClick={() => changeLang(code)}>{label}</button>
            ))}
          </div>
          <button className="adm-notebook-btn" onClick={() => window.open('/?notebook=1', '_blank')}>
            {_('Open my notebook ↗')}
          </button>
          <button className="adm-logout" onClick={handleLogout}>{_('Logout')}</button>
        </div>
      </div>
      <div className="adm-body">
        <nav className="adm-sidebar">
          {NAV.map(s => (
            <button
              key={s}
              className={`adm-nav-item${section === s ? ' active' : ''}`}
              onClick={() => setSection(s)}
            >
              {_(s)}
            </button>
          ))}
        </nav>
        <main className="adm-content">
          {section === 'Users'    && <AdminUsersLocal session={session} />}
          {section === 'Labs'     && <LabsSection />}
          {section === 'Settings' && <SettingsSection session={session} />}
        </main>
      </div>
    </div>
  )
}

function LabsSection() {
  const _ = useT()
  const [labs, setLabs] = useState([])
  const [loading, setLoading] = useState(true)
  // Nombre que se está escribiendo, por laboratorio
  const [nombres, setNombres] = useState({})
  const [guardando, setGuardando] = useState(null)
  const [msg, setMsg] = useState('')

  const guardarNombre = async (lab) => {
    const name = (nombres[lab.id] ?? lab.name ?? '').trim()
    if (!name) { setMsg(_('Enter the lab name.')); return }
    setGuardando(lab.id); setMsg('')
    const { data, error } = await db.from('labs').update({ name }).eq('id', lab.id).select()
    setGuardando(null)
    if (error) { setMsg(error.message); return }
    const nuevo = data?.[0]?.name ?? name
    setLabs(ls => ls.map(l => l.id === lab.id ? { ...l, name: nuevo } : l))
    setNombres(n => { const c = { ...n }; delete c[lab.id]; return c })
    setMsg(_('Lab name saved.'))
  }

  useEffect(() => {
    ;(async () => {
      const { data } = await db
        .from('labs')
        .select('*, profiles!owner_id(email, full_name)')
      if (data) setLabs(data)
      setLoading(false)
    })()
  }, [])

  if (loading) return <div className="adm-loading">{_('Loading…')}</div>

  return (
    <div>
      <div className="adm-section-title">{_('Labs')} <span className="adm-count">{labs.length}</span></div>
      {msg && <div className="adm-msg">{msg}</div>}
      <div className="adm-table-wrap">
        <table className="adm-table">
          <thead>
            <tr>
              <th>{_('Name')}</th>
              <th>{_('Owner')}</th>
              <th>{_('Owner email')}</th>
              <th>{_('Created')}</th>
            </tr>
          </thead>
          <tbody>
            {labs.map(lab => (
              <tr key={lab.id}>
                <td>
                  <div className="adm-lab-nombre">
                    <input
                      className="adm-input"
                      aria-label={_('Lab name')}
                      value={nombres[lab.id] ?? lab.name ?? ''}
                      maxLength={80}
                      onChange={e => setNombres(n => ({ ...n, [lab.id]: e.target.value }))}
                      onKeyDown={e => { if (e.key === 'Enter') guardarNombre(lab) }}
                    />
                    <button className="adm-btn-primary" onClick={() => guardarNombre(lab)}
                      disabled={guardando === lab.id || (nombres[lab.id] ?? lab.name) === lab.name}>
                      {_('Save name')}
                    </button>
                  </div>
                </td>
                <td>{lab.profiles?.full_name || '—'}</td>
                <td className="adm-td-mono">{lab.profiles?.email || '—'}</td>
                <td className="adm-td-dim">{lab.created_at ? new Date(lab.created_at).toLocaleDateString(localeOf()) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function SettingsSection() {
  const _ = useT()
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [changing, setChanging] = useState(false)
  const [msg, setMsg] = useState('')

  const handleChangePassword = async () => {
    if (newPassword.length < 6) { setMsg(_('Min. 6 characters')); return }
    if (newPassword !== confirmPassword) { setMsg(_('Passwords do not match')); return }
    setChanging(true)
    const { error } = await db.auth.updateUser({ password: newPassword })
    setChanging(false)
    if (error) { setMsg(error.message); return }
    setMsg(_('Password updated.'))
    setNewPassword('')
    setConfirmPassword('')
    setTimeout(() => setMsg(''), 3000)
  }

  return (
    <div>
      <div className="adm-section-title">{_('Admin settings')}</div>
      <div className="adm-settings-card">
        <div className="adm-settings-label">{_('Change your password')}</div>
        <input
          className="adm-input"
          type="password"
          placeholder={_('New password')}
          value={newPassword}
          onChange={e => setNewPassword(e.target.value)}
        />
        <input
          className="adm-input"
          type="password"
          placeholder={_('Confirm password')}
          value={confirmPassword}
          onChange={e => setConfirmPassword(e.target.value)}
        />
        {msg && <div className="adm-msg">{msg}</div>}
        <button className="adm-btn-primary" onClick={handleChangePassword} disabled={changing}>
          {changing ? _('Updating…') : _('Update password')}
        </button>
      </div>
    </div>
  )
}
