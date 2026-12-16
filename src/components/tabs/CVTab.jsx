import { Plus, Trash2 } from 'lucide-react'
import FileAttachTab from './FileAttachTab.jsx'
import '../../styles/cv.css'
import { useT } from '../../store/useT'
import { tr } from '../../i18n.js'

let idc = 0
const newId = () => `cv-${++idc}-${Date.now()}`

function emptyPair() {
  return { id: newId(), name: '', epa: '', epc: '', reversibility: tr("reversible") }
}

function calc(epa, epc) {
  const a = parseFloat(epa), c = parseFloat(epc)
  if (!Number.isFinite(a) || !Number.isFinite(c)) return { e12: '', dep: '' }
  return {
    e12: ((a + c) / 2).toFixed(3),
    dep: (a - c).toFixed(3),
  }
}

export default function CVTab({ tab, onChange }) {
  const _ = useT()
  const data = tab.data || {}
  const pairs = data.redoxPairs || []
  const update = (patch) => onChange({ ...data, ...patch })
  const setPair = (id, patch) => update({ redoxPairs: pairs.map(p => p.id === id ? { ...p, ...patch } : p) })
  const addPair = () => update({ redoxPairs: [...pairs, emptyPair()] })
  const removePair = (id) => update({ redoxPairs: pairs.filter(p => p.id !== id) })

  const handleFilesChange = (fdata) => update({ ...fdata })

  return (
    <div className="cv">
      <div className="cv-conditions">
        {[
          ['Electrolyte', 'electrolyte', '0.1 M Bu₄NPF₆'],
          ['Working electrode', 'workingElectrode', 'GCE'],
          ['Reference electrode', 'refElectrode', 'Fc/Fc⁺'],
          ['Scan rate (mV/s)', 'scanRate', '100'],
          ['Solvent', 'solvent', 'MeCN'],
        ].map(([label, key, ph]) => (
          <div key={key} className="cv-field">
            <label>{_(label)}</label>
            <input value={data[key] || ''} placeholder={ph} onChange={e => update({ [key]: e.target.value })} />
          </div>
        ))}
      </div>

      <div className="cv-pairs-section">
        <div className="cv-section-label">{tr("REDOX PAIRS")}</div>
        {pairs.length > 0 && (
          <table className="hplc-peak-table">
            <thead>
              <tr>
                <th>{tr("Pair")}</th>
                <th>Epa (V)</th>
                <th>Epc (V)</th>
                <th>E₁/₂ (V)</th>
                <th>ΔEp (V)</th>
                <th>{tr("Reversibility")}</th>
                <th style={{ width: 28 }} />
              </tr>
            </thead>
            <tbody>
              {pairs.map(p => {
                const { e12, dep } = calc(p.epa, p.epc)
                return (
                  <tr key={p.id}>
                    <td><input className="hplc-cell" value={p.name} onChange={e => setPair(p.id, { name: e.target.value })} placeholder="Ox/Red" /></td>
                    <td><input className="hplc-cell" value={p.epa} onChange={e => setPair(p.id, { epa: e.target.value })} placeholder="0.45" /></td>
                    <td><input className="hplc-cell" value={p.epc} onChange={e => setPair(p.id, { epc: e.target.value })} placeholder="0.38" /></td>
                    <td style={{ textAlign: 'center', fontWeight: 500, fontSize: 12 }}>{e12 || '—'}</td>
                    <td style={{ textAlign: 'center', fontSize: 12 }}>{dep || '—'}</td>
                    <td>
                      <select className="hplc-cell" value={p.reversibility}
                        onChange={e => setPair(p.id, { reversibility: e.target.value })}>
                        <option value="reversible">{tr("reversible")}</option>
                        <option value="cuasi-reversible">{tr("quasi-reversible")}</option>
                        <option value="irreversible">{tr("irreversible")}</option>
                      </select>
                    </td>
                    <td className="hplc-peak-action">
                      <button className="hplc-icon-btn danger" onClick={() => removePair(p.id)}><Trash2 size={11} /></button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
        <button className="hplc-mini-btn" style={{ marginTop: 6 }} onClick={addPair}><Plus size={11} /> {_('Add redox pair')}</button>
      </div>

      <FileAttachTab
        tab={tab}
        onChange={handleFilesChange}
        label="voltamogramas"
        accept=".txt,.csv,.pdf,.png,.jpg,.jpeg"
      />
    </div>
  )
}
