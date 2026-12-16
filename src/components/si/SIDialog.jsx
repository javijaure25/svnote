import { useState } from 'react'
import { DndContext, closestCenter, PointerSensor, KeyboardSensor, useSensor, useSensors } from '@dnd-kit/core'
import { dndAccessibility, dndItemAttributes } from '../../lib/dndA11y.js'
import { SortableContext, verticalListSortingStrategy, useSortable, arrayMove, sortableKeyboardCoordinates } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical } from 'lucide-react'
import Dialog from '../ui/Dialog.jsx'
import '../../styles/si.css'
import { tr, trf } from '../../i18n.js'

function SortableRow({ entry, checked, onToggle }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: entry.id, attributes: dndItemAttributes() })
  return (
    <li
      ref={setNodeRef}
      className={`si-row${isDragging ? ' dragging' : ''}`}
      style={{ transform: CSS.Transform.toString(transform), transition }}
    >
      <button className="si-grip" {...attributes} {...listeners} aria-label={trf("Move {name}", { name: entry.label || 'producto' })} title={tr("Drag to change the order")}>
        <GripVertical size={14} />
      </button>
      <label className="si-row-label">
        <input type="checkbox" checked={checked} onChange={onToggle} />
        <span className="si-row-tag">{entry.label || '—'}</span>
        {entry.svg
          ? <span className="si-row-svg" dangerouslySetInnerHTML={{ __html: entry.svg }} />
          : <span className="si-row-svg si-row-nosvg">{tr("no structure")}</span>}
        <span className="si-row-name">{entry.name || entry.smiles || tr("Unnamed")}</span>
      </label>
    </li>
  )
}

/**
 * «Generar SI»: qué productos, en qué orden, idioma, opciones y formato.
 * onContinue({ order: [ids], lang, options, format })
 */
export default function SIDialog({ entries, onClose, onContinue }) {
  const [order, setOrder] = useState(() => entries.map(e => e.id))
  const [selected, setSelected] = useState(() => new Set(entries.map(e => e.id)))
  const [lang, setLang] = useState('en')
  const [options, setOptions] = useState({ structures: true, procedure: true, spectraList: true })
  const [format, setFormat] = useState('pdf')
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const byId = new Map(entries.map(e => [e.id, e]))
  const toggle = (id) => setSelected(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const allOn = selected.size === entries.length
  const opt = (k) => (e) => setOptions(o => ({ ...o, [k]: e.target.checked }))

  const onDragEnd = ({ active, over }) => {
    if (!over || active.id === over.id) return
    setOrder(o => arrayMove(o, o.indexOf(active.id), o.indexOf(over.id)))
  }

  const chosen = order.filter(id => selected.has(id))

  return (
    <Dialog
      title={tr("Generate SI (Supporting Information)")}
      labelledBy="si-dialog-title"
      width={640}
      onClose={onClose}
      actions={
        <>
          <button className="ui-btn" onClick={onClose}>{tr("Cancel")}</button>
          <button className="ui-btn ui-btn-primary" disabled={!chosen.length}
            onClick={() => onContinue({ order: chosen, lang, options, format })}>
            {tr("Preview →")}
          </button>
        </>
      }
    >
      <div className="si-dialog">
        <div className="si-section">
          <div className="si-section-head">
            <b>{tr("Products")}</b>
            <span className="si-muted">{trf('{n} of {m}', { n: chosen.length, m: entries.length })} {tr("· drag to change the order")}</span>
            <button className="si-link" onClick={() => setSelected(allOn ? new Set() : new Set(entries.map(e => e.id)))}>
              {allOn ? tr("Untick all") : tr("Tick all")}
            </button>
          </div>
          <DndContext accessibility={dndAccessibility()} sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={order} strategy={verticalListSortingStrategy}>
              <ul className="si-list">
                {order.map(id => (
                  <SortableRow key={id} entry={byId.get(id)} checked={selected.has(id)} onToggle={() => toggle(id)} />
                ))}
              </ul>
            </SortableContext>
          </DndContext>
        </div>

        <div className="si-grid">
          <fieldset className="si-section">
            <legend>{tr("Language")}</legend>
            <label><input type="radio" name="si-lang" checked={lang === 'en'} onChange={() => setLang('en')} /> {tr('In English')}</label>
            <label><input type="radio" name="si-lang" checked={lang === 'es'} onChange={() => setLang('es')} /> {tr('In Spanish')}</label>
          </fieldset>
          <fieldset className="si-section">
            <legend>{tr("Format")}</legend>
            <label><input type="radio" name="si-format" checked={format === 'pdf'} onChange={() => setFormat('pdf')} /> PDF</label>
            <label><input type="radio" name="si-format" checked={format === 'word'} onChange={() => setFormat('word')} /> Word</label>
          </fieldset>
          <fieldset className="si-section si-wide">
            <legend>{tr("Options")}</legend>
            <label><input type="checkbox" checked={options.structures} onChange={opt('structures')} /> {tr("Include structures")}</label>
            <label><input type="checkbox" checked={options.procedure} onChange={opt('procedure')} /> {tr("Include general procedure")}</label>
            <label><input type="checkbox" checked={options.spectraList} onChange={opt('spectraList')} /> {tr("Include the attached spectra as a list of files")}</label>
          </fieldset>
        </div>
      </div>
    </Dialog>
  )
}
