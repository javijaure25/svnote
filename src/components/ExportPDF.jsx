import { useState, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { useApp } from '../store/AppContext.jsx'
import { parseCanvas, fragmentToSVG } from '../lib/chemistry.js'
import { getRuns, runLabel, runProcedure } from '../lib/runs'
import { closedLabel } from '../lib/closeRun'
import { useT } from '../store/useT'
import { fill, numText, dateText } from '../i18n.js'
import { ROLE_LABELS, CHAR_LABELS, runReport } from '../lib/pageReport'
import '../styles/exportpdf.css'

function findPage(pages, id) {
  for (const p of pages) {
    if (p.id === id) return p
    const found = findPage(p.children, id)
    if (found) return found
  }
  return null
}

const RXN_TYPES = ['reaction-data', 'table']

/**
 * Vista previa del PDF de la reacción abierta.
 * Cada ejecución sale con SU tabla, SUS condiciones y SU procedimiento: nunca se mezclan.
 * El procedimiento general y las notas de la página salen aparte, con su nombre.
 */
export default function ExportPDF({ onClose }) {
  const _ = useT()
  const { pages, activeId, getCanvas, getTabs } = useApp()

  const page       = activeId ? findPage(pages, activeId) : null
  const molfile    = activeId ? getCanvas(activeId) : ''
  const { isReaction, fragments, nReactants = 0 } = useMemo(() => parseCanvas(molfile), [molfile])

  const reactants  = isReaction ? fragments.slice(0, nReactants) : fragments
  const products   = isReaction ? fragments.slice(nReactants) : []

  const rxnTabs    = activeId ? getTabs(activeId, -1) : []
  const tableTab   = rxnTabs.find(t => RXN_TYPES.includes(t.type) && (t.data?.runs || t.data?.entries || t.data?.rows))
  const procData   = rxnTabs.find(t => t.type === 'procedure')?.data
  const generalProcedure = String(procData?.text || '').trim()
  const notesText  = rxnTabs.filter(t => t.type === 'notes').map(t => String(t.data?.text || '').trim()).filter(Boolean).join('\n\n')

  const runs = tableTab ? getRuns(tableTab.data) : []
  // Qué ejecuciones van al PDF: todas o una
  const [only, setOnly] = useState('all')
  const shown = runs
    .map((run, i) => ({ run, i, rep: runReport(run, i), procedure: runProcedure(procData, run) }))
    .filter(x => only === 'all' || x.run.id === only)

  const charEntries = isReaction
    ? products.map(frag => ({
        frag,
        tab: getTabs(activeId, frag.idx).find(t => t.type === 'characterization')
      })).filter(e => e.tab)
    : []

  // Fechas con el mes en letra y en el idioma de la app («11 Dec 2026» / «11 dic 2026»)
  const today = dateText(new Date())

  const doc = (
    <div className="pdf-document">
      <div className="pdfd-header">
        <div className="pdfd-title">{page?.title || _("Untitled")}</div>
      </div>

      {fragments.length > 0 && (
        <section className="pdfd-section">
          <div className="pdfd-section-title">{_("Reaction scheme")}</div>
          <div className="pdfd-scheme">
            {reactants.map((frag, i) => (
              <span key={`r${frag.idx}`} className="pdfd-scheme-group">
                <span className="pdfd-frag-svg" dangerouslySetInnerHTML={{ __html: fragmentToSVG(frag, 150, 110) }} />
                {i < reactants.length - 1 && <span className="pdfd-plus">+</span>}
              </span>
            ))}
            {isReaction && (
              <>
                <span className="pdfd-arrow">→</span>
                {products.map((frag, i) => (
                  <span key={`p${frag.idx}`} className="pdfd-scheme-group">
                    <span className="pdfd-frag-svg" dangerouslySetInnerHTML={{ __html: fragmentToSVG(frag, 150, 110) }} />
                    {i < products.length - 1 && <span className="pdfd-plus">+</span>}
                  </span>
                ))}
              </>
            )}
          </div>
        </section>
      )}

      {shown.map(({ run, i, rep, procedure }) => {
        const head = [runLabel(run, i), rep.batch && rep.batch !== runLabel(run, i) ? rep.batch : '', rep.fecha ? dateText(rep.fecha) : '',
          rep.rendimiento !== null ? `${_('yield')} ${numText(rep.rendimiento.toFixed(0))} %` : ''].filter(Boolean).join(' · ')
        const extraCols = run.tabla?.extraCols || []
        const rows = run.tabla?.rows || []
        return (
          <section key={run.id || `run-${i}`} className="pdfd-section pdfd-run" data-run-id={run.id}>
            <div className="pdfd-section-title">{head}</div>

            {rep.condiciones.length > 0 && (
              <div className="pdfd-conditions">
                <div className="pdfd-subtitle">{_("Conditions")}</div>
                <div className="pdfd-char-grid">
                  {rep.condiciones.map((c, k) => (
                    <div key={`${c.key}-${k}`} className="pdfd-char-item">
                      <span className="pdfd-char-label">{_(c.label)}:</span>
                      <span className="pdfd-char-value">{c.value}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {rep.filas.length > 0 && (
              <>
                <div className="pdfd-subtitle">{_("Reagents table")}</div>
                <table className="pdfd-table">
                  <thead>
                    <tr>
                      <th>{_("Compound")}</th>
                      <th>{_("Role")}</th>
                      <th>{_('MW (g/mol)')}</th>
                      <th>{_("Amount")}</th>
                      <th>mmol</th>
                      <th>{_("Equiv.")}</th>
                      {extraCols.map((c, k) => <th key={c.id || `x${k}`}>{c.label}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {rep.filas.map((f, k) => (
                      <tr key={rows[k]?.id || `f${k}`}>
                        <td>{f.nombre || '—'}</td>
                        <td>{ROLE_LABELS[f.rol] ? _(ROLE_LABELS[f.rol]) : f.rol}</td>
                        <td>{numText(f.mw)}</td>
                        <td>{numText(f.cantidad)}</td>
                        <td>{numText(f.mmol) || '—'}</td>
                        <td>{numText(f.eq) || '—'}</td>
                        {extraCols.map((c, x) => <td key={c.id || `x${x}`}>{rows[k]?.extra?.[c.id] || ''}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}

            {procedure && (
              <>
                <div className="pdfd-subtitle">{_("Procedure")}</div>
                <div className="pdfd-notes">{procedure}</div>
              </>
            )}

            {run.cierre && (
              <div className="pdfd-signature">
                {closedLabel(run.cierre, _, fill, dateText)}
                <div className="pdfd-signature-hash">SHA-256 {run.cierre.hash}</div>
              </div>
            )}
          </section>
        )
      })}

      {generalProcedure && (
        <section className="pdfd-section">
          <div className="pdfd-section-title">{runs.length ? _("General procedure (not tied to a run)") : _("Procedure")}</div>
          <div className="pdfd-notes">{generalProcedure}</div>
        </section>
      )}

      {notesText && (
        <section className="pdfd-section">
          <div className="pdfd-section-title">{_("Notes")}</div>
          <div className="pdfd-notes">{notesText}</div>
        </section>
      )}

      {charEntries.map(({ frag, tab: charTab }) => {
        const charData   = charTab.data || {}
        const fields     = charData.fields || {}
        const extraFields = charData.extraFields || []
        const allFields  = [
          { key: 'rf', label: 'Rf',         value: fields.rf },
          { key: 'hrms_calc', label: _('HRMS calc.'), value: fields.hrms_calc },
          { key: 'hrms_found', label: _('HRMS found'), value: fields.hrms_found },
          ...extraFields.map((f, k) => ({ key: f.id || `e${k}`, label: (f.optKey !== 'other' && CHAR_LABELS[f.optKey]) ? _(CHAR_LABELS[f.optKey]) : f.label, value: f.value }))
        ].filter(f => f.value)
        if (allFields.length === 0) return null
        return (
          <section key={`char-${frag.idx}`} className="pdfd-section">
            <div className="pdfd-section-title">{_("Characterization —")} {frag.label}</div>
            <div className="pdfd-char-grid">
              {allFields.map(f => (
                <div key={f.key} className="pdfd-char-item">
                  <span className="pdfd-char-label">{f.label}:</span>
                  <span className="pdfd-char-value">{f.value}</span>
                </div>
              ))}
            </div>
          </section>
        )
      })}

      <div className="pdfd-footer">
        <span>{_("Exported on")} {today}</span>
        <span>SVNote</span>
      </div>
    </div>
  )

  return createPortal(
    <div className="pdf-portal">
      <div className="pdf-modal-overlay" onClick={onClose} />
      <div className="pdf-modal">
        <div className="pdf-modal-header">
          <span className="pdf-modal-title">{_("PDF preview")}</span>
          <div className="pdf-modal-actions">
            {runs.length > 1 && (
              <select className="pdf-run-select" value={only} onChange={e => setOnly(e.target.value)} aria-label={_("Runs")}>
                <option value="all">{_("All runs")}</option>
                {runs.map((r, i) => <option key={r.id || i} value={r.id}>{runLabel(r, i)}</option>)}
              </select>
            )}
            <button className="pdf-btn-print" onClick={() => window.print()}>
              {_("Print / Save PDF")}
            </button>
            <button className="pdf-btn-cancel" onClick={onClose}>{_("Cancel")}</button>
          </div>
        </div>
        <div className="pdf-modal-body">{doc}</div>
      </div>
    </div>,
    document.body
  )
}
