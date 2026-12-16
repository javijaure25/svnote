import SnippetEditorList from './SnippetEditorList.jsx'
import '../styles/snippets.css'
import { tr } from '../i18n.js'

export default function SnippetManagerModal({ onClose }) {
  return (
    <div className="snmgr-modal">
      <div className="snmgr-overlay" onClick={onClose} />
      <div className="snmgr-box">
        <div className="snmgr-header">
          <span className="snmgr-title">{tr("My snippets")}</span>
          <button className="snmgr-close" onClick={onClose} aria-label={tr("Close")}>×</button>
        </div>
        <SnippetEditorList />
      </div>
    </div>
  )
}
