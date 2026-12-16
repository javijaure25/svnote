import { useState } from 'react'
import { MessageSquare, Pencil, Trash2 } from 'lucide-react'
import { useApp } from '../store/AppContext.jsx'
import { useT } from '../store/useT'
import { fill } from '../i18n.js'
import { notify, confirmDialog } from '../lib/ui'
import { timeAgo } from '../lib/history'
import { useComments, addComment, editComment, deleteComment, commentsEnabled, commentsAnchor } from '../lib/comments'
import '../styles/comments.css'

/** «💬 3» junto al título: lleva a la sección de comentarios */
export function CommentCount({ pageId }) {
  const _ = useT()
  const { list } = useComments(pageId)
  if (!commentsEnabled(pageId)) return null
  const n = list.length
  return (
    <button
      className="cmt-count"
      onClick={() => document.getElementById(commentsAnchor(pageId))?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
      title={_('Go to the comments')}
      aria-label={fill(_(n === 1 ? '{n} comment' : '{n} comments'), { n })}
    >
      <MessageSquare size={14} aria-hidden="true" /> {n}
    </button>
  )
}

/**
 * Comentarios al final de la página. Cualquiera que vea la página puede
 * comentar (también un invitado). Cada uno edita o borra los suyos; el admin borra cualquiera.
 */
export default function CommentsSection({ pageId }) {
  const _ = useT()
  const { user, personName, lang } = useApp()
  const { list, loading, error } = useComments(pageId)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(null) // { id, text }
  if (!commentsEnabled(pageId)) return null
  const isAdmin = user?.role === 'admin'

  const send = async () => {
    const t = text.trim()
    if (!t || busy) return
    setBusy(true)
    const { error: err } = await addComment(pageId, t)
    setBusy(false)
    if (err) { notify(err.message, { type: 'error' }); return }
    setText('')
  }
  const saveEdit = async () => {
    const t = editing.text.trim()
    if (!t) return
    const { error: err } = await editComment(pageId, editing.id, t)
    if (err) { notify(err.message, { type: 'error' }); return }
    setEditing(null)
  }
  const remove = async (c) => {
    const ok = await confirmDialog({
      title: _('Delete this comment?'),
      message: c.autor === user?.id ? _('It will no longer be shown on the page.') : fill(_('It is a comment by {name}. It will no longer be shown on the page.'), { name: c.nombre }),
      confirmLabel: _('Delete'), cancelLabel: _('Cancel'), danger: true,
    })
    if (!ok) return
    const { error: err } = await deleteComment(pageId, c.id)
    if (err) notify(err.message, { type: 'error' })
  }
  const onKey = (e, fn) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); fn() } }

  return (
    <section className="cmt" id={commentsAnchor(pageId)} aria-label={_('Comments')}>
      <h2 className="cmt-title"><MessageSquare size={15} aria-hidden="true" /> {_('Comments')} {list.length > 0 && <span className="cmt-n">{list.length}</span>}</h2>
      {error && <p className="cmt-dim">{error}</p>}
      {!error && loading && list.length === 0 && <p className="cmt-dim">{_('Loading…')}</p>}
      {!loading && !error && list.length === 0 && <p className="cmt-dim">{_('No comments yet.')}</p>}
      <ol className="cmt-list">
        {list.map(c => {
          const mine = c.autor === user?.id
          const isEditing = editing?.id === c.id
          return (
            <li key={c.id} className="cmt-item">
              <div className="cmt-head">
                <b>{personName(c.autor) || c.nombre || _('Someone')}</b>
                <span className="cmt-dim" title={new Date(c.fecha).toLocaleString(lang === 'en' ? 'en-GB' : 'es-ES')}>{timeAgo(c.fecha, lang)}</span>
                {c.editado && <span className="cmt-dim">· {_('edited')}</span>}
                <span className="cmt-actions">
                  {mine && !isEditing && <button className="cmt-icon" onClick={() => setEditing({ id: c.id, text: c.texto })} aria-label={_('Edit comment')} title={_('Edit')}><Pencil size={13} /></button>}
                  {(mine || isAdmin) && !isEditing && <button className="cmt-icon" onClick={() => remove(c)} aria-label={_('Delete comment')} title={_('Delete')}><Trash2 size={13} /></button>}
                </span>
              </div>
              {isEditing ? (
                <div className="cmt-edit">
                  <textarea className="ui-input cmt-input" value={editing.text} autoFocus
                    onChange={e => setEditing({ ...editing, text: e.target.value })}
                    onKeyDown={e => { onKey(e, saveEdit); if (e.key === 'Escape') setEditing(null) }} aria-label={_('Edit comment')} />
                  <div className="cmt-buttons">
                    <button className="ui-btn" onClick={() => setEditing(null)}>{_('Cancel')}</button>
                    <button className="ui-btn ui-btn-primary" onClick={saveEdit} disabled={!editing.text.trim()}>{_('Save')}</button>
                  </div>
                </div>
              ) : <p className="cmt-text">{c.texto}</p>}
            </li>
          )
        })}
      </ol>
      <div className="cmt-new">
        <textarea className="ui-input cmt-input" value={text} placeholder={_('Write a comment…')} aria-label={_('Write a comment…')}
          onChange={e => setText(e.target.value)} onKeyDown={e => onKey(e, send)} maxLength={5000} />
        <div className="cmt-buttons">
          <span className="cmt-dim">Ctrl+Enter</span>
          <button className="ui-btn ui-btn-primary" onClick={send} disabled={!text.trim() || busy}>{_('Comment')}</button>
        </div>
      </div>
    </section>
  )
}
