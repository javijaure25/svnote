import { useState, useEffect, useRef, useSyncExternalStore } from 'react'
import { MoreHorizontal } from 'lucide-react'
import FileAttachTab from './FileAttachTab.jsx'
import '../../styles/rmn.css'
import { useApp } from '../../store/AppContext.jsx'
import { useT } from '../../store/useT'
import { fill, tr, trf } from '../../i18n.js'
import { useAutoGrow } from '../useAutoGrow'
import { FIXED_NUCLEI, normalizeNmrData, nucleusOfFile, subscribeSpectrumFocus, spectrumFocusFor, clearSpectrumFocus } from '../../lib/nmrData.js'

// Sin frecuencia por defecto: la SI la toma de aquí y, si falta, lo avisa
const FREQ_HINT = { '¹H': '400', '¹³C': '101', '¹⁹F': '376', '³¹P': '162', '¹¹B': '128' }
const POPOVER_WIDTH = 260
const POPOVER_HEIGHT_ESTIMATE = 140

function placeholderFor(nucleus, freq, solvent) {
  return trf("δ 7.26 (d, J = 8.4 Hz, 2H), … — the SI adds the heading «{nucleus} NMR ({freq} MHz, {solvent})»", { nucleus, freq: freq || '…', solvent: solvent || '…' })
}

// También lee las formas antiguas (files: [...], nmrText: 'texto'), que antes no se veían
const normalizeData = normalizeNmrData

export default function RMNTab({ tab, onChange, productSmiles }) {
  const _ = useT()
  const { getCompoundData, setCompoundData } = useApp()
  const moreBtnRef = useRef(null)
  const [addPopoverOpen, setAddPopoverOpen] = useState(false)
  const [addPopoverPos, setAddPopoverPos] = useState(null)
  const [newNucleusName, setNewNucleusName] = useState('')
  const [newNucleusFreq, setNewNucleusFreq] = useState('')

  const raw = normalizeData(tab.data)
  const manualNuclei = raw.manualNuclei
  const attachments = raw.attachments
  const nmrText = raw.nmrText
  const frequencies = raw.frequencies
  const solvents = raw.solvents

  const allNuclei = manualNuclei
  const [chosenNucleus, setActiveNucleus] = useState(allNuclei[0])
  // «Abrir este espectro» desde la lista de Espectros: se enseña su núcleo y se resalta el archivo
  const focusKey = useSyncExternalStore(subscribeSpectrumFocus, () => spectrumFocusFor(tab.id))
  const focusNucleus = nucleusOfFile(tab.data, focusKey)
  const activeNucleus = focusNucleus || (allNuclei.includes(chosenNucleus) ? chosenNucleus : allNuclei[0])
  const chooseNucleus = (nuc) => { clearSpectrumFocus(tab.id); setActiveNucleus(nuc) }
  // El cuadro de texto crece con el contenido (sin scroll propio)
  const nmrTextRef = useRef(null)
  useAutoGrow(nmrTextRef, `${activeNucleus}:${(tab.data?.nmrText || {})[activeNucleus] || ''}`)

  useEffect(() => {
    if (!productSmiles || !getCompoundData) return
    getCompoundData(productSmiles).then(cd => {
      if (!cd?.nmr_data) return
      const { text, manualNuclei: cdNuclei, attachments: cdAttachments } = cd.nmr_data
      if (!text && !cdNuclei?.length && !Object.keys(cdAttachments || {}).length) return
      onChange({ ...cd.nmr_data, ...(tab.data || {}) })
    })
  }, [productSmiles]) // eslint-disable-line react-hooks/exhaustive-deps

  // Close the "add nucleus" popover on outside click — same pattern as MoleculeModal's
  // addMenuPos/manageMenuPos dropdowns (deferred listener + stopPropagation inside the popover).
  useEffect(() => {
    if (!addPopoverOpen) return
    const handler = () => setAddPopoverOpen(false)
    setTimeout(() => document.addEventListener('mousedown', handler), 0)
    return () => document.removeEventListener('mousedown', handler)
  }, [addPopoverOpen])

  const saveData = (patch) => {
    const merged = { ...raw, ...patch }
    onChange(merged)
    if (productSmiles && setCompoundData) setCompoundData(productSmiles, { nmr_data: merged })
  }

  const openAddPopover = (e) => {
    e.stopPropagation()
    const rect = moreBtnRef.current?.getBoundingClientRect()
    if (rect) {
      const pos = {}
      if (rect.left + POPOVER_WIDTH > window.innerWidth) {
        pos.right = window.innerWidth - rect.right
      } else {
        pos.left = rect.left
      }
      if (rect.bottom + POPOVER_HEIGHT_ESTIMATE > window.innerHeight) {
        pos.bottom = window.innerHeight - rect.top + 4
      } else {
        pos.top = rect.bottom + 4
      }
      setAddPopoverPos(pos)
    }
    setAddPopoverOpen(v => !v)
  }

  const confirmAddNucleus = () => {
    const name = newNucleusName.trim()
    if (!name) return
    const freq = newNucleusFreq.trim()
    const updatedNuclei = manualNuclei.includes(name) ? manualNuclei : [...manualNuclei, name]
    const updatedFreqs = freq ? { ...frequencies, [name]: freq } : frequencies
    saveData({ manualNuclei: updatedNuclei, frequencies: updatedFreqs })
    chooseNucleus(name)
    setNewNucleusName('')
    setNewNucleusFreq('')
    setAddPopoverOpen(false)
  }

  const removeNucleus = (nuc) => {
    if (FIXED_NUCLEI.includes(nuc)) return
    const updated = manualNuclei.filter(n => n !== nuc)
    saveData({ manualNuclei: updated })
    if (activeNucleus === nuc) chooseNucleus(updated[0] || '¹H')
  }

  return (
    <div className="rmn-wrapper">
      <div className="rmn-tabbar">
        {allNuclei.map(nuc => (
          <button
            key={nuc}
            className={`rmn-tab-item${activeNucleus === nuc ? ' active' : ''}`}
            onClick={() => chooseNucleus(nuc)}
          >
            {nuc}
            {activeNucleus === nuc && frequencies[nuc] && (
              <span style={{ fontSize: 11, color: 'var(--text-muted)', opacity: 0.75, marginLeft: 4 }}>
                {frequencies[nuc]} MHz
              </span>
            )}
            {!FIXED_NUCLEI.includes(nuc) && (
              <span
                className="rmn-tab-remove"
                onClick={(e) => { e.stopPropagation(); removeNucleus(nuc) }}
                title={_('Remove nucleus')}
              >
                ×
              </span>
            )}
          </button>
        ))}
        <button ref={moreBtnRef} className="rmn-tab-more" onClick={openAddPopover} title={_('Add nucleus')}>
          <MoreHorizontal size={15} />
        </button>
      </div>

      <div className="rmn-freq-row">
        <span className="rmn-freq-label">{_('Frequency')}</span>
        <input
          className="rmn-freq-input"
          value={frequencies[activeNucleus] || ''}
          onChange={e => saveData({ frequencies: { ...frequencies, [activeNucleus]: e.target.value } })}
          placeholder={FREQ_HINT[activeNucleus] ? `${_('e.g.')} ${FREQ_HINT[activeNucleus]}` : 'MHz'}
          aria-label={trf("{nucleus} frequency (MHz)", { nucleus: activeNucleus })}
        />
        <span className="rmn-freq-label">MHz</span>
        <span className="rmn-freq-label" style={{ marginLeft: 12 }}>{_('Solvent')}</span>
        <input
          className="rmn-freq-input rmn-solvent-input"
          value={solvents[activeNucleus] || ''}
          onChange={e => saveData({ solvents: { ...solvents, [activeNucleus]: e.target.value } })}
          placeholder="CDCl3"
          list="rmn-solvents"
          aria-label={trf("{nucleus} solvent", { nucleus: activeNucleus })}
        />
        <datalist id="rmn-solvents">
          {['CDCl3', 'DMSO-d6', 'CD3OD', 'C6D6', 'acetone-d6', 'CD2Cl2', 'D2O', 'CD3CN', 'THF-d8', 'toluene-d8'].map(x => <option key={x} value={x} />)}
        </datalist>
      </div>

      {/* La línea se PEGA desde MestReNova/TopSpin; SVNote no lee los archivos */}
      <div className="file-paste-label">{_('Paste the line from your program')}</div>
      <textarea
        ref={nmrTextRef}
        className="rmn-text doc-textarea file-paste"
        placeholder={placeholderFor(activeNucleus, frequencies[activeNucleus], solvents[activeNucleus])}
        value={nmrText[activeNucleus] || ''}
        onChange={e => saveData({ nmrText: { ...nmrText, [activeNucleus]: e.target.value } })}
        rows={5}
      />

      {/* Attachments for the active nucleus — stored as-is, no parsing/analysis */}
      <div className="rmn-section-label" style={{ marginTop: 8 }}>{fill(_('{nucleus} attachments'), { nucleus: activeNucleus })}</div>
      <FileAttachTab
        key={activeNucleus}
        tab={{ id: `${tab.id}-${activeNucleus}`, type: 'rmn', data: { files: attachments[activeNucleus] || [] } }}
        onChange={d => saveData({ attachments: { ...attachments, [activeNucleus]: d.files || [] } })}
        label={fill(_('{nucleus} NMR files'), { nucleus: activeNucleus })}
        highlightId={focusNucleus === activeNucleus ? focusKey : null}
        tabType="rmn"
        folders
      />

      {addPopoverOpen && addPopoverPos && (
        <div
          className="rmn-add-popover"
          style={{ position: 'fixed', zIndex: 9999, ...addPopoverPos }}
          onMouseDown={e => e.stopPropagation()}
        >
          <div className="rmn-add-popover-label">{_('New nucleus')}</div>
          <div className="rmn-add-popover-row">
            <input
              className="rmn-add-popover-input"
              autoFocus
              value={newNucleusName}
              onChange={e => setNewNucleusName(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') confirmAddNucleus() }}
              placeholder={_('Nucleus (e.g. ³¹P)')}
            />
            <input
              className="rmn-add-popover-input rmn-add-popover-input-freq"
              value={newNucleusFreq}
              onChange={e => setNewNucleusFreq(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') confirmAddNucleus() }}
              placeholder="MHz"
            />
          </div>
          <button className="rmn-add-popover-btn" onClick={confirmAddNucleus}>{tr("Add")}</button>
        </div>
      )}
    </div>
  )
}
