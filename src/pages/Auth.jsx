import { useState, useEffect } from 'react'
import { db } from '../lib/storage'
import '../styles/auth.css'
import { useT } from '../store/useT'
import { tr } from '../i18n.js'

export default function Auth({ notice = '' }) {
  const _ = useT()
  const [mode, setMode] = useState('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [labName, setLabName] = useState('')
  const [password2, setPassword2] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(notice)
  const [message, setMessage] = useState('')
  // Primer arranque: todavía no hay usuarios → crear el administrador
  const [setup, setSetup] = useState(false)
  // …que solo se crea desde el ordenador donde está SVNote (el servidor lo comprueba también)
  const [desdeEstePC, setDesdeEstePC] = useState(true)

  useEffect(() => {
    let alive = true
    const info = db.auth.setupInfo ? db.auth.setupInfo() : db.auth.needsSetup().then(v => ({ needsSetup: v, desdeEstePC: true }))
    info.then(v => {
      if (!alive || !v.needsSetup) return
      setSetup(true)
      setDesdeEstePC(v.desdeEstePC)
    })
    return () => { alive = false }
  }, [])

  const handleSubmit = async (e) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    setMessage('')

    if (setup) {
      if (!labName.trim()) setError(tr('Enter the lab name.'))
      else if (!name.trim()) setError(tr('Enter your name.'))
      else if (password !== password2) setError(tr('The two passwords do not match.'))
      else {
        const { error } = await db.auth.setupAdmin({ email, password, full_name: name.trim(), laboratorio: labName.trim() })
        if (error) setError(error.message)
      }
    } else if (mode === 'login') {
      const { error } = await db.auth.signInWithPassword({ email, password })
      if (error) setError(error.message)
    } else {
      const { error } = await db.auth.resetPasswordForEmail(email)
      if (error) setError(error.message)
      else setMessage(tr("Recovery email sent."))
    }

    setLoading(false)
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-brand" translate="no">
          <span className="auth-brand-sv">SV</span>
          <span className="auth-brand-note">Note</span>
        </div>
        <div className="auth-subtitle">{_('Electronic Lab Notebook')}</div>

        {setup && (
          <div className="auth-message" style={{ marginBottom: 12 }}>
            <b>{tr("First start.")}</b> {tr("There are no users on this server yet: create the")} <b>{tr("administrator")}</b> {tr("account of the lab.")}
            {desdeEstePC && <> {tr('You choose the email and password now: SVNote has no default account.')}</>}
          </div>
        )}
        {setup && !desdeEstePC && (
          <div className="auth-error auth-setup-remoto">
            <b>{tr('The administrator can only be created on the computer where SVNote runs.')}</b>{' '}
            {tr('Open SVNote on that computer to finish the first start. Then you can invite the rest of the lab from there.')}
          </div>
        )}
        {!setup && mode === 'login' && (
          <div className="auth-local-note">{tr("Local server · data is saved in the folder")} <code>datos/</code></div>
        )}
        {/* No hay registro libre (solo por invitación) */}
        {!setup && (
          <div className="auth-local-note">{_('No account? Ask the lab administrator for an invitation.')}</div>
        )}

        {!(setup && !desdeEstePC) && <form onSubmit={handleSubmit} className="auth-form">
          {setup && (
            <div className="auth-field">
              <label>{tr('Lab name')}</label>
              <input
                type="text"
                name="laboratorio"
                value={labName}
                onChange={e => setLabName(e.target.value)}
                placeholder={tr('Organic Synthesis Lab')}
                maxLength={80}
                required
              />
            </div>
          )}
          {setup && (
            <div className="auth-field">
              <label>{tr("Full name")}</label>
              <input
                type="text"
                name="nombre"
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder={tr('Ada Lovelace')}
                required
              />
            </div>
          )}
          <div className="auth-field">
            <label>{_('Email')}</label>
            <input
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder={tr('ada.lovelace@example.org')}
              required
            />
          </div>
          {mode !== 'reset' && (
            <div className="auth-field">
              <label>{tr("Password")}</label>
              <input
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="••••••••"
                minLength={6}
                required
              />
            </div>
          )}
          {setup && (
            <div className="auth-field">
              <label>{tr('Repeat the password')}</label>
              <input
                type="password"
                name="password2"
                value={password2}
                onChange={e => setPassword2(e.target.value)}
                placeholder="••••••••"
                minLength={6}
                required
              />
            </div>
          )}

          {error && <div className="auth-error">{error}</div>}
          {message && <div className="auth-message">{message}</div>}

          <button type="submit" className="auth-submit" disabled={loading}>
            {loading ? tr("Loading...") : setup ? tr('Create administrator') : mode === 'login' ? tr("Sign in") : tr('Send email')}
          </button>

          {mode === 'login' && !setup && (
            <button type="button" className="auth-link"
              onClick={() => { setMode('reset'); setError(''); setMessage('') }}>
              {tr("Forgot your password?")}
            </button>
          )}
          {mode === 'reset' && (
            <button type="button" className="auth-link"
              onClick={() => { setMode('login'); setError(''); setMessage('') }}>
              {tr("Back to sign in")}
            </button>
          )}
        </form>}
      </div>
    </div>
  )
}