import { useEffect, useRef, useState } from 'react'
import { db } from '../lib/storage'
import { useT, useLang } from '../store/useT'
import { fill, setCurrentLang } from '../i18n.js'
import '../styles/auth.css'

const MIN = 10

/**
 * /invitacion/<token>: el invitado pone su nombre y su contraseña
 * (mínimo 10 caracteres, repetida) y entra directamente.
 */
export default function InvitationPage({ token, onDone }) {
  const _ = useT()
  const lang = useLang()
  const [info, setInfo] = useState(null)
  const idiomaPuesto = useRef(false)
  const [error, setError] = useState('')
  const [name, setName] = useState('')
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [busy, setBusy] = useState(false)

  // Se vuelve a pedir al cambiar de idioma: así el error (si lo hay) llega en ese idioma
  useEffect(() => {
    let alive = true
    db.auth.invitationInfo(token).then(({ data, error: err }) => {
      if (!alive) return
      if (err) { setError(err.message); return }
      setError('')
      // La página sale en el idioma de la invitación (solo la primera vez: luego manda el botón)
      if (data?.idioma && !idiomaPuesto.current) { idiomaPuesto.current = true; setCurrentLang(data.idioma) }
      setInfo(data)
    })
    return () => { alive = false }
  }, [token, lang])

  const submit = async (e) => {
    e.preventDefault()
    setError('')
    if (!name.trim()) { setError(_('Write your name.')); return }
    if (pw.length < MIN) { setError(fill(_('The password must have at least {n} characters.'), { n: MIN })); return }
    if (pw !== pw2) { setError(_('The two passwords do not match.')); return }
    setBusy(true)
    const { error: err } = await db.auth.acceptInvitation(token, { nombre: name.trim(), password: pw, password2: pw2, idioma: lang })
    setBusy(false)
    if (err) { setError(err.message); return }
    onDone?.()
  }

  const roleLabel = { admin: _('Administrator'), member: _('Member'), guest: _('Guest') }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-brand" translate="no">
          <span className="auth-brand-sv">SV</span>
          <span className="auth-brand-note">Note</span>
        </div>
        <div className="auth-subtitle">{_('Invitation')}</div>

        {!info && !error && <div className="auth-local-note">{_('Loading…')}</div>}
        {!info && error && <div className="auth-error" role="alert">{error}</div>}

        {info && (
          <form onSubmit={submit} className="auth-form">
            <div className="auth-message">
              {fill(_('You are invited to the lab «{lab}» as {role}.'), { lab: info.laboratorio, role: roleLabel[info.role] || info.role })}
            </div>
            <div className="auth-field">
              <label htmlFor="inv-email">{_('Email')}</label>
              <input id="inv-email" type="email" value={info.email} readOnly />
            </div>
            <div className="auth-field">
              <label htmlFor="inv-name">{_('Full name')}</label>
              <input id="inv-name" type="text" value={name} onChange={e => setName(e.target.value)} autoComplete="name" required autoFocus />
            </div>
            <div className="auth-field">
              <label htmlFor="inv-pw">{fill(_('Password (at least {n} characters)'), { n: MIN })}</label>
              <input id="inv-pw" type="password" value={pw} onChange={e => setPw(e.target.value)} minLength={MIN} autoComplete="new-password" required />
            </div>
            <div className="auth-field">
              <label htmlFor="inv-pw2">{_('Repeat the password')}</label>
              <input id="inv-pw2" type="password" value={pw2} onChange={e => setPw2(e.target.value)} minLength={MIN} autoComplete="new-password" required />
            </div>
            {error && <div className="auth-error" role="alert">{error}</div>}
            <button type="submit" className="auth-submit" disabled={busy}>{busy ? _('Creating…') : _('Create my account and enter')}</button>
          </form>
        )}

        <div className="auth-lang" role="group" aria-label={_('Language')}>
          {[['es', 'Español'], ['en', 'English']].map(([code, label]) => (
            <button key={code} type="button" className={`auth-lang-btn${lang === code ? ' active' : ''}`} aria-pressed={lang === code} onClick={() => setCurrentLang(code)}>{label}</button>
          ))}
        </div>
      </div>
    </div>
  )
}
