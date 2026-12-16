import { useState } from 'react'
import { useApp } from '../store/AppContext.jsx'
import '../styles/scalecalculator.css'
import { confirmDialog } from '../lib/ui'
import { tr } from '../i18n.js'

function computeMmol(row) {
  const mw = parseFloat(row.mw), amt = parseFloat(row.amount)
  if (!Number.isFinite(amt)) return null
  if (row.unit === 'mmol') return amt
  if (!Number.isFinite(mw) || mw <= 0) return null
  if (row.unit === 'mg') return amt / mw
  if (row.unit === 'g')  return (amt * 1000) / mw
  const d = parseFloat(row.density)
  if (!Number.isFinite(d) || d <= 0) return null
  if (row.unit === 'mL') return (amt * d * 1000) / mw
  if (row.unit === 'µL') return (amt * d) / mw
  return null
}

function scaleAmount(row, newMmol) {
  const mw = parseFloat(row.mw)
  const d  = parseFloat(row.density)
  if (!Number.isFinite(mw) || mw <= 0) return null
  switch (row.unit) {
    case 'mg':   return (newMmol * mw).toFixed(2)
    case 'g':    return (newMmol * mw / 1000).toFixed(4)
    case 'mL':
      if (!Number.isFinite(d) || d <= 0) return null
      return ((newMmol * mw) / (d * 1000)).toFixed(3)
    case 'µL':
      if (!Number.isFinite(d) || d <= 0) return null
      return ((newMmol * mw) / (d * 1000) * 1000).toFixed(2)
    case 'mmol': return newMmol.toFixed(4)
    default:     return null
  }
}

function fmt3(n) {
  if (n === null || !Number.isFinite(n)) return '—'
  return n.toFixed(3)
}

export default function ScaleCalculator({ onClose }) {
  const { activeId, getTabs, updateTab } = useApp()
  const [scaleMmol, setScaleMmol] = useState('')

  const rxnTabs = activeId ? getTabs(activeId, -1) : []
  const tableTab = rxnTabs.find(t => t.type === 'reaction-data' || t.type === 'table')

  if (!tableTab) {
    return (
      <div className="scalecalc-modal">
        <div className="scalecalc-overlay" onClick={onClose} />
        <div className="scalecalc-box">
          <div className="scalecalc-header">
            <span className="scalecalc-title">{tr("Scale calculator")}</span>
            <button className="scalecalc-close" onClick={onClose}>×</button>
          </div>
          <div className="scalecalc-empty">
            {tr("There is no \"Reaction data\" tab on the active page.")}<br />
            {tr("Select the whole reaction (arrow) and add that tab first.")}
          </div>
        </div>
      </div>
    )
  }

  const rows    = tableTab.data?.rows || []
  const mmols   = rows.map(computeMmol)
  const limIdx  = rows.findIndex(r => r.isLimiting)
  const limMmol = limIdx >= 0 ? mmols[limIdx] : null

  const scaleMmolNum = parseFloat(scaleMmol)
  const hasScale = Number.isFinite(scaleMmolNum) && scaleMmolNum > 0 && limMmol > 0

  const getScaledMmol = (i) => {
    if (!hasScale) return null
    const orig = mmols[i]
    if (orig === null) return null
    return scaleMmolNum * (orig / limMmol)
  }

  const applyScale = async () => {
    const ok = await confirmDialog({ title: tr("Apply scale"), message: tr("Overwrite the original amounts with the scaled values?"), confirmLabel: tr("Overwrite") })
    if (!ok) return
    const newRows = rows.map((row, i) => {
      const newMmol = getScaledMmol(i)
      if (newMmol === null) return row
      const scaled = scaleAmount(row, newMmol)
      if (scaled === null) return row
      return { ...row, amount: scaled }
    })
    updateTab(activeId, -1, tableTab.id, { data: { ...tableTab.data, rows: newRows } })
    onClose()
  }

  const copyAsNew = () => {
    const newRows = rows.map((row, i) => {
      const newMmol = getScaledMmol(i)
      if (newMmol === null) return { ...row, name: `${row.name} (${tr('scaled')})` }
      const scaled = scaleAmount(row, newMmol)
      return { ...row, name: `${row.name} (${tr('scaled')})`, amount: scaled ?? row.amount }
    })
    const allRows = [...rows, ...newRows]
    updateTab(activeId, -1, tableTab.id, { data: { ...tableTab.data, rows: allRows } })
    onClose()
  }

  return (
    <div className="scalecalc-modal">
      <div className="scalecalc-overlay" onClick={onClose} />
      <div className="scalecalc-box">
        <div className="scalecalc-header">
          <span className="scalecalc-title">{tr("Scale calculator")}</span>
          <button className="scalecalc-close" onClick={onClose}>×</button>
        </div>

        <div className="scalecalc-body">
          <div className="scalecalc-scale-row">
            <label>{tr("Scale (mmol of the limiting reagent):")}</label>
            <input
              type="number"
              className="scalecalc-mmol-input"
              value={scaleMmol}
              onChange={e => setScaleMmol(e.target.value)}
              placeholder={`${tr("e.g.")} 0.5`}
              autoFocus
              min="0"
              step="0.01"
            />
            {limMmol !== null && (
              <span className="scalecalc-orig-label">
                {tr("Original:")} {fmt3(limMmol)} mmol
                {hasScale && ` → ×${(scaleMmolNum / limMmol).toFixed(2)}`}
              </span>
            )}
          </div>

          <div className="scalecalc-table-wrap">
            <table className="scalecalc-table">
              <thead>
                <tr>
                  <th>{tr("Compound")}</th>
                  <th>{tr("Role")}</th>
                  <th>{tr('MW (g/mol)')}</th>
                  <th>{tr("Orig. amount")}</th>
                  <th>{tr("Unit")}</th>
                  <th>{tr("orig. mmol")}</th>
                  <th>Equiv.</th>
                  <th className="scaled-col">{tr("scaled mmol")}</th>
                  <th className="scaled-col">{tr("Scaled amount")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => {
                  const origMmol  = mmols[i]
                  const equiv     = (origMmol !== null && limMmol > 0) ? origMmol / limMmol : null
                  const newMmol   = getScaledMmol(i)
                  const newAmount = newMmol !== null ? scaleAmount(row, newMmol) : null
                  return (
                    <tr key={row.id}>
                      <td>{row.name || '—'}</td>
                      <td>{row.role || '—'}</td>
                      <td>{row.mw || '—'}</td>
                      <td>{row.amount || '—'}</td>
                      <td>{row.unit}</td>
                      <td>{fmt3(origMmol)}</td>
                      <td>{equiv !== null ? equiv.toFixed(2) : '—'}</td>
                      <td className="scaled-val">{newMmol !== null ? fmt3(newMmol) : <span className="no-data">—</span>}</td>
                      <td className="scaled-val">
                        {newAmount !== null
                          ? `${newAmount} ${row.unit}`
                          : <span className="no-data">—</span>
                        }
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="scalecalc-footer">
          <button className="scalecalc-btn" onClick={onClose}>{tr("Cancel")}</button>
          <button className="scalecalc-btn" onClick={copyAsNew} disabled={!hasScale}>
            {tr("Copy as a new entry")}
          </button>
          <button className="scalecalc-btn primary" onClick={applyScale} disabled={!hasScale}>
            {tr("Apply scale")}
          </button>
        </div>
      </div>
    </div>
  )
}
