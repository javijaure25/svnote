import { useRef } from 'react'
import { Plus, Trash2, Upload, Download, ChevronDown, ChevronRight, ExternalLink } from 'lucide-react'
import { useApp } from '../../store/AppContext.jsx'
import { MAX_ATTACHMENT_SIZE, downloadAttachment, openAttachment, canOpen, fileToData } from '../../lib/attachments'
import '../../styles/hplc.css'
import { useT } from '../../store/useT'
import { tr } from '../../i18n.js'

let idc = 0
const newId = (p) => `${p}-${++idc}-${Date.now()}`

function emptyPeak() { return { id: newId('gcp'), tr: '', area: '', areaPct: '', extra: {} } }
function emptyAnalysis() {
  return {
    id: newId('gca'), name: tr("GC analysis"), collapsed: false,
    column: '', tempInit: '', ramp: '', tempFinal: '', carrier: '', flow: '', detector: 'FID',
    file: null, peaks: [emptyPeak()], extraPeakCols: [],
  }
}

export default function GCTab({ tab, onChange }) {
  const _ = useT()
  const analyses = tab.data?.analyses || []
  const update = (next) => onChange({ ...tab.data, analyses: next })
  const addAnalysis = () => update([...analyses, emptyAnalysis()])
  const updateAnalysis = (id, patch) => update(analyses.map(a => a.id === id ? { ...a, ...patch } : a))
  const removeAnalysis = (id) => update(analyses.filter(a => a.id !== id))

  return (
    <div className="hplc">
      {analyses.length === 0 && <div className="hplc-empty"><p>{_('No GC analyses yet.')}</p></div>}
      {analyses.map(an => (
        <GCCard key={an.id} analysis={an}
          onUpdate={p => updateAnalysis(an.id, p)}
          onRemove={() => removeAnalysis(an.id)} />
      ))}
      <button className="hplc-add" onClick={addAnalysis}><Plus size={14} /> {_('Add analysis')}</button>
    </div>
  )
}

function GCCard({ analysis, onUpdate, onRemove }) {
  const _ = useT()
  const { activeId } = useApp()
  const fileRef = useRef(null)
  const setField = (k, v) => onUpdate({ [k]: v })
  const peaks = analysis.peaks || []
  const extraCols = analysis.extraPeakCols || []

  const handleFile = async (file) => {
    if (!file || file.size > MAX_ATTACHMENT_SIZE) return
    onUpdate({ file: { ...(await fileToData(file, activeId)), name: file.name } })
  }

  const setPeak = (id, p) => onUpdate({ peaks: peaks.map(pk => pk.id === id ? { ...pk, ...p } : pk) })
  const addPeak = () => onUpdate({ peaks: [...peaks, emptyPeak()] })
  const removePeak = (id) => { if (peaks.length > 1) onUpdate({ peaks: peaks.filter(p => p.id !== id) }) }

  return (
    <div className="hplc-card">
      <div className="hplc-card-header">
        <button className="hplc-collapse" onClick={() => setField('collapsed', !analysis.collapsed)}>
          {analysis.collapsed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
        </button>
        <input className="hplc-name" value={analysis.name} onChange={e => setField('name', e.target.value)} />
        <button className="hplc-del" onClick={onRemove}><Trash2 size={14} /></button>
      </div>
      {!analysis.collapsed && (
        <div className="hplc-card-body">
          <div className="hplc-conditions">
            {[
              ['Column', 'column', 'HP-5MS 30m×0.25mm'],
              ['Initial T (°C)', 'tempInit', '60'],
              ['Ramp (°C/min)', 'ramp', '10'],
              ['Final T (°C)', 'tempFinal', '280'],
              ['Carrier gas', 'carrier', 'He'],
              ['Flow (mL/min)', 'flow', '1.0'],
            ].map(([label, key, ph]) => (
              <div key={key} className="hplc-field">
                <label>{_(label)}</label>
                <input value={analysis[key] || ''} placeholder={ph} onChange={e => setField(key, e.target.value)} />
              </div>
            ))}
            <div className="hplc-field">
              <label>{_('Detector')}</label>
              <select value={analysis.detector || 'FID'} onChange={e => setField('detector', e.target.value)}
                style={{ border: '1px solid var(--border)', borderRadius: 4, padding: '5px 8px', fontSize: 12 }}>
                {['FID', 'MS', 'TCD', 'ECD', 'NPD'].map(d => <option key={d}>{d}</option>)}
              </select>
            </div>
          </div>

          <div className="hplc-file-row">
            {analysis.file ? (
              <div className="hplc-file">
                <span className="hplc-file-name">{analysis.file.name}</span>
                {canOpen(analysis.file) && <button className="hplc-icon-btn" title={tr("Open")} onClick={() => openAttachment(analysis.file)}><ExternalLink size={13} /></button>}
                <button className="hplc-icon-btn" title={tr("Download")} onClick={() => downloadAttachment(analysis.file)}><Download size={13} /></button>
                <button className="hplc-icon-btn danger" onClick={() => onUpdate({ file: null })}><Trash2 size={13} /></button>
              </div>
            ) : (
              <button className="hplc-upload-btn" onClick={() => fileRef.current?.click()}><Upload size={13} /> {tr("Upload chromatogram")}</button>
            )}
            <input ref={fileRef} type="file" style={{ display: 'none' }} accept=".pdf,.png,.jpg,.jpeg,.csv,.txt"
              onChange={e => { handleFile(e.target.files[0]); e.target.value = '' }} />
          </div>

          <div className="hplc-peaks">
            <div className="hplc-peaks-header"><span>{tr("Peaks")}</span></div>
            <table className="hplc-peak-table">
              <thead>
                <tr>
                  <th>#</th><th>tr (min)</th><th>{tr("Area")}</th><th>{tr("Area %")}</th>
                  {extraCols.map((c, i) => <th key={i}>{c}</th>)}
                  <th style={{ width: 28 }} />
                </tr>
              </thead>
              <tbody>
                {peaks.map((p, i) => (
                  <tr key={p.id}>
                    <td className="hplc-peak-n">{i + 1}</td>
                    <td><input className="hplc-cell" value={p.tr} onChange={e => setPeak(p.id, { tr: e.target.value })} /></td>
                    <td><input className="hplc-cell" value={p.area} onChange={e => setPeak(p.id, { area: e.target.value })} /></td>
                    <td><input className="hplc-cell" value={p.areaPct} onChange={e => setPeak(p.id, { areaPct: e.target.value })} /></td>
                    {extraCols.map((c, idx) => (
                      <td key={idx}><input className="hplc-cell" value={p.extra?.[c] || ''}
                        onChange={e => onUpdate({ peaks: peaks.map(pk => pk.id === p.id ? { ...pk, extra: { ...pk.extra, [c]: e.target.value } } : pk) })} /></td>
                    ))}
                    <td className="hplc-peak-action">
                      <button className="hplc-icon-btn danger" onClick={() => removePeak(p.id)}><Trash2 size={11} /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <button className="hplc-mini-btn" onClick={addPeak}><Plus size={11} /> {_('Add peak')}</button>
          </div>
        </div>
      )}
    </div>
  )
}
