import { useRef, useMemo } from 'react'
import { Upload, Download } from 'lucide-react'
import { parseCIF } from '../../lib/cifParser.js'
import '../../styles/xray.css'
import { useT } from '../../store/useT'
import { useApp } from '../../store/AppContext.jsx'
import { storeFile, downloadAttachment } from '../../lib/attachments'
import { notify } from '../../lib/ui'
import { tr, trf } from '../../i18n.js'

function calcVolume(a, b, c, alpha, beta, gamma) {
  const r = Math.PI / 180
  const cA = Math.cos(parseFloat(alpha) * r)
  const cB = Math.cos(parseFloat(beta)  * r)
  const cG = Math.cos(parseFloat(gamma) * r)
  const v = parseFloat(a) * parseFloat(b) * parseFloat(c) *
    Math.sqrt(Math.max(0, 1 - cA * cA - cB * cB - cG * cG + 2 * cA * cB * cG))
  return Number.isFinite(v) && v > 0 ? v.toFixed(2) : ''
}

function Field({ label, value, onChange, placeholder, readOnly }) {
  const _ = useT()
  return (
    <div className="xray-field">
      <label>{_(label)}</label>
      <input
        value={value || ''}
        placeholder={placeholder || ''}
        readOnly={readOnly}
        onChange={e => onChange && onChange(e.target.value)}
        className={readOnly ? 'xray-input-readonly' : ''}
      />
    </div>
  )
}

export default function XRayTab({ tab, onChange }) {
  const { activeId } = useApp()
  const _ = useT()
  const fileRef = useRef(null)
  const data = tab.data || {}
  const update = (patch) => onChange({ ...data, ...patch })

  const V = useMemo(() =>
    calcVolume(data.a, data.b, data.c, data.alpha, data.beta, data.gamma)
  , [data.a, data.b, data.c, data.alpha, data.beta, data.gamma])

  const handleCif = (file) => {
    if (!file) return
    const reader = new FileReader()
    reader.onload = async (e) => {
      const text = e.target.result
      const parsed = parseCIF(text)
      // El .cif va a datos/adjuntos/<idPágina>/ (si falla, se queda en el JSON en base64)
      let stored = { dataUrl: 'data:chemical/x-cif;base64,' + btoa(unescape(encodeURIComponent(text))) }
      try { stored = await storeFile(file, activeId) } catch (err) { notify(trf("Could not save the .cif: {error}", { error: err.message }), { type: 'error' }) }
      update({
        filename:      file.name,
        dataUrl:       stored.dataUrl,
        ...(stored.path ? { path: stored.path } : {}),
        formula:       parsed.formula       || data.formula       || '',
        weight:        parsed.weight        || data.weight        || '',
        crystal_system:parsed.crystal_system|| data.crystal_system|| '',
        space_group:   parsed.space_group   || data.space_group   || '',
        a:             parsed.a             || data.a             || '',
        b:             parsed.b             || data.b             || '',
        c:             parsed.c             || data.c             || '',
        alpha:         parsed.alpha         || data.alpha         || '',
        beta:          parsed.beta          || data.beta          || '',
        gamma:         parsed.gamma         || data.gamma         || '',
        volume:        parsed.volume        || '',
        Z:             parsed.Z             || data.Z             || '',
        temperature:   parsed.temperature   || data.temperature   || '',
        R1:            parsed.R1            || data.R1            || '',
        wR2:           parsed.wR2           || data.wR2           || '',
        color:         parsed.color         || data.color         || '',
        shape:         parsed.shape         || data.shape         || '',
      })
    }
    reader.readAsText(file)
  }

  const downloadCif = () => {
    if (!data.dataUrl) return
    downloadAttachment({ dataUrl: data.dataUrl, path: data.path, name: data.filename || 'structure.cif' })
  }

  return (
    <div className="xray">
      <div className="xray-upload-row">
        <button className="xray-upload-btn" onClick={() => fileRef.current?.click()}>
          <Upload size={13} /> {tr("Upload .cif")}
        </button>
        {data.filename && (
          <>
            <span className="xray-filename">{data.filename}</span>
            <button className="xray-icon-btn" onClick={downloadCif} title={_('Download .cif')}>
              <Download size={13} />
            </button>
          </>
        )}
        <a href="https://www.ccdc.cam.ac.uk/structures/" target="_blank" rel="noopener noreferrer"
          className="xray-ext-link">
          {tr("View in Mercury ↗")}
        </a>
        <input ref={fileRef} type="file" style={{ display: 'none' }} accept=".cif"
          onChange={e => { handleCif(e.target.files[0]); e.target.value = '' }} />
      </div>

      <div className="xray-section-label">{_('Crystal data')}</div>
      <div className="xray-grid">
        <Field label="Formula"        value={data.formula}  onChange={v => update({ formula: v })}  placeholder="C₁₀H₁₂N₂O" />
        <Field label="MW (g/mol)"     value={data.weight}   onChange={v => update({ weight: v })}   placeholder="176.21" />
        <Field label="Color/Shape"    value={data.color && data.shape ? `${data.color} ${data.shape}` : data.color || data.shape}
          onChange={v => update({ color: v })} placeholder={_('colorless block')} />
        <Field label="T (K)"          value={data.temperature} onChange={v => update({ temperature: v })} placeholder="100(2)" />
      </div>

      <div className="xray-section-label">{_('Unit cell')}</div>
      <div className="xray-grid">
        {[['a (Å)', 'a'], ['b (Å)', 'b'], ['c (Å)', 'c']].map(([l, k]) => (
          <Field key={k} label={l} value={data[k]} onChange={v => update({ [k]: v })} placeholder="—" />
        ))}
        {[['α (°)', 'alpha'], ['β (°)', 'beta'], ['γ (°)', 'gamma']].map(([l, k]) => (
          <Field key={k} label={l} value={data[k]} onChange={v => update({ [k]: v })} placeholder="90" />
        ))}
        <Field label="V (Å³)"  value={data.volume || V} onChange={v => update({ volume: v })} placeholder={tr("calculated")} />
        <div className="xray-field">
          <label>{_('Crystal system')}</label>
          <select value={data.crystal_system || ''} onChange={e => update({ crystal_system: e.target.value })}>
            <option value="">—</option>
            {['triclinic', 'monoclinic', 'orthorhombic', 'tetragonal', 'trigonal', 'hexagonal', 'cubic'].map(s => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </div>
        <Field label="Space group" value={data.space_group} onChange={v => update({ space_group: v })} placeholder="P2₁/c" />
        <Field label="Z"           value={data.Z}           onChange={v => update({ Z: v })} placeholder="4" />
      </div>

      <div className="xray-section-label">{_('Refinement')}</div>
      <div className="xray-grid">
        <Field label="R1"  value={data.R1}  onChange={v => update({ R1: v })}  placeholder="0.0352" />
        <Field label="wR2" value={data.wR2} onChange={v => update({ wR2: v })} placeholder="0.0894" />
        <Field label="GooF" value={data.GooF} onChange={v => update({ GooF: v })} placeholder="1.042" />
        <div className="xray-field">
          <label>{_('CCDC code')}</label>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <input value={data.ccdc || ''} placeholder="XXXXXX"
              onChange={e => update({ ccdc: e.target.value })}
              style={{ flex: 1, border: '1px solid var(--border)', borderRadius: 4, padding: '5px 8px', fontSize: 12 }} />
            {data.ccdc && (
              <a href={`https://www.ccdc.cam.ac.uk/structures/search/?ccdc=${data.ccdc}`}
                target="_blank" rel="noopener noreferrer" className="xray-ccdc-link">
                ↗ CCDC
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
