import { useRef, useState } from 'react'
import { useApp } from '../../store/AppContext.jsx'
import SnippetMenu from '../SnippetMenu.jsx'
import { useSlashSnippets } from '../useSlashSnippets'
import { useAutoGrow } from '../useAutoGrow'
import { getRuns, runLabel } from '../../lib/runs.js'
import '../../styles/procedure.css'
import { tr } from '../../i18n.js'

const RXN_TYPES = ['reaction-data', 'table']

/**
 * Procedimiento: uno general y uno por ejecución
 * (`data.porEjecucion[runId]`), para que cada ejecución tenga SU procedimiento.
 */
export default function ProcedureTab({ tab, onChange, fragIdx = -1 }) {
  const { userSnippets, activeId, getTabs } = useApp()
  const data = tab.data || {}
  const porEjecucion = data.porEjecucion || {}

  // Ejecuciones de la reacción (solo en la pestaña de la reacción)
  const rxTab = fragIdx === -1
    ? (getTabs?.(activeId, -1) || []).find(t => RXN_TYPES.includes(t.type) && (t.data?.runs || t.data?.entries))
    : null
  const runs = rxTab ? getRuns(rxTab.data) : []

  // Qué se edita: el general o el de una ejecución (por defecto, la activa si no hay texto general)
  const [sel, setSel] = useState(() => {
    const act = rxTab?.data?.activeRunId
    if (porEjecucion[act]) return act
    return data.text || !act || !runs.some(r => r.id === act) ? 'general' : act
  })
  const selRun = sel !== 'general' ? runs.find(r => r.id === sel) : null
  const target = selRun ? selRun.id : 'general'

  const text = target === 'general' ? (data.text || '') : (porEjecucion[target] || '')
  const setText = (val) => {
    if (target === 'general') onChange({ ...data, text: val })
    else onChange({ ...data, porEjecucion: { ...porEjecucion, [target]: val } })
  }
  const textareaRef = useRef(null)

  // Mismo menú «/» que Notas: snippets del usuario + los de serie
  const menu = useSlashSnippets({ text, onTextChange: setText, textareaRef, userSnippets })

  useAutoGrow(textareaRef, text)

  return (
    <div className="proc-root">
      {runs.length > 0 && (
        <div className="proc-runs" role="tablist">
          <span className="proc-runs-label">{tr("Procedure of")}</span>
          <button type="button" role="tab" aria-selected={target === 'general'}
            className={`proc-run-chip${target === 'general' ? ' active' : ''}`} onClick={() => setSel('general')}>
            {tr("General")}
          </button>
          {runs.map((r, i) => (
            <button key={r.id} type="button" role="tab" aria-selected={target === r.id}
              className={`proc-run-chip${target === r.id ? ' active' : ''}${porEjecucion[r.id] ? ' has-text' : ''}`}
              onClick={() => setSel(r.id)}>
              {runLabel(r, i)}
            </button>
          ))}
        </div>
      )}
      <div className="proc-hint doc-hint">{tr("Write")} <kbd>/</kbd> {tr("at the start of a line to insert a snippet")}</div>
      <div className="proc-editor">
        <textarea
          ref={textareaRef}
          className="proc-textarea doc-textarea"
          value={text}
          onChange={menu.handleChange}
          onKeyDown={menu.handleKeyDown}
          onBlur={menu.handleBlur}
          placeholder={tr("Write the experimental procedure here…")}
          spellCheck
        />
        {menu.open && <SnippetMenu menu={menu} />}
      </div>
    </div>
  )
}
