import { useCallback, useEffect, useState } from 'react'
import Dialog from '../components/ui/Dialog.jsx'
import { db } from '../lib/storage'
import { notify, confirmDialog } from '../lib/ui'
import { useT, useLang } from '../store/useT'
import { fill, localeOf } from '../i18n.js'
import { invitationLink, invitationMailto } from '../lib/invitations'

export default function InvitationsPanel({ session }) {
  const _ = useT()
  const [list, setList] = useState([])
  const [red, setRed] = useState(null)
  const [lab, setLab] = useState('')
  const [asking, setAsking] = useState(false)
  const [result, setResult] = useState(null) // invitación recién creada o reenviada (con token)

  const reload = useCallback(async () => {
    const [{ data: inv }, { data: r }, { data: l }] = await Promise.all([
      db.rest.get('/invitaciones'), db.rest.get('/red'), db.rest.get('/laboratorio'),
    ])
    if (Array.isArray(inv)) setList(inv)
    if (r) setRed(r)
    if (l) setLab(l.nombre || '')
  }, [])
  useEffect(() => { Promise.resolve().then(reload) }, [reload])

  const resend = async (inv) => {
    const { data, error } = await db.rest.post(`/invitaciones/${inv.id}/reenviar`, { idioma: inv.idioma })
    if (error) { notify(error.message, { type: 'error' }); return }
    setResult(data)
    reload()
  }
  const cancel = async (inv) => {
    const ok = await confirmDialog({ title: _('Cancel invitation'), message: fill(_('The link sent to {email} will stop working.'), { email: inv.email }), confirmLabel: _('Cancel invitation'), danger: true })
    if (!ok) return
    const { error } = await db.rest.del(`/invitaciones/${inv.id}`)
    if (error) { notify(error.message, { type: 'error' }); return }
    reload()
  }

  const roleLabel = { admin: _('Administrator'), member: _('Member'), guest: _('Guest') }
  const stateLabel = { pendiente: _('pending'), caducada: _('expired') }
  const langLabel = { es: 'Español', en: 'English' }

  return (
    <div className="adm-invitations">
      <div className="adm-inv-head">
        <div className="adm-section-subtitle">{_('Pending invitations')} <span className="adm-count">{list.length}</span></div>
        <button className="adm-btn-primary" onClick={() => setAsking(true)}>{_('Invite')}</button>
      </div>
      {red && !red.modoRed && <NetworkWarning />}
      {list.length > 0 && (
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead><tr><th>{_('Email')}</th><th>{_('Role')}</th><th>{_('Language')}</th><th>{_('Status')}</th><th>{_('Expires')}</th><th /></tr></thead>
            <tbody>
              {list.map(inv => (
                <tr key={inv.id}>
                  <td className="adm-td-mono">{inv.email}</td>
                  <td>{roleLabel[inv.role] || inv.role}</td>
                  <td>{langLabel[inv.idioma] || '—'}</td>
                  <td><span className={`adm-status-badge ${inv.estado === 'caducada' ? 'blocked' : 'active'}`}>{stateLabel[inv.estado] || inv.estado}</span></td>
                  <td className="adm-td-dim">{new Date(inv.caduca).toLocaleDateString(localeOf())}</td>
                  <td className="adm-td-actions">
                    <button className="adm-btn-sm" onClick={() => resend(inv)}>{_('Resend')}</button>
                    <button className="adm-btn-danger-sm" onClick={() => cancel(inv)}>{_('Cancel')}</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {asking && <InviteDialog onClose={() => setAsking(false)} onCreated={(inv) => { setAsking(false); setResult(inv); reload() }} />}
      {result && <InviteResult inv={result} red={red} lab={lab} adminName={session?.user?.full_name || session?.user?.email} onClose={() => setResult(null)} />}
    </div>
  )
}

function NetworkWarning() {
  const _ = useT()
  return (
    <div className="adm-warning" role="alert">
      {_('Network mode is off: SVNote only works on this PC, so the others will not be able to open the invitation link. Start it with «npm start -- --host 0.0.0.0» (or enable network mode) before sending it.')}
    </div>
  )
}

function InviteDialog({ onClose, onCreated }) {
  const _ = useT()
  const lang = useLang()
  const [email, setEmail] = useState('')
  const [role, setRole] = useState('member')
  const [idioma, setIdioma] = useState(lang)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const submit = async (e) => {
    e?.preventDefault()
    setBusy(true); setError('')
    const { data, error: err } = await db.rest.post('/invitaciones', { email, role, idioma })
    setBusy(false)
    if (err) { setError(err.message); return }
    onCreated(data)
  }
  return (
    <Dialog
      title={_('Invite')}
      onClose={onClose}
      labelledBy="invite-title"
      actions={<>
        <button className="ui-btn" onClick={onClose}>{_('Cancel')}</button>
        <button className="ui-btn ui-btn-primary" onClick={submit} disabled={busy || !email.trim()}>{busy ? _('Creating…') : _('Create invitation')}</button>
      </>}
    >
      <form onSubmit={submit} className="adm-inv-form">
        <label>
          <span className="ui-field-label">{_('Email')}</span>
          <input className="ui-input" type="email" value={email} onChange={e => setEmail(e.target.value)} required autoFocus />
        </label>
        <label>
          <span className="ui-field-label">{_('Role')}</span>
          <select className="ui-input" value={role} onChange={e => setRole(e.target.value)}>
            <option value="member">{_('Member')} — {_('creates and edits only their own pages')}</option>
            <option value="guest">{_('Guest')} — {_('only views')}</option>
            <option value="admin">{_('Administrator')} — {_('manages users')}</option>
          </select>
        </label>
        <label>
          <span className="ui-field-label">{_('Language of the invitation')}</span>
          <select className="ui-input" value={idioma} onChange={e => setIdioma(e.target.value)}>
            <option value="es">Español</option>
            <option value="en">English</option>
          </select>
          <span className="adm-field-hint">{_('The email, the invitation page and the new account will be in this language.')}</span>
        </label>
        {error && <div className="auth-error" role="alert">{error}</div>}
      </form>
    </Dialog>
  )
}

function InviteResult({ inv, red, lab, adminName, onClose }) {
  const _ = useT()
  const link = invitationLink(inv.token, red)
  const mailto = invitationMailto({ email: inv.email, link, role: inv.role, lab, adminName, caduca: inv.caduca, idioma: inv.idioma })
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); notify(_('Link copied.'), { type: 'success' }) } catch { notify(_('Could not copy: select the link and copy it by hand.'), { type: 'error' }) }
  }
  return (
    <Dialog title={fill(_('Invitation for {email}'), { email: inv.email })} onClose={onClose} width={520} labelledBy="invite-result-title"
      actions={<>
        <button className="ui-btn" onClick={copy}>{_('Copy link')}</button>
        <a className="ui-btn ui-btn-primary" href={mailto} onClick={() => setTimeout(onClose, 300)}>{_('Open my email program')}</a>
      </>}
    >
      <p className="ui-dialog-msg">{_('Send this link to the new person. It works only once and expires in 7 days.')}</p>
      <input className="ui-input adm-inv-link" value={link} readOnly onFocus={e => e.target.select()} aria-label={_('Invitation link')} />
      {red && !red.modoRed && <NetworkWarning />}
    </Dialog>
  )
}
