import { useCallback, useEffect, useMemo, useState, lazy, Suspense } from 'react'
import Dialog from '../components/ui/Dialog.jsx'
import { db } from '../lib/storage'
import { notify, confirmDialog } from '../lib/ui'
import { useT } from '../store/useT'
import { fill } from '../i18n.js'
import InvitationsPanel from './InvitationsPanel.jsx'
const ExportDataDialog = lazy(() => import('../components/ExportDataDialog.jsx'))

/**
 * /admin → Usuarios en modo local: invitaciones, roles, bloquear,
 * «Dar de baja» (sin borrar) y reasignar las páginas de una persona.
 */
export default function AdminUsersLocal({ session }) {
  const _ = useT()
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [reassign, setReassign] = useState(null) // usuario cuyas páginas se reasignan
  const [exporting, setExporting] = useState(null) // usuario cuyos datos se exportan

  const reload = useCallback(async () => {
    const { data } = await db.rest.get('/usuarios')
    if (Array.isArray(data)) setUsers(data)
    setLoading(false)
  }, [])
  useEffect(() => { Promise.resolve().then(reload) }, [reload])

  const patch = async (id, body) => {
    const { error } = await db.rest.patch(`/usuarios/${id}`, body)
    if (error) { notify(error.message, { type: 'error' }); return }
    reload()
  }
  const block = async (u) => {
    const ok = await confirmDialog({ title: _('Block user'), message: fill(_('Block {name}? They will not be able to enter until you unblock them.'), { name: u.full_name || u.email }), confirmLabel: _('Block'), danger: true })
    if (ok) patch(u.id, { blocked: true })
  }
  const leave = async (u) => {
    const ok = await confirmDialog({
      title: _('Remove from the lab'),
      message: fill(_('{name} will lose access right now (their open sessions are closed). Nothing is deleted: their pages stay in the lab, visible to everyone, as «{name} (former member)». You can reassign them later.'), { name: u.full_name || u.email }),
      confirmLabel: _('Remove from the lab'), danger: true,
    })
    if (!ok) return
    const { error } = await db.rest.post(`/usuarios/${u.id}/baja`, {})
    if (error) { notify(error.message, { type: 'error' }); return }
    notify(fill(_('{name} is now a former member.'), { name: u.full_name || u.email }), { type: 'success' })
    reload()
  }

  if (loading) return <div className="adm-loading">{_('Loading…')}</div>
  const me = session?.user?.id
  const statusOf = (u) => (u.baja ? ['former', _('former member')] : u.blocked ? ['blocked', _('blocked')] : ['active', _('active')])

  return (
    <div>
      <InvitationsPanel session={session} />
      <div className="adm-section-title">{_('Users')} <span className="adm-count">{users.length}</span></div>
      <div className="adm-table-wrap">
        <table className="adm-table">
          <thead>
            <tr><th>{_('Name')}</th><th>{_('Email')}</th><th>{_('Role')}</th><th>{_('Status')}</th><th>{_('Pages')}</th><th /></tr>
          </thead>
          <tbody>
            {users.map(u => {
              const [cls, label] = statusOf(u)
              return (
                <tr key={u.id} className={u.blocked || u.baja ? 'adm-row-blocked' : ''}>
                  <td>{u.full_name || '—'}</td>
                  <td className="adm-td-mono">{u.email}</td>
                  <td>
                    <select className="adm-input adm-role-select" value={u.role || 'member'} disabled={!!u.baja || u.id === me}
                      onChange={e => patch(u.id, { role: e.target.value })} aria-label={_('Role')}>
                      <option value="admin">{_('Administrator')}</option>
                      <option value="member">{_('Member')}</option>
                      <option value="guest">{_('Guest')}</option>
                    </select>
                  </td>
                  <td><span className={`adm-status-badge ${cls}`}>{label}</span></td>
                  <td>{u.paginas}</td>
                  <td className="adm-td-actions">
                    <button className="adm-btn-sm" onClick={() => setExporting(u)}>{_('Export data')}</button>
                    {u.paginas > 0 && <button className="adm-btn-sm" onClick={() => setReassign(u)}>{_('Reassign…')}</button>}
                    {!u.baja && u.id !== me && (u.blocked
                      ? <button className="adm-btn-sm" onClick={() => patch(u.id, { blocked: false })}>{_('Unblock')}</button>
                      : <button className="adm-btn-sm" onClick={() => block(u)}>{_('Block')}</button>)}
                    {!u.baja && u.id !== me && <button className="adm-btn-danger-sm" onClick={() => leave(u)}>{_('Remove from the lab')}</button>}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {exporting && <Suspense fallback={null}><ExportDataDialog person={{ id: exporting.id, nombre: exporting.full_name || exporting.email }} onClose={() => setExporting(null)} /></Suspense>}
      {reassign && <ReassignDialog from={reassign} users={users} onClose={() => setReassign(null)} onDone={() => { setReassign(null); reload() }} />}
    </div>
  )
}

function ReassignDialog({ from, users, onClose, onDone }) {
  const _ = useT()
  const targets = users.filter(u => u.id !== from.id && !u.baja && u.role !== 'guest')
  const [to, setTo] = useState(targets[0]?.id || '')
  const [mode, setMode] = useState('all')
  const [pages, setPages] = useState(null)
  const [picked, setPicked] = useState(() => new Set())
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    db.rest.get('/paginas?alcance=lab').then(({ data }) => {
      if (alive && Array.isArray(data)) setPages(data.filter(p => p.autor === from.id))
    })
    return () => { alive = false }
  }, [from.id])

  // Ordenadas como el árbol: cada proyecto y debajo sus reacciones
  const ordered = useMemo(() => {
    if (!pages) return []
    const byParent = {}
    pages.forEach(p => { (byParent[p.parent_id || ''] ||= []).push(p) })
    const ids = new Set(pages.map(p => p.id))
    const out = []
    const walk = (p, depth) => { out.push({ p, depth }); (byParent[p.id] || []).forEach(c => walk(c, depth + 1)) }
    pages.filter(p => !p.parent_id || !ids.has(p.parent_id)).forEach(p => walk(p, 0))
    return out
  }, [pages])

  const toggle = (id) => setPicked(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const submit = async () => {
    setBusy(true)
    const body = { a: to, ...(mode === 'some' ? { paginas: [...picked] } : {}) }
    const { data, error } = await db.rest.post(`/usuarios/${from.id}/reasignar`, body)
    setBusy(false)
    if (error) { notify(error.message, { type: 'error' }); return }
    notify(fill(_('{n} page(s) reassigned.'), { n: data.reasignadas }), { type: 'success' })
    onDone()
  }

  return (
    <Dialog title={fill(_('Reassign the pages of {name}'), { name: from.full_name || from.email })} onClose={onClose} width={520} labelledBy="reassign-title"
      actions={<>
        <button className="ui-btn" onClick={onClose}>{_('Cancel')}</button>
        <button className="ui-btn ui-btn-primary" onClick={submit} disabled={busy || !to || (mode === 'some' && picked.size === 0)}>{_('Reassign')}</button>
      </>}
    >
      <label>
        <span className="ui-field-label">{_('To')}</span>
        <select className="ui-input" value={to} onChange={e => setTo(e.target.value)}>
          {targets.map(u => <option key={u.id} value={u.id}>{u.full_name || u.email}</option>)}
        </select>
      </label>
      <div className="adm-radio-row" role="radiogroup">
        <label><input type="radio" checked={mode === 'all'} onChange={() => setMode('all')} /> {fill(_('All ({n})'), { n: from.paginas })}</label>
        <label><input type="radio" checked={mode === 'some'} onChange={() => setMode('some')} /> {_('One by one')}</label>
      </div>
      {mode === 'some' && (
        <div className="adm-reassign-list">
          {!pages && <div className="adm-loading">{_('Loading…')}</div>}
          {ordered.map(({ p, depth }) => (
            <label key={p.id} style={{ paddingLeft: depth * 18 }}>
              <input type="checkbox" checked={picked.has(p.id)} onChange={() => toggle(p.id)} />
              {p.title || _('Untitled')}{p.batch_id ? <span className="adm-td-dim"> · {p.batch_id}</span> : null}
            </label>
          ))}
        </div>
      )}
    </Dialog>
  )
}
