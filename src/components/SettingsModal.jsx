import { useState, useEffect, lazy, Suspense } from 'react'
import { X, User, Palette, MessageSquareText, HardDrive, Keyboard, KeyRound, ExternalLink } from 'lucide-react'
import OpenWithSettings from './OpenWithSettings.jsx'
import { db } from '../lib/storage'
import { useApp } from '../store/AppContext.jsx'
import SnippetEditorList from './SnippetEditorList.jsx'
const ExportDataDialog = lazy(() => import('./ExportDataDialog.jsx'))
import { useT } from '../store/useT'
import '../styles/settings.css'
import { notify, promptDialog } from '../lib/ui'
import { tr, trf, localeOf } from '../i18n.js'

const SECTIONS = [
  // Las etiquetas son claves en inglés: se traducen al pintarlas
  { id: 'profile',    label: 'Profile',          icon: User },
  { id: 'appearance', label: 'Appearance',      icon: Palette },
  { id: 'snippets',   label: 'Snippets',        icon: MessageSquareText },
  { id: 'data',       label: 'Data and backups',  icon: HardDrive },
  { id: 'openwith',   label: 'Programs to open files', icon: ExternalLink },
  { id: 'shortcuts',  label: 'Shortcuts',          icon: Keyboard },
  { id: 'account',    label: 'Account',          icon: KeyRound },
]

const SHORTCUTS = [
  ['Ctrl+K',       'Search pages, compounds or actions'],
  ['Alt+N',        'New page'],
  ['Alt+Shift+N',  'New project (folder)'],
  ['Alt+← / Alt+→', 'Back / forward'],
  ['Ctrl+B',       'Show/hide sidebar'],
  ['/',            'Insert snippet (in Notes and Procedure)'],
  ['Escape',       'Close dialog or menu'],
]

const BACKUP_KEY = 'svnote-last-export'

export default function SettingsModal({ onClose }) {
  const { user, deleteAllData, batchPrefix, setBatchPrefix, lang, setLang, signOut } = useApp()
  const _ = useT()
  const isAdminUser = user?.id === '7c75199a-9fc7-4a19-ae74-d9cd012c04ae'
  const [activeSection, setActiveSection] = useState('profile')
  const [profile, setProfile] = useState({ fullName: '', institution: '' })
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [density, setDensity] = useState('normal')
  const [deleting, setDeleting] = useState(false)
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [changingPwd, setChangingPwd] = useState(false)
  const [pwdSaved, setPwdSaved] = useState(false)
  // Modo local: carpeta datos/ y copias en datos_copias/<fecha>/
  const [localData, setLocalData] = useState(null)   // { datos, carpeta, copias, ultima }
  const [backingUp, setBackingUp] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  useEffect(() => {
    if (activeSection !== 'data') return
    let alive = true
    db.backups.info().then(info => { if (alive) setLocalData(info) }).catch(() => {})
    return () => { alive = false }
  }, [activeSection])
  const makeBackup = async () => {
    setBackingUp(true)
    try {
      const copia = await db.backups.make()
      setLocalData(await db.backups.info())
      notify(trf("Backup made in {path}", { path: copia.ruta }), { type: 'success' })
    } catch (e) {
      notify(trf("Could not make the backup: {error}", { error: e.message }), { type: 'error' })
    } finally {
      setBackingUp(false)
    }
  }
  const fmtDateTime = (iso) => {
    if (!iso) return tr('never')
    try { return new Date(iso).toLocaleString(localeOf(lang), { dateStyle: 'medium', timeStyle: 'short' }) } catch { return iso }
  }

  const [lastExport, setLastExport] = useState(() => {
    try { return localStorage.getItem(BACKUP_KEY) } catch { return null }
  })

  useEffect(() => {
    if (!user) return
    ;(async () => {
      const { data } = await db.from('profiles').select('full_name, institution, batch_prefix, ui_density, language').eq('id', user.id).maybeSingle()
      if (data) {
        setProfile({ fullName: data.full_name || '', institution: data.institution || '' })
        if (data.batch_prefix) setBatchPrefix(data.batch_prefix)
        // Siempre una de las tres opciones (los valores antiguos o en inglés se traducen)
        const D = { compact: 'compacta', compacta: 'compacta', normal: 'normal', comfortable: 'espaciosa', spacious: 'espaciosa', espaciosa: 'espaciosa' }
        setDensity(D[String(data.ui_density || '').toLowerCase()] || 'normal')
        if (data.language) setLang(data.language)
      }
    })()
  }, [user?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onExport = () => { try { setLastExport(localStorage.getItem(BACKUP_KEY)) } catch { /* nada */ } }
    window.addEventListener('svnote-exported', onExport)
    return () => window.removeEventListener('svnote-exported', onExport)
  }, [])

  const handleSaveProfile = async () => {
    if (!user) return
    setSaving(true)
    const { error } = await db.from('profiles').upsert({
      id: user.id,
      full_name: profile.fullName || null,
      institution: profile.institution || null,
      batch_prefix: batchPrefix || null,
      ui_density: density,
      language: lang,
    }, { onConflict: 'id' })
    setSaving(false)
    if (error) { notify(trf("Could not save: {error}", { error: error.message }), { type: 'error' }); return }
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  const handleDeleteAll = async () => {
    const input = await promptDialog({
      title: tr("Delete all data"),
      label: tr("This deletes all your pages, tabs and inventory. Type DELETE to confirm:"),
      requireText: 'DELETE',
      confirmLabel: tr("Delete everything"),
      danger: true,
    })
    if (input !== 'DELETE') return
    setDeleting(true)
    await deleteAllData()
    setDeleting(false)
    onClose()
  }

  const handleChangePassword = async () => {
    if (newPassword.length < 6) { notify(tr("The password must have at least 6 characters"), { type: 'error' }); return }
    if (newPassword !== confirmPassword) { notify(tr("The passwords do not match"), { type: 'error' }); return }
    setChangingPwd(true)
    const { error } = await db.auth.updateUser({ password: newPassword })
    setChangingPwd(false)
    if (error) { notify(error.message, { type: 'error' }); return }
    setPwdSaved(true)
    setNewPassword('')
    setConfirmPassword('')
    setTimeout(() => setPwdSaved(false), 2000)
  }

  const initials = (profile.fullName || user?.email || '?').charAt(0).toUpperCase()
  const lastExportText = lastExport
    ? new Date(lastExport).toLocaleString(localeOf(), { dateStyle: 'medium', timeStyle: 'short' })
    : tr("never (from this browser)")

  useEffect(() => {
    const handler = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [onClose])

  return (
    <div className="sett-overlay" onClick={onClose}>
      <div className="sett-modal" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={tr("Preferences")}>
        <div className="sett-header">
          <span className="sett-title">{tr("Preferences")}</span>
          <button className="smod-close-btn" onClick={onClose} aria-label={tr("Close")}><X size={16} /></button>
        </div>

        <div className="sett-body">
          <nav className="sett-sidebar">
            {SECTIONS.map(s => {
              const Icon = s.icon
              return (
                <button
                  key={s.id}
                  className={`sett-nav-item${activeSection === s.id ? ' active' : ''}`}
                  onClick={() => setActiveSection(s.id)}
                >
                  <Icon size={15} />
                  <span>{tr(s.label)}</span>
                </button>
              )
            })}
          </nav>

          <div className="sett-content">
            {activeSection === 'profile' && (
              <div className="sett-section">
                <div className="sett-section-title">{tr("Profile")}</div>
                <div className="sett-avatar">{initials}</div>
                <div className="sett-fields">
                  <SField label={tr("Full name")} value={profile.fullName}
                    onChange={v => setProfile(p => ({ ...p, fullName: v }))} placeholder={tr("Your name")} />
                  <SField label={tr("Email")} value={user?.email || ''} readOnly />
                  <SField label={tr("Institution / lab")} value={profile.institution}
                    onChange={v => setProfile(p => ({ ...p, institution: v }))} placeholder={tr("e.g. Dept. of Organic Chemistry")} />
                  <SField label={tr("Batch ID prefix")} value={batchPrefix}
                    onChange={v => setBatchPrefix(v)} placeholder="SV" />
                </div>
                <button className="sett-btn-primary" onClick={handleSaveProfile} disabled={saving}>
                  {saving ? tr('Saving…') : saved ? `✓ ${tr('Saved')}` : tr("Save changes")}
                </button>
              </div>
            )}

            {activeSection === 'appearance' && (
              <div className="sett-section">
                <div className="sett-section-title">{tr("Appearance")}</div>
                <div className="sett-row">
                  <span className="sett-row-label">{tr("Language")}</span>
                  <select className="sett-select" value={lang} onChange={e => setLang(e.target.value)}>
                    <option value="es">Español</option>
                    <option value="en">English</option>
                  </select>
                </div>
                <div className="sett-row">
                  <span className="sett-row-label">{tr("Density")}</span>
                  <div className="sett-toggle-group">
                    {[['compacta', 'Compact'], ['normal', 'Normal'], ['espaciosa', 'Spacious']].map(([v, l]) => (
                      <button key={v} type="button" aria-pressed={density === v} className={`sett-toggle-btn${density === v ? ' active' : ''}`} onClick={() => setDensity(v)}>
                        {tr(l)}
                      </button>
                    ))}
                  </div>
                </div>
                <button className="sett-btn-primary" onClick={handleSaveProfile} disabled={saving}>
                  {saving ? tr('Saving…') : saved ? `✓ ${tr('Saved')}` : tr("Save preferences")}
                </button>
              </div>
            )}

            {activeSection === 'snippets' && (
              <div className="sett-section">
                <div className="sett-section-title">Snippets</div>
                <p className="sett-desc">{tr("Texts you can insert by typing «/» at the start of a line in Notes and Procedure. They are saved automatically.")}</p>
                <div className="sett-snippets">
                  <SnippetEditorList />
                </div>
              </div>
            )}

            {activeSection === 'data' && (
              <div className="sett-section">
                <div className="sett-section-title">{tr("Data and backups")}</div>
                <div className="sett-actions">
                  <div className="sett-action-card">
                    <div className="sett-action-info">
                      <div className="sett-action-label">{tr("Data folder")}</div>
                      <div className="sett-action-desc">
                        {tr("Everything is saved in JSON files in")} <code className="sett-path">{localData?.datos || 'datos/'}</code>.
                        {tr('Backups go to')} <code className="sett-path">{localData?.carpeta || 'datos_copias/'}</code><b>&lt;{tr('date')}&gt;</b>.
                        <br />{tr("Last backup:")} <b>{localData ? fmtDateTime(localData.ultima) : '…'}</b>
                        {localData?.copias?.length ? ` · ${trf(localData.copias.length === 1 ? '{n} backup in total' : '{n} backups in total', { n: localData.copias.length })}` : ''}
                      </div>
                    </div>
                    <button className="sett-btn-secondary" onClick={makeBackup} disabled={backingUp}>
                      {backingUp ? tr('Copying…') : tr('Make a backup')}
                    </button>
                  </div>
                  {/* Exportar mis datos (PDF, Word, Excel, ZIP o .svn) */}
                  <div className="sett-action-card">
                    <div className="sett-action-info">
                      <div className="sett-action-label">{_('Export data')}</div>
                      <div className="sett-action-desc">{_('Your pages (all or some projects) as a printable notebook (PDF), Word, Excel, a full ZIP with attachments, or .svn.')}</div>
                    </div>
                    <button className="sett-btn-secondary" onClick={() => setExportOpen(true)}>{_('Export data')}</button>
                  </div>
                  {exportOpen && (
                    <Suspense fallback={null}><ExportDataDialog person={{ id: user.id, nombre: user.full_name || user.email }} onClose={() => setExportOpen(false)} /></Suspense>
                  )}
                  <div className="sett-action-card">
                    <div className="sett-action-info">
                      <div className="sett-action-label">{tr("Backup (.svn)")}</div>
                      <div className="sett-action-desc">{tr("Downloads a file with all your pages, structures and tabs. Last backup:")} {lastExportText}.</div>
                    </div>
                    <button className="sett-btn-secondary" onClick={() => window.dispatchEvent(new Event('export-svn'))}>{tr("Export")}</button>
                  </div>
                  <div className="sett-action-card sett-action-danger-card">
                    <div className="sett-action-info">
                      <div className="sett-action-label sett-danger-label">{tr("Delete all my data")}</div>
                      <div className="sett-action-desc">{tr('Deletes forever all your pages, data and inventory from the datos/ folder. It cannot be undone: make a backup first.')}</div>
                    </div>
                    <button className="sett-btn-danger" onClick={handleDeleteAll} disabled={deleting}>
                      {deleting ? 'Borrando…' : tr("Delete")}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {activeSection === 'openwith' && (
              <div className="sett-section">
                <div className="sett-section-title">{tr("Programs to open files")}</div>
                <OpenWithSettings />
              </div>
            )}

            {activeSection === 'shortcuts' && (
              <div className="sett-section">
                <div className="sett-section-title">{tr("Keyboard shortcuts")}</div>
                <table className="sett-shortcuts-table">
                  <tbody>
                    {SHORTCUTS.map(([keys, desc]) => (
                      <tr key={keys}>
                        <td><kbd className="sett-kbd">{keys}</kbd></td>
                        <td>{tr(desc)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {activeSection === 'account' && (
              <div className="sett-section">
                <div className="sett-section-title">{tr("Change password")}</div>
                <div className="sett-fields">
                  <SField label={tr("New password")} type="password" value={newPassword}
                    onChange={setNewPassword} placeholder={tr("Min. 6 characters")} />
                  <SField label={tr("Repeat the password")} type="password" value={confirmPassword}
                    onChange={setConfirmPassword} placeholder={tr("Repeat the password")} />
                </div>
                <button className="sett-btn-secondary" onClick={handleChangePassword} disabled={changingPwd}>
                  {changingPwd ? 'Cambiando…' : pwdSaved ? '✓ Cambiada' : tr("Change password")}
                </button>

                {isAdminUser && (
                  <div style={{ marginTop: 24, paddingTop: 16, borderTop: '1px solid var(--border)' }}>
                    <div className="sett-section-title">{tr("Administration")}</div>
                    <p className="sett-desc">{tr("Open the SVNote administration panel.")}</p>
                    <button className="sett-btn-secondary" onClick={() => window.open('/admin', '_blank')}>
                      {tr("Open administration panel ↗")}
                    </button>
                  </div>
                )}

                <div style={{ marginTop: 24, paddingTop: 16, borderTop: '1px solid var(--border)' }}>
                  <div className="sett-section-title">{tr("Session")}</div>
                  <p className="sett-desc">{user?.email}</p>
                  <button className="sett-btn-secondary" onClick={signOut}>{tr("Sign out")}</button>
                  <p className="sett-desc" style={{ marginTop: 16 }}>{tr("SVNote 0.1.0 (beta) · built with React, Vite and Node")}</p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

function SField({ label, value, onChange, placeholder, readOnly, type = 'text' }) {
  return (
    <div className="sett-field">
      <label>{label}</label>
      <input
        type={type}
        value={value || ''}
        placeholder={placeholder || ''}
        readOnly={readOnly}
        onChange={e => onChange && onChange(e.target.value)}
        className={readOnly ? 'sett-input-readonly' : ''}
      />
    </div>
  )
}
