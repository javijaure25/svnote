import { useMemo } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts'
import '../../styles/kinetics.css'
import { useT } from '../../store/useT'
import { tr } from '../../i18n.js'

let idc = 0
const newId = () => `kin-${++idc}-${Date.now()}`

function emptyPoint() { return { id: newId(), time: '', concentration: '' } }

function linReg(x, y) {
  const n = x.length
  if (n < 2) return null
  const sx = x.reduce((a, b) => a + b, 0)
  const sy = y.reduce((a, b) => a + b, 0)
  const sxy = x.reduce((s, xi, i) => s + xi * y[i], 0)
  const sx2 = x.reduce((s, xi) => s + xi * xi, 0)
  const denom = n * sx2 - sx * sx
  if (Math.abs(denom) < 1e-12) return null
  const slope = (n * sxy - sx * sy) / denom
  const intercept = (sy - slope * sx) / n
  const yMean = sy / n
  const ssTot = y.reduce((s, yi) => s + (yi - yMean) ** 2, 0)
  const ssRes = y.reduce((s, yi, i) => s + (yi - (slope * x[i] + intercept)) ** 2, 0)
  const r2 = ssTot > 1e-12 ? 1 - ssRes / ssTot : 1
  return { slope, intercept, r2 }
}

export default function KineticsTab({ tab, onChange }) {
  const _ = useT()
  const data = tab.data || {}
  const points = data.points || []
  const order = data.order ?? 1
  const timeUnit = data.timeUnit || 'min'

  const update = (patch) => onChange({ ...data, ...patch })
  const setPoint = (id, patch) => update({ points: points.map(p => p.id === id ? { ...p, ...patch } : p) })
  const addPoint = () => update({ points: [...points, emptyPoint()] })
  const removePoint = (id) => update({ points: points.filter(p => p.id !== id) })

  const computed = useMemo(() => {
    const valid = points
      .map(p => ({ t: parseFloat(p.time), c: parseFloat(p.concentration) }))
      .filter(p => Number.isFinite(p.t) && Number.isFinite(p.c) && p.c > 0)
    if (valid.length < 2) return null
    const xs = valid.map(p => p.t)
    let ys
    if (order === 0) ys = valid.map(p => p.c)
    else if (order === 1) ys = valid.map(p => Math.log(p.c))
    else ys = valid.map(p => 1 / p.c)

    const reg = linReg(xs, ys)
    if (!reg) return null
    const k = Math.abs(reg.slope)
    const t12 = order === 0 ? (valid[0].c / (2 * k))
               : order === 1 ? (Math.log(2) / k)
               : (1 / (k * valid[0].c))
    const chartData = valid.map((p, i) => ({ t: p.t, measured: ys[i], fitted: reg.slope * p.t + reg.intercept }))
    return { k, t12, r2: reg.r2, chartData, yLabel: order === 0 ? '[A]' : order === 1 ? 'ln[A]' : '1/[A]' }
  }, [points, order])

  return (
    <div className="kin">
      <div className="kin-controls">
        <div className="kin-field">
          <label>{tr("Time unit")}</label>
          <select value={timeUnit} onChange={e => update({ timeUnit: e.target.value })}>
            {['s', 'min', 'h'].map(u => <option key={u}>{u}</option>)}
          </select>
        </div>
        <div className="kin-field">
          <label>{tr("Reaction order")}</label>
          <div className="kin-order-btns">
            {[0, 1, 2].map(o => (
              <button key={o} className={`kin-order-btn${order === o ? ' active' : ''}`} onClick={() => update({ order: o })}>
                {tr("Order")} {o}
              </button>
            ))}
          </div>
        </div>
      </div>

      <table className="hplc-peak-table" style={{ marginBottom: 8 }}>
        <thead>
          <tr>
            <th>{_('Time')} ({timeUnit})</th>
            <th>[A] (mol/L)</th>
            <th>ln[A]</th>
            <th>1/[A]</th>
            <th style={{ width: 28 }} />
          </tr>
        </thead>
        <tbody>
          {points.map(p => {
            const c = parseFloat(p.concentration)
            const lnA = c > 0 ? Math.log(c).toFixed(4) : '—'
            const inv = c > 0 ? (1 / c).toFixed(4) : '—'
            return (
              <tr key={p.id}>
                <td><input className="hplc-cell" value={p.time} onChange={e => setPoint(p.id, { time: e.target.value })} placeholder="0" /></td>
                <td><input className="hplc-cell" value={p.concentration} onChange={e => setPoint(p.id, { concentration: e.target.value })} placeholder="0.100" /></td>
                <td style={{ textAlign: 'center', fontSize: 11, color: 'var(--text-muted)' }}>{lnA}</td>
                <td style={{ textAlign: 'center', fontSize: 11, color: 'var(--text-muted)' }}>{inv}</td>
                <td className="hplc-peak-action">
                  <button className="hplc-icon-btn danger" onClick={() => removePoint(p.id)}><Trash2 size={11} /></button>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <button className="hplc-mini-btn" onClick={addPoint}><Plus size={11} /> {_('Add point')}</button>

      {computed && (
        <>
          <div className="kin-results">
            <span>k = <strong>{computed.k.toExponential(3)}</strong></span>
            <span>t₁/₂ = <strong>{computed.t12.toFixed(2)} {timeUnit}</strong></span>
            <span>R² = <strong>{computed.r2.toFixed(4)}</strong></span>
          </div>
          <div className="kin-chart">
            <ResponsiveContainer width="100%" height={180}>
              <LineChart data={computed.chartData} margin={{ top: 8, right: 12, bottom: 20, left: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis dataKey="t" type="number" domain={['auto', 'auto']}
                  label={{ value: `t (${timeUnit})`, position: 'insideBottom', offset: -8, fontSize: 11 }} tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} label={{ value: computed.yLabel, angle: -90, position: 'insideLeft', fontSize: 11 }} />
                <Tooltip labelFormatter={l => `t=${parseFloat(l).toFixed(2)}`} />
                <Line type="monotone" dataKey="measured" name="datos" stroke="var(--accent)" dot={{ r: 3 }} strokeWidth={0} isAnimationActive={false} />
                <Line type="monotone" dataKey="fitted" name="ajuste" stroke="#e67700" dot={false} strokeWidth={1.5} strokeDasharray="5 3" isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
    </div>
  )
}
