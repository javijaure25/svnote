import { useState } from 'react'
import Dialog from './ui/Dialog.jsx'
import { useApp } from '../store/AppContext.jsx'
import { useT } from '../store/useT'
import { fill } from '../i18n.js'
import { db } from '../lib/storage'
import { notify } from '../lib/ui'

const contains = (node, id) => node.id === id || (node.children || []).some(c => contains(c, id))

/** Qué se puede copiar (claves que entiende el servidor). Las dos últimas, desmarcadas. */
const PARTS = [
  { key: 'esquema', label: 'Scheme and stoichiometry table', def: true },
  { key: 'condiciones', label: 'Conditions', def: true },
  { key: 'procedimiento', label: 'Procedure', def: true },
  { key: 'notas', label: 'Notes', def: true },
  { key: 'caracterizacion', label: 'Characterization', def: false },
  { key: 'adjuntos', label: 'Attachments and spectra (files)', def: false },
]

/**
 * «Usar como base»: página NUEVA del usuario a partir de otra
 * (suya o de otra persona del lab). Lo hace el servidor: batch nuevo, nota «Basada en…».
 * source: { id, title, batch, authorName }
 */
export default function UseAsBaseDialog({ source, onClose }) {
  const _ = useT()
  const { pages, adoptCreatedPage, activeId } = useApp()
  const [parts, setParts] = useState(() => Object.fromEntries(PARTS.map(p => [p.key, p.def])))
  // Proyectos propios: las páginas raíz del árbol
  const projects = pages.filter(p => /^[0-9a-f-]{36}$/i.test(p.id))
  const current = projects.find(p => contains(p, activeId))
  const [project, setProject] = useState(current?.id || projects[0]?.id || '')
  const [busy, setBusy] = useState(false)

  const create = async () => {
    setBusy(true)
    const { data, error } = await db.rest.post(`/paginas/${encodeURIComponent(source.id)}/base`, { ...parts, proyecto: project || null })
    setBusy(false)
    if (error) { notify(error.message, { type: 'error' }); return }
    adoptCreatedPage(data)
    notify(fill(_('Created {batch}, based on {source}.'), { batch: data.batch_id, source: source.batch || source.title }), { type: 'success' })
    onClose()
  }

  return (
    <Dialog
      title={_('Use as base')}
      onClose={onClose}
      width={480}
      labelledBy="use-as-base-title"
      actions={<>
        <button className="ui-btn" onClick={onClose}>{_('Cancel')}</button>
        <button className="ui-btn ui-btn-primary" onClick={create} disabled={busy}>{busy ? _('Creating…') : _('Create my page')}</button>
      </>}
    >
      <p className="ui-dialog-msg">
        {fill(_('A new page of yours will be created with a new batch and the note «{note}».'), {
          note: fill(_('Based on {batch} by {name}'), { batch: source.batch || source.title || '', name: source.authorName || '' }),
        })}
      </p>
      <fieldset className="uab-parts">
        <legend className="ui-field-label">{_('What to copy')}</legend>
        {PARTS.map(p => (
          <label key={p.key} className="uab-check">
            <input type="checkbox" checked={!!parts[p.key]} onChange={e => setParts(s => ({ ...s, [p.key]: e.target.checked }))} />
            {_(p.label)}{!p.def && <span className="uab-optional"> · {_('optional')}</span>}
          </label>
        ))}
      </fieldset>
      <label>
        <span className="ui-field-label">{_('In which of your projects')}</span>
        <select className="ui-input" value={project} onChange={e => setProject(e.target.value)}>
          {projects.map(p => <option key={p.id} value={p.id}>{p.title || _('Untitled')}</option>)}
          <option value="">{_('No project (top level)')}</option>
        </select>
      </label>
    </Dialog>
  )
}
