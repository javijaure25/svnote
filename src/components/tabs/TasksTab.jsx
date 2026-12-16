import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import '../../styles/tasks.css'
import { useT } from '../../store/useT'
import { trf } from '../../i18n.js'

let idc = 0
const newId = () => `task-${++idc}-${Date.now()}`

function emptyTask() {
  return { id: newId(), text: '', done: false, date: '', priority: 'media' }
}

const PRIORITY_COLOR = { alta: '#c92a2a', media: '#e67700', baja: '#2f9e44' }

export default function TasksTab({ tab, onChange }) {
  const _ = useT()
  const [filter, setFilter] = useState('all')
  const tasks = tab.data?.tasks || []

  const update = (next) => onChange({ ...tab.data, tasks: next })
  const setTask = (id, patch) => update(tasks.map(t => t.id === id ? { ...t, ...patch } : t))
  const addTask = () => update([...tasks, emptyTask()])
  const removeTask = (id) => update(tasks.filter(t => t.id !== id))

  const filtered = tasks.filter(t =>
    filter === 'all' ? true : filter === 'pending' ? !t.done : t.done
  ).sort((a, b) => {
    if (a.done !== b.done) return a.done ? 1 : -1
    const po = { alta: 0, media: 1, baja: 2 }
    return (po[a.priority] || 1) - (po[b.priority] || 1)
  })

  const pending = tasks.filter(t => !t.done).length

  return (
    <div className="tasks">
      <div className="tasks-toolbar">
        <div className="tasks-filter">
          {[['all', 'All'], ['pending', 'Pending'], ['done', 'Done']].map(([v, l]) => (
            <button key={v} className={`tasks-filter-btn${filter === v ? ' active' : ''}`} onClick={() => setFilter(v)}>
              {_(l)}
            </button>
          ))}
        </div>
        {pending > 0 && <span className="tasks-count">{trf('{n} pending', { n: pending })}</span>}
      </div>

      <div className="tasks-list">
        {filtered.map(t => (
          <div key={t.id} className={`tasks-row${t.done ? ' done' : ''}`}>
            <input type="checkbox" checked={t.done} onChange={e => setTask(t.id, { done: e.target.checked })} className="tasks-check" />
            <span className="tasks-priority-dot" style={{ background: PRIORITY_COLOR[t.priority] || '#ccc' }} />
            <input
              className="tasks-text"
              value={t.text}
              onChange={e => setTask(t.id, { text: e.target.value })}
              placeholder={_('Describe task…')}
            />
            <input type="date" className="tasks-date" value={t.date || ''} onChange={e => setTask(t.id, { date: e.target.value })} />
            <select className="tasks-priority-sel" value={t.priority} onChange={e => setTask(t.id, { priority: e.target.value })}>
              <option value="alta">{_('High')}</option>
              <option value="media">{_('Medium')}</option>
              <option value="baja">{_('Low')}</option>
            </select>
            <button className="hplc-icon-btn danger" onClick={() => removeTask(t.id)}><Trash2 size={11} /></button>
          </div>
        ))}
        {filtered.length === 0 && (
          <div className="tasks-empty">
            {_(filter === 'all' ? 'No tasks. Click "+ Add task".' : filter === 'done' ? 'No completed tasks.' : 'No pending tasks.')}
          </div>
        )}
      </div>

      <button className="hplc-mini-btn" style={{ marginTop: 8 }} onClick={addTask}><Plus size={11} /> {_('Add task')}</button>
    </div>
  )
}
