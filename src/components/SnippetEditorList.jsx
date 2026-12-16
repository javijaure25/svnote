import { Plus, Trash2 } from 'lucide-react'
import { useApp } from '../store/AppContext.jsx'
import '../styles/snippets.css'
import { tr } from '../i18n.js'

/** Lista editable de snippets del usuario (la usan «Mis snippets» y Ajustes). */
export default function SnippetEditorList() {
  const { userSnippets, addUserSnippet, updateUserSnippet, removeUserSnippet, snippetsSync } = useApp()
  return (
    <>
      {snippetsSync?.status === 'error' && (
        <div className="snmgr-status snmgr-status-error" role="alert">{snippetsSync.message}</div>
      )}
      {snippetsSync?.status === 'local' && (
        <div className="snmgr-status snmgr-status-local" role="status">{snippetsSync.message}</div>
      )}
      <div className="snmgr-body">
        {userSnippets.length === 0 && (
          <div className="snmgr-empty">
            {tr("You have no personal snippets. Click «Add snippet» or save selected text from the notes.")}
          </div>
        )}
        {userSnippets.map(sn => (
          <div key={sn.id} className="snmgr-item">
            <div className="snmgr-item-header">
              <input
                className="snmgr-name"
                value={sn.name}
                onChange={e => updateUserSnippet(sn.id, { name: e.target.value })}
                placeholder={tr("Snippet name")}
                aria-label={tr("Snippet name")}
              />
              <button className="snmgr-del" onClick={() => removeUserSnippet(sn.id)} title={tr("Delete snippet")} aria-label={`Eliminar ${sn.name}`}>
                <Trash2 size={13} />
              </button>
            </div>
            <textarea
              className="snmgr-text"
              value={sn.text}
              onChange={e => updateUserSnippet(sn.id, { text: e.target.value })}
              rows={3}
              aria-label={tr("Snippet text")}
            />
          </div>
        ))}
      </div>
      <div className="snmgr-footer">
        <button className="snmgr-add-btn" onClick={() => addUserSnippet(tr("New snippet"), '')}>
          <Plus size={13} /> {tr("Add snippet")}
        </button>
      </div>
    </>
  )
}
