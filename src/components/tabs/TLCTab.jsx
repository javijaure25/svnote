import { useRef } from 'react'
import { Plus, Trash2, Upload } from 'lucide-react'
import '../../styles/tlc.css'
import { useT } from '../../store/useT'
import { useApp } from '../../store/AppContext.jsx'
import { storeFile } from '../../lib/attachments'
import { notify } from '../../lib/ui'
import { tr, trf } from '../../i18n.js'

let idc = 0
const newId = () => `tlc-${++idc}-${Date.now()}`

function emptySpot() {
  return { id: newId(), compound: '', rf: '', color: '', notes: '' }
}

export default function TLCTab({ tab, onChange }) {
  const { activeId } = useApp()
  const _ = useT()
  const photoRef = useRef(null)
  const data = tab.data || {}
  const spots = data.spots || []

  const update = (patch) => onChange({ ...data, ...patch })
  const setSpot = (id, patch) => update({ spots: spots.map(s => s.id === id ? { ...s, ...patch } : s) })
  const addSpot = () => update({ spots: [...spots, emptySpot()] })
  const removeSpot = (id) => update({ spots: spots.filter(s => s.id !== id) })

  // La foto va a datos/adjuntos/<idPágina>/
  const handlePhoto = async (file) => {
    if (!file) return
    try {
      const stored = await storeFile(file, activeId)
      update({ photo: { ...stored, name: file.name } })
    } catch (e) {
      notify(trf("Could not save the photo: {error}", { error: e.message }), { type: 'error' })
    }
  }

  return (
    <div className="tlc">
      <div className="tlc-conditions">
        <div className="tlc-field">
          <label>{tr("Eluent")}</label>
          <input value={data.eluent || ''} placeholder={tr("e.g. hexane/AcOEt 4:1")}
            onChange={e => update({ eluent: e.target.value })} />
        </div>
        <div className="tlc-field">
          <label>{tr("Stain")}</label>
          <input value={data.developer || ''} placeholder={tr("e.g. KMnO₄, UV 254 nm")}
            onChange={e => update({ developer: e.target.value })} />
        </div>
        <div className="tlc-field">
          <label>{tr("Plate")}</label>
          <select value={data.plate || tr("silica")} onChange={e => update({ plate: e.target.value })}>
            {[tr("silica"), tr("alumina"), 'RP-18', 'NH₂'].map(p => <option key={p}>{p}</option>)}
          </select>
        </div>
      </div>

      <div className="tlc-spots-section">
        <div className="tlc-section-label">{tr("SPOTS")}</div>
        {spots.length > 0 && (
          <table className="hplc-peak-table">
            <thead>
              <tr><th>{tr("Compound")}</th><th>Rf</th><th>{_('Color')}</th><th>{tr("Observations")}</th><th style={{ width: 28 }} /></tr>
            </thead>
            <tbody>
              {spots.map(s => (
                <tr key={s.id}>
                  <td><input className="hplc-cell" value={s.compound} onChange={e => setSpot(s.id, { compound: e.target.value })} placeholder={tr("SM / product")} /></td>
                  <td><input className="hplc-cell" value={s.rf} onChange={e => setSpot(s.id, { rf: e.target.value })} placeholder="0.35" style={{ width: 60 }} /></td>
                  <td><input className="hplc-cell" value={s.color} onChange={e => setSpot(s.id, { color: e.target.value })} placeholder={tr("purple")} /></td>
                  <td><input className="hplc-cell" value={s.notes} onChange={e => setSpot(s.id, { notes: e.target.value })} placeholder="…" /></td>
                  <td className="hplc-peak-action">
                    <button className="hplc-icon-btn danger" onClick={() => removeSpot(s.id)}><Trash2 size={11} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <button className="hplc-mini-btn" style={{ marginTop: 6 }} onClick={addSpot}><Plus size={11} /> {_('Add spot')}</button>
      </div>

      <div className="tlc-photo-section">
        <div className="tlc-section-label">{tr("TLC PHOTO")}</div>
        {data.photo ? (
          <div className="tlc-photo-wrapper">
            <img src={data.photo.dataUrl} alt="TLC" className="tlc-photo" />
            <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
              <button className="hplc-mini-btn" onClick={() => photoRef.current?.click()}>
                <Upload size={11} /> {tr("Replace")}
              </button>
              <button className="hplc-mini-btn" onClick={() => update({ photo: null })}>
                <Trash2 size={11} /> {tr("Remove")}
              </button>
            </div>
          </div>
        ) : (
          <button className="hplc-upload-btn" onClick={() => photoRef.current?.click()}>
            <Upload size={13} /> {tr("Upload photo")}
          </button>
        )}
        <input ref={photoRef} type="file" style={{ display: 'none' }} accept=".jpg,.jpeg,.png,.webp"
          onChange={e => { handlePhoto(e.target.files[0]); e.target.value = '' }} />
      </div>
    </div>
  )
}
