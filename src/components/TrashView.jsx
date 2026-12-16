import { Trash2, RotateCcw, Folder, FileText } from 'lucide-react'
import { useApp } from '../store/AppContext.jsx'
import '../styles/trash.css'
import { isFolderNode } from '../lib/tree.js'
import { tr, trf, localeOf } from '../i18n.js'

function countDescendants(node) {
  return (node.children || []).reduce((n, c) => n + 1 + countDescendants(c), 0)
}

function formatDate(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleString(localeOf(), { dateStyle: 'medium', timeStyle: 'short' })
}

export default function TrashView() {
  const { trash, restorePage, purgePage } = useApp()

  return (
    <div className="trash-view">
      <header className="trash-header">
        <h1 className="trash-title"><Trash2 size={20} /> {tr("Trash")}</h1>
        <p className="trash-sub">
          {tr("Deleted pages stay here with all their content until you delete them forever.")}
        </p>
      </header>

      {trash.length === 0 ? (
        <div className="trash-empty">{tr("The Trash is empty.")}</div>
      ) : (
        <ul className="trash-list">
          {trash.map(entry => {
            const sub = countDescendants(entry.node)
            const Icon = isFolderNode(entry.node) ? Folder : FileText
            return (
              <li key={entry.id} className="trash-item">
                <Icon size={16} className="trash-item-icon" />
                <div className="trash-item-main">
                  <div className="trash-item-title">{entry.title || tr("Untitled")}</div>
                  <div className="trash-item-meta">
                    {tr("Deleted")} {formatDate(entry.deletedAt)}
                    {sub > 0 && ` · ${trf(sub === 1 ? '{n} subpage' : '{n} subpages', { n: sub })}`}
                  </div>
                </div>
                <button className="ui-btn" onClick={() => restorePage(entry.id)}>
                  <RotateCcw size={14} /> {tr("Restore")}
                </button>
                <button className="ui-btn ui-btn-ghost trash-purge" onClick={() => purgePage(entry.id)}>
                  {tr("Delete forever")}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
