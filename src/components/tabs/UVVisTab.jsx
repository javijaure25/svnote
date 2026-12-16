import { useRef } from 'react'
import { Plus, Trash2, Upload } from 'lucide-react'
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts'
import '../../styles/uvvis.css'
import { useT } from '../../store/useT'
import { tr } from '../../i18n.js'

let idc = 0
const newId = () => `uv-${++idc}-${Date.now()}`

function emptyPeak() {
  return { id: newId(), lambda: '', epsilon: '', assignment: '' }
}

function parseCsvSpectrum(text) {
  const lines = text.split('\n').filter(l => l.trim())
  const points = []
  for (const line of lines) {
    const parts = line.split(/[,;\t]+/)
    if (parts.length >= 2) {
      const x = parseFloat(parts[0])
      const y = parseFloat(parts[1])
      if (Number.isFinite(x) && Number.isFinite(y)) points.push({ x, y })
    }
  }
  return points
}

export default function UVVisTab({ tab, onChange }) {
  const _ = useT()
  const fileRef = useRef(null)
  const data = tab.data || {}
  const peaks = data.peaks || []
  const chartData = data.chartData || []

  const update = (patch) => onChange({ ...data, ...patch })
  const setPeak = (id, patch) => update({ peaks: peaks.map(p => p.id === id ? { ...p, ...patch } : p) })
  const addPeak = () => update({ peaks: [...peaks, emptyPeak()] })
  const removePeak = (id) => { if (peaks.length > 0) update({ peaks: peaks.filter(p => p.id !== id) }) }

  const handleFile = (file) => {
    if (!file) return
    const reader = new FileReader()
    reader.onload = (e) => {
      const text = e.target.result
      const points = parseCsvSpectrum(text)
      if (points.length > 1) update({ chartData: points })
    }
    reader.readAsText(file)
  }

  return (
    <div className="uvvis">
      <div className="uvvis-header-row">
        <div className="uvvis-field-row">
          <label>{tr("Solvent")}</label>
          <input value={data.solvent || ''} onChange={e => update({ solvent: e.target.value })} placeholder={tr("e.g. EtOH")} />
        </div>
        <button className="hplc-upload-btn" onClick={() => fileRef.current?.click()}>
          <Upload size={13} /> {tr("Upload CSV/TXT")}
        </button>
        <input ref={fileRef} type="file" style={{ display: 'none' }} accept=".csv,.txt"
          onChange={e => { handleFile(e.target.files[0]); e.target.value = '' }} />
      </div>

      {chartData.length > 1 && (
        <div className="uvvis-chart">
          <ResponsiveContainer width="100%" height={200}>
            <LineChart data={chartData} margin={{ top: 8, right: 12, bottom: 20, left: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
              <XAxis dataKey="x" type="number" domain={['auto', 'auto']}
                label={{ value: 'λ (nm)', position: 'insideBottom', offset: -8, fontSize: 11 }}
                tick={{ fontSize: 10 }} />
              <YAxis hide />
              <Tooltip labelFormatter={l => `${parseFloat(l).toFixed(1)} nm`} formatter={v => [v.toFixed(3), 'Abs']} />
              <Line type="monotone" dataKey="y" stroke="var(--accent)" dot={false} strokeWidth={1.5} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}

      <div className="uvvis-peaks-section">
        <div className="uvvis-peaks-header">
          <span className="uvvis-section-label">{_('PEAKS')}</span>
          <button className="hplc-mini-btn" onClick={addPeak}><Plus size={11} /> {_('Add peak')}</button>
        </div>
        {peaks.length > 0 && (
          <table className="hplc-peak-table">
            <thead>
              <tr>
                <th>λmax (nm)</th>
                <th>ε (L·mol⁻¹·cm⁻¹)</th>
                <th>{tr("Assignment")}</th>
                <th style={{ width: 28 }} />
              </tr>
            </thead>
            <tbody>
              {peaks.map(p => (
                <tr key={p.id}>
                  <td><input className="hplc-cell" value={p.lambda} onChange={e => setPeak(p.id, { lambda: e.target.value })} placeholder="350" /></td>
                  <td><input className="hplc-cell" value={p.epsilon} onChange={e => setPeak(p.id, { epsilon: e.target.value })} placeholder="15000" /></td>
                  <td><input className="hplc-cell" value={p.assignment} onChange={e => setPeak(p.id, { assignment: e.target.value })} placeholder="π→π*" /></td>
                  <td className="hplc-peak-action">
                    <button className="hplc-icon-btn danger" onClick={() => removePeak(p.id)}><Trash2 size={11} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
