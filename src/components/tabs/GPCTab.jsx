import { Plus, Trash2 } from 'lucide-react'
import '../../styles/gpc.css'
import { useT } from '../../store/useT'
import { tr } from '../../i18n.js'

let idc = 0
const newId = () => `gpc-${++idc}-${Date.now()}`

function emptySample() {
  return { id: newId(), name: '', mn: '', mw: '', mp: '', column: '', eluent: '', standard: '' }
}

function calcD(mn, mw) {
  const n = parseFloat(mn), w = parseFloat(mw)
  if (!Number.isFinite(n) || !Number.isFinite(w) || n <= 0) return null
  return w / n
}

function DCell({ value }) {
  if (value === null) return <span className="gpc-d-empty">—</span>
  const color = value < 1.5 ? '#2f9e44' : value <= 2.0 ? '#e67700' : '#c92a2a'
  return <span className="gpc-d" style={{ color }}>{value.toFixed(2)}</span>
}

export default function GPCTab({ tab, onChange }) {
  const _ = useT()
  const samples = tab.data?.samples || []
  const update = (next) => onChange({ ...tab.data, samples: next })
  const addSample = () => update([...samples, emptySample()])
  const setSample = (id, patch) => update(samples.map(s => s.id === id ? { ...s, ...patch } : s))
  const removeSample = (id) => update(samples.filter(s => s.id !== id))

  return (
    <div className="gpc">
      {samples.length === 0 && (
        <div className="gpc-empty">{_('No samples yet. Click "+ Add sample".')}</div>
      )}
      {samples.length > 0 && (
        <div className="gpc-table-wrap">
          <table className="gpc-table">
            <thead>
              <tr>
                <th>{tr("Sample")}</th>
                <th>Mn (g/mol)</th>
                <th>Mw (g/mol)</th>
                <th>Ð (Mw/Mn)</th>
                <th>Mp (g/mol)</th>
                <th>{tr("Column")}</th>
                <th>{tr("Eluent")}</th>
                <th>{tr("Standard")}</th>
                <th style={{ width: 28 }} />
              </tr>
            </thead>
            <tbody>
              {samples.map(s => (
                <tr key={s.id}>
                  <td><input className="gpc-cell" value={s.name} onChange={e => setSample(s.id, { name: e.target.value })} placeholder={tr("Polymer 1")} /></td>
                  <td><input className="gpc-cell" value={s.mn} onChange={e => setSample(s.id, { mn: e.target.value })} placeholder="15000" /></td>
                  <td><input className="gpc-cell" value={s.mw} onChange={e => setSample(s.id, { mw: e.target.value })} placeholder="25000" /></td>
                  <td style={{ textAlign: 'center', padding: '4px 8px' }}>
                    <DCell value={calcD(s.mn, s.mw)} />
                  </td>
                  <td><input className="gpc-cell" value={s.mp} onChange={e => setSample(s.id, { mp: e.target.value })} placeholder="20000" /></td>
                  <td><input className="gpc-cell" value={s.column} onChange={e => setSample(s.id, { column: e.target.value })} placeholder={tr("PSS SDV")} /></td>
                  <td><input className="gpc-cell" value={s.eluent} onChange={e => setSample(s.id, { eluent: e.target.value })} placeholder="THF" /></td>
                  <td><input className="gpc-cell" value={s.standard} onChange={e => setSample(s.id, { standard: e.target.value })} placeholder="PS" /></td>
                  <td>
                    <button className="hplc-icon-btn danger" onClick={() => removeSample(s.id)}><Trash2 size={11} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <button className="hplc-add" onClick={addSample}><Plus size={14} /> {_('Add sample')}</button>
    </div>
  )
}
