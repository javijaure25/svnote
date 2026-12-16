import { useRef } from 'react'
import { Plus, Trash2, Upload, Download, ChevronDown, ChevronRight, ExternalLink } from 'lucide-react'
import { useApp } from '../../store/AppContext.jsx'
import { MAX_ATTACHMENT_SIZE, downloadAttachment, openAttachment, canOpen, fileToData } from '../../lib/attachments'
import '../../styles/hplc.css'
import { notify, promptDialog } from '../../lib/ui'
import { useT } from '../../store/useT'
import { tr, trf } from '../../i18n.js'

let idc = 0
const newId = (p) => `${p}-${++idc}-${Date.now()}`

const PEAK_COLS = ['t_R (min)', 'Area', 'Area %']

function emptyPeak() {
  return { id: newId('peak'), tr: '', area: '', areaPct: '', extra: {} }
}

function emptyAnalysis() {
  return {
    id: newId('an'),
    name: 'HPLC Analysis',
    collapsed: false,
    column: '',
    mobilePhase: '',
    flow: '',
    wavelength: '',
    temp: '',
    file: null,
    peaks: [emptyPeak()],
    extraPeakCols: []
  }
}

export default function HPLCTab({ tab, onChange }) {
  const _ = useT()
  const analyses = tab.data?.analyses || []

  const update = (next) => onChange({ ...tab.data, analyses: next })
  const addAnalysis = () => update([...analyses, emptyAnalysis()])
  const updateAnalysis = (id, patch) =>
    update(analyses.map(a => a.id === id ? { ...a, ...patch } : a))
  const removeAnalysis = (id) =>
    update(analyses.filter(a => a.id !== id))

  return (
    <div className="hplc">
      {analyses.length === 0 && (
        <div className="hplc-empty">
          <p>{_('No HPLC analyses yet.')}</p>
        </div>
      )}

      {analyses.map(an => (
        <AnalysisCard
          key={an.id}
          analysis={an}
          onUpdate={(patch) => updateAnalysis(an.id, patch)}
          onRemove={() => removeAnalysis(an.id)}
        />
      ))}

      <button className="hplc-add" onClick={addAnalysis}>
        <Plus size={14} /> {_('Add analysis')}
      </button>
    </div>
  )
}

function AnalysisCard({ analysis, onUpdate, onRemove }) {
  const _ = useT()
  const { activeId } = useApp()
  const fileRef = useRef(null)

  const setField = (k, v) => onUpdate({ [k]: v })

  const handleFile = async (file) => {
    if (!file) return
    if (file.size > MAX_ATTACHMENT_SIZE) {
      notify(trf("File too large (max. {mb} MB).", { mb: Math.round(MAX_ATTACHMENT_SIZE / 1048576) }), { type: 'error' })
      return
    }
    try {
      const data = await fileToData(file, activeId)
      onUpdate({ file: { ...data, name: file.name } })
    } catch (e) {
      notify(trf("Could not save the file: {error}", { error: e.message }), { type: 'error' })
    }
  }

  const downloadFile = () => {
    if (!analysis.file) return
    downloadAttachment(analysis.file)
  }

  const peaks = analysis.peaks || []
  const extraCols = analysis.extraPeakCols || []

  const setPeak = (id, patch) =>
    onUpdate({ peaks: peaks.map(p => p.id === id ? { ...p, ...patch } : p) })
  const addPeak = () =>
    onUpdate({ peaks: [...peaks, emptyPeak()] })
  const removePeak = (id) => {
    if (peaks.length <= 1) return
    onUpdate({ peaks: peaks.filter(p => p.id !== id) })
  }
  const addPeakCol = async () => {
    const name = await promptDialog({ title: tr("New column"), label: tr("Column name"), defaultValue: 'ee (%)', confirmLabel: tr("Add") })
    if (!name) return
    onUpdate({ extraPeakCols: [...extraCols, name] })
  }
  const removePeakCol = (i) => {
    onUpdate({
      extraPeakCols: extraCols.filter((_, idx) => idx !== i),
      peaks: peaks.map(p => {
        const e = { ...p.extra }; delete e[extraCols[i]]
        return { ...p, extra: e }
      })
    })
  }
  const setPeakExtra = (id, col, val) =>
    onUpdate({
      peaks: peaks.map(p => p.id === id
        ? { ...p, extra: { ...p.extra, [col]: val } } : p)
    })

  return (
    <div className="hplc-card">
      <div className="hplc-card-header">
        <button className="hplc-collapse"
          onClick={() => setField('collapsed', !analysis.collapsed)}>
          {analysis.collapsed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
        </button>
        <input
          className="hplc-name"
          value={analysis.name}
          onChange={(e) => setField('name', e.target.value)}
        />
        <button className="hplc-del" onClick={onRemove} title={_('Delete analysis')}>
          <Trash2 size={14} />
        </button>
      </div>

      {!analysis.collapsed && (
        <div className="hplc-card-body">
          <div className="hplc-conditions">
            <Field label="Column" value={analysis.column}
              onChange={(v) => setField('column', v)}
              placeholder={tr("e.g. Chiralpak IC, 250×4.6mm")} />
            <Field label="Mobile phase" value={analysis.mobilePhase}
              onChange={(v) => setField('mobilePhase', v)}
              placeholder="e.g. Hexane/iPrOH 90:10" />
            <Field label="Flow" value={analysis.flow}
              onChange={(v) => setField('flow', v)}
              placeholder="e.g. 1.0 mL/min" />
            <Field label="λ detection" value={analysis.wavelength}
              onChange={(v) => setField('wavelength', v)}
              placeholder="e.g. 254 nm" />
            <Field label="Temperature" value={analysis.temp}
              onChange={(v) => setField('temp', v)}
              placeholder="e.g. 25 °C" />
          </div>

          <div className="hplc-file-row">
            {analysis.file ? (
              <div className="hplc-file">
                <span className="hplc-file-name">{analysis.file.name}</span>
                {canOpen(analysis.file) && (
                  <button className="hplc-icon-btn" onClick={() => openAttachment(analysis.file)} title={tr("Open")}>
                    <ExternalLink size={13} />
                  </button>
                )}
                <button className="hplc-icon-btn" onClick={downloadFile} title={tr("Download")}>
                  <Download size={13} />
                </button>
                <button className="hplc-icon-btn" onClick={() => fileRef.current?.click()}
                  title={_('Replace')}>
                  <Upload size={13} />
                </button>
                <button className="hplc-icon-btn danger" onClick={() => onUpdate({ file: null })}
                  title={_('Remove')}>
                  <Trash2 size={13} />
                </button>
              </div>
            ) : (
              <button className="hplc-upload-btn" onClick={() => fileRef.current?.click()}>
                <Upload size={13} /> {tr("Upload chromatogram")}
              </button>
            )}
            <input ref={fileRef} type="file" style={{ display: 'none' }}
              accept=".pdf,.png,.jpg,.jpeg,.csv,.txt"
              onChange={(e) => { handleFile(e.target.files[0]); e.target.value = '' }} />
          </div>

          {analysis.file && (analysis.file.kind === 'image' || analysis.file.kind === 'pdf') && (
            <div className="hplc-preview">
              {analysis.file.kind === 'image'
                ? <img src={analysis.file.dataUrl} alt={analysis.file.name} />
                : <iframe src={analysis.file.dataUrl} title={analysis.file.name} />}
            </div>
          )}

          <div className="hplc-peaks">
            <div className="hplc-peaks-header">
              <span>{_('Peaks')}</span>
              <button className="hplc-mini-btn" onClick={addPeakCol}>
                <Plus size={11} /> {_('Column')}
              </button>
            </div>
            <table className="hplc-peak-table">
              <thead>
                <tr>
                  <th>#</th>
                  {PEAK_COLS.map(c => <th key={c}>{_(c)}</th>)}
                  {extraCols.map((c, i) => (
                    <th key={i} className="hplc-extra-th">
                      {c}
                      <button className="hplc-th-x" onClick={() => removePeakCol(i)}>
                        <Trash2 size={9} />
                      </button>
                    </th>
                  ))}
                  <th style={{ width: 28 }} />
                </tr>
              </thead>
              <tbody>
                {peaks.map((p, i) => (
                  <tr key={p.id}>
                    <td className="hplc-peak-n">{i + 1}</td>
                    <td><input className="hplc-cell" value={p.tr}
                      onChange={(e) => setPeak(p.id, { tr: e.target.value })} /></td>
                    <td><input className="hplc-cell" value={p.area}
                      onChange={(e) => setPeak(p.id, { area: e.target.value })} /></td>
                    <td><input className="hplc-cell" value={p.areaPct}
                      onChange={(e) => setPeak(p.id, { areaPct: e.target.value })} /></td>
                    {extraCols.map((c, idx) => (
                      <td key={idx}><input className="hplc-cell"
                        value={p.extra?.[c] || ''}
                        onChange={(e) => setPeakExtra(p.id, c, e.target.value)} /></td>
                    ))}
                    <td className="hplc-peak-action">
                      <button className="hplc-icon-btn danger"
                        onClick={() => removePeak(p.id)}>
                        <Trash2 size={11} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <button className="hplc-mini-btn" onClick={addPeak}>
              <Plus size={11} /> {_('Add peak')}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function Field({ label, value, onChange, placeholder }) {
  const _ = useT()
  return (
    <div className="hplc-field">
      <label>{_(label)}</label>
      <input value={value} placeholder={placeholder ? _(placeholder) : placeholder}
        onChange={(e) => onChange(e.target.value)} />
    </div>
  )
}