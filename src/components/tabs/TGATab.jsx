import { useRef } from 'react'
import { Upload } from 'lucide-react'
import { LineChart, Line, XAxis, YAxis, ReferenceLine, ResponsiveContainer, Tooltip } from 'recharts'
import FileAttachTab from './FileAttachTab.jsx'
import { parseThermal } from '../../lib/thermalParser.js'
import '../../styles/tga.css'
import { tr } from '../../i18n.js'

export default function TGATab({ tab, onChange }) {
  const fileRef = useRef(null)
  const data = tab.data || {}
  const update = (patch) => onChange({ ...data, ...patch })

  const handleFile = (file) => {
    if (!file) return
    const reader = new FileReader()
    reader.onload = (e) => {
      const text = e.target.result
      const result = parseThermal(text, 'tga')
      if (result) {
        update({
          tonset:    result.tonset   || data.tonset   || '',
          tmax:      result.tmax     || data.tmax     || '',
          residual:  result.residual || data.residual || '',
          filename:  file.name,
          chartData: result.data,
        })
      } else {
        update({ filename: file.name })
      }
    }
    reader.readAsText(file)
  }

  const chartData = data.chartData || []
  const tmax = parseFloat(data.tmax)

  return (
    <div className="tga">
      <div className="tga-upload-row">
        <button className="tga-upload-btn" onClick={() => fileRef.current?.click()}>
          <Upload size={13} /> {tr("Upload TGA file (.txt)")}
        </button>
        {data.filename && <span className="tga-filename">{data.filename}</span>}
        <input ref={fileRef} type="file" style={{ display: 'none' }} accept=".txt,.csv"
          onChange={e => { handleFile(e.target.files[0]); e.target.value = '' }} />
      </div>

      <div className="tga-conditions">
        {[
          ['T onset (°C)',     'tonset',     '300'],
          ['T max. loss (°C)', 'tmax',       '350'],
          ['Residue (%)',   'residual',   '5.0'],
          ['Ramp (°C/min)', 'ramp',       '10'],
          ['Atmosphere',    'atmosphere', 'N₂'],
        ].map(([label, key, ph]) => (
          <div key={key} className="tga-field">
            <label>{tr(label)}</label>
            <input value={data[key] || ''} placeholder={ph}
              onChange={e => update({ [key]: e.target.value })} />
          </div>
        ))}
      </div>

      {chartData.length > 1 && (
        <div className="tga-mini-chart">
          <ResponsiveContainer width="100%" height={150}>
            <LineChart data={chartData} margin={{ top: 4, right: 8, bottom: 16, left: 0 }}>
              <XAxis dataKey="x" type="number" domain={['auto', 'auto']}
                label={{ value: 'T (°C)', position: 'insideBottom', offset: -4, fontSize: 10 }}
                tick={{ fontSize: 9 }} />
              <YAxis hide />
              <Tooltip labelFormatter={l => `${parseFloat(l).toFixed(1)} °C`} formatter={v => [v.toFixed(1), 'Mass %']} />
              <Line type="monotone" dataKey="y" stroke="var(--accent)" dot={false} strokeWidth={1.2} isAnimationActive={false} />
              {Number.isFinite(tmax) && (
                <ReferenceLine x={tmax} stroke="#c92a2a" strokeDasharray="3 3"
                  label={{ value: `${tmax} °C`, fontSize: 9, fill: '#c92a2a', position: 'top' }} />
              )}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}

      <FileAttachTab tab={tab} onChange={d => update({ ...d })} label="TGA files" accept=".txt,.csv,.pdf,.png" />
    </div>
  )
}
