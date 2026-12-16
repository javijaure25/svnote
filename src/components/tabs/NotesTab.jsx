import { useState, useRef } from 'react'
import { useApp } from '../../store/AppContext.jsx'
import SnippetMenu from '../SnippetMenu.jsx'
import { useSlashSnippets } from '../useSlashSnippets'
import { useAutoGrow } from '../useAutoGrow'
import '../../styles/snippets.css'
import { promptDialog } from '../../lib/ui'
import { tr } from '../../i18n.js'

export default function NotesTab({ tab, onChange }) {
  const { userSnippets, addUserSnippet } = useApp()
  const text = tab.data?.text || ''
  const [hasSelection, setHasSelection] = useState(false)
  const textareaRef = useRef(null)

  const menu = useSlashSnippets({
    text,
    onTextChange: (val) => onChange({ ...tab.data, text: val }),
    textareaRef,
    userSnippets,
  })

  useAutoGrow(textareaRef, text)

  const handleSelect = (e) => {
    const ta = e.target
    setHasSelection(ta.selectionStart !== ta.selectionEnd)
  }

  const saveSelection = async () => {
    const ta = textareaRef.current
    if (!ta) return
    const selected = text.slice(ta.selectionStart, ta.selectionEnd).trim()
    if (!selected) return
    const name = await promptDialog({ title: tr("Save as snippet"), label: tr("Snippet name"), defaultValue: selected.slice(0, 40), confirmLabel: tr("Save") })
    if (name?.trim()) addUserSnippet(name.trim(), selected)
  }

  return (
    <div className="notes-wrapper">
      <div className="doc-hint">{tr("Write")} <kbd>/</kbd> {tr("at the start of a line to insert a snippet")}</div>
      <div className="notes-toolbar">
        {hasSelection && (
          <button className="notes-save-snippet" onMouseDown={(e) => e.preventDefault()} onClick={saveSelection} title={tr("Save the selection as a snippet")}>
            {tr("Save as snippet")}
          </button>
        )}
      </div>

      <div style={{ position: 'relative' }}>
        <textarea
          ref={textareaRef}
          className="notes-textarea doc-textarea"
          placeholder={tr("Write your notes…")}
          value={text}
          onChange={menu.handleChange}
          onKeyDown={menu.handleKeyDown}
          onBlur={menu.handleBlur}
          onSelect={handleSelect}
        />
        {menu.open && <SnippetMenu menu={menu} />}
      </div>
    </div>
  )
}
