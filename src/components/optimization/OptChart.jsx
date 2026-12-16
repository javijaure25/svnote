import { useRef } from 'react'
import { ResponsiveContainer, BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Cell, LabelList } from 'recharts'
import { Image } from 'lucide-react'
import { notify } from '../../lib/ui'
import { tr, trf, decSep } from '../../i18n.js'

const BEST = '#13795B'
const OTHER = '#9FD3BC'
const pctLabel = (v) => (Number.isFinite(v) ? `${Math.round(v)} %` : '')

/**
 * Gráfica de la Optimización: rendimiento frente a la variable elegida.
 * Variable de texto → barras; numérica → puntos unidos por una línea. El mejor, en verde oscuro.
 */
export default function OptChart({ table, columns, xKey, onXKey, title = 'optimizacion' }) {
  const boxRef = useRef(null)
  const col = columns.find(c => c.key === xKey) || columns[0]
  if (!col) return null

  const rows = table.rows.filter(r => Number.isFinite(r.yield) && String(r.values[col.key] ?? '').trim() !== '')
  const isNum = col.type === 'num' && rows.every(r => Number.isFinite(Number(String(r.values[col.key]).replace(',', '.'))))
  const counts = rows.reduce((m, r) => { const k = String(r.values[col.key]); m[k] = (m[k] || 0) + 1; return m }, {})
  const data = rows.map(r => {
    const raw = r.values[col.key]
    const x = isNum ? Number(String(raw).replace(',', '.')) : (counts[String(raw)] > 1 ? `${raw} (${r.label})` : String(raw))
    return { x, y: Math.round(r.yield * 10) / 10, label: r.label, best: table.bestKeys ? table.bestKeys.has(r.key) : table.best?.key === r.key }
  })
  if (isNum) data.sort((a, b) => a.x - b.x)

  const exportPng = async () => {
    if (!boxRef.current) return
    try {
      const { default: html2canvas } = await import('html2canvas')
      const canvas = await html2canvas(boxRef.current, { backgroundColor: '#FFFFFF', scale: 2 })
      const a = document.createElement('a')
      a.href = canvas.toDataURL('image/png')
      a.download = `${title}_${col.label.replace(/[^\w]+/g, '_')}.png`
      document.body.appendChild(a); a.click(); a.remove()
    } catch (e) { notify(trf("Could not export the image: {error}", { error: e.message }), { type: 'error' }) }
  }

  const dot = (props) => {
    const { cx, cy, payload, index } = props
    return <circle key={`d-${index}`} cx={cx} cy={cy} r={payload.best ? 6 : 5} fill={payload.best ? BEST : OTHER} stroke="#FFFFFF" strokeWidth={1.5} />
  }

  return (
    <div className="opt-chart">
      <div className="opt-chart-bar">
        <label className="opt-chart-x">
          {tr("X axis")}
          <select value={col.key} onChange={e => onXKey(e.target.value)}>
            {columns.map(c => <option key={c.key} value={c.key}>{c.label}</option>)}
          </select>
        </label>
        <span className="opt-chart-y">{tr("Y axis: yield (%)")}</span>
        <span className="opt2-spacer" />
        <button className="opt2-btn" onClick={exportPng} disabled={!data.length}><Image size={14} /> {tr("Export image")}</button>
      </div>
      <div ref={boxRef} className="opt-chart-box">
        {!data.length
          ? <div className="opt-chart-empty">{tr("No rows with «")}{col.label}{tr("» and a yield to plot.")}</div>
          : (
            <ResponsiveContainer width="100%" height={260}>
              {isNum ? (
                <LineChart data={data} margin={{ top: 26, right: 24, bottom: 8, left: 0 }}>
                  <CartesianGrid stroke="#EEECE7" vertical={false} />
                  <XAxis dataKey="x" type="number" domain={['dataMin', 'dataMax']} tick={{ fontSize: 12, fill: '#5F5E5A' }} label={{ value: col.label, position: 'insideBottom', offset: -2, fontSize: 12, fill: '#5F5E5A' }} height={40} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 12, fill: '#5F5E5A' }} unit=" %" width={52} />
                  <Tooltip formatter={(v) => [`${String(v).replace('.', decSep())} %`, tr('Yield')]} labelFormatter={(x) => `${col.label}: ${x}`} />
                  <Line type="linear" dataKey="y" stroke={OTHER} strokeWidth={2} dot={dot} activeDot={{ r: 7 }} isAnimationActive={false}>
                    <LabelList dataKey="y" position="top" formatter={pctLabel} style={{ fontSize: 12, fill: '#1F1E1B' }} />
                  </Line>
                </LineChart>
              ) : (
                <BarChart data={data} margin={{ top: 26, right: 16, bottom: 8, left: 0 }}>
                  <CartesianGrid stroke="#EEECE7" vertical={false} />
                  <XAxis dataKey="x" tick={{ fontSize: 12, fill: '#5F5E5A' }} interval={0} height={40} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 12, fill: '#5F5E5A' }} unit=" %" width={52} />
                  <Tooltip formatter={(v) => [`${String(v).replace('.', decSep())} %`, tr('Yield')]} />
                  <Bar dataKey="y" radius={[4, 4, 0, 0]} isAnimationActive={false} maxBarSize={56}>
                    {data.map((d, i) => <Cell key={i} fill={d.best ? BEST : OTHER} />)}
                    <LabelList dataKey="y" position="top" formatter={pctLabel} style={{ fontSize: 12, fill: '#1F1E1B' }} />
                  </Bar>
                </BarChart>
              )}
            </ResponsiveContainer>
          )}
      </div>
    </div>
  )
}
