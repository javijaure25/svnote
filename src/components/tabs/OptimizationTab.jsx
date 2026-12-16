import { useEffect, useMemo, useState } from 'react'
import { Plus, X, ArrowUpRight, ListChecks } from 'lucide-react'
import { useApp } from '../../store/AppContext.jsx'
import { buildOptTable, normalizeOptData } from '../../lib/optimization'
import { ensureRunsData } from '../../lib/runs'
import OptSourceDialog from '../optimization/OptSourceDialog.jsx'
import OptChart from '../optimization/OptChart.jsx'
import '../../styles/optimization.css'
import { tr, trf, decSep } from '../../i18n.js'

const fmtCell = (col, v) => {
  if (v === null || v === undefined || v === '') return '—'
  if (col.type === 'num' && Number.isFinite(Number(v))) return String(Math.round(Number(v) * 100) / 100).replace('.', decSep())
  return String(v)
}
const pct = (y) => (Number.isFinite(y) ? `${Math.round(y)} %` : '—')
const newId = () => `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`

/**
 * Optimización a la carta: tabla enlazada a las ejecuciones elegidas, solo con
 * las variables que cambian (o todas), mejor rendimiento marcado y filas manuales.
 */
export default function OptimizationTab({ tab, onChange }) {
  const { activeId, pages, getTabsForFrag, openPage, selectFragment, setActiveTab, updateTab, isTabsReady, ensureTabsLoaded } = useApp()
  const d = useMemo(() => normalizeOptData(tab.data, activeId), [tab.data, activeId])
  const [picker, setPicker] = useState(false)
  const scratch = d.source === 'scratch'

  // Se cargan las pestañas de las reacciones enlazadas aunque no se hayan abierto
  const linkedPages = [...new Set([d.pageId || activeId, ...(d.refs || []).map(r => r.pageId)].filter(Boolean))].join('|')
  useEffect(() => { ensureTabsLoaded(linkedPages.split('|')) }, [linkedPages, ensureTabsLoaded])

  // Enlazado: se recalcula en cada render con los datos actuales de las ejecuciones
  const table = buildOptTable(d, { pageId: activeId, pages, getTabsForFrag, isTabsReady })
  const visibleCols = table.columns.filter(c => (scratch ? c.manual : (d.showAll ? table.rows.some(r => String(r.values[c.key] ?? '').trim()) || c.manual : table.varying.has(c.key))))

  // Guardar: las pestañas antiguas pasan a version 2 conservando su JSON en legacy_backup
  const save = (patch) => {
    const base = d.legacy
      ? { version: 2, source: 'this', refs: [], allRuns: true, pageId: activeId, manualRows: d.manualRows, manualColumns: d.manualColumns, showEe: !!d.showEe, showAll: false, xKey: null, legacy_backup: tab.data }
      : { ...d }
    delete base.legacy
    onChange({ ...base, ...patch })
  }

  const goToRun = (row) => {
    const rxTab = (getTabsForFrag(row.pageId, -1) || []).find(t => t.type === 'reaction-data' || t.type === 'table')
    if (row.pageId !== activeId) openPage(row.pageId)
    selectFragment(row.pageId, -1)
    if (rxTab) {
      updateTab(row.pageId, -1, rxTab.id, { data: { ...ensureRunsData(rxTab.data), activeRunId: row.runId } })
      setActiveTab(row.pageId, -1, rxTab.id)
    }
  }

  const addManual = () => save({ manualRows: [...(d.manualRows || []), { id: newId(), label: scratch ? String((d.manualRows || []).length + 1) : tr("manual"), values: {}, yield: '' }] })
  const setManual = (id, patch) => save({ manualRows: d.manualRows.map(m => (m.id === id ? { ...m, ...patch } : m)) })
  const setManualValue = (id, key, value) => save({ manualRows: d.manualRows.map(m => (m.id === id ? { ...m, values: { ...(m.values || {}), [key]: value } } : m)) })
  const removeManual = (id) => save({ manualRows: d.manualRows.filter(m => m.id !== id) })
  const [newCol, setNewCol] = useState('')
  const addColumn = () => {
    const label = newCol.trim()
    if (!label) return
    save({ manualColumns: [...(d.manualColumns || []), { key: `c-${newId()}`, label }] })
    setNewCol('')
  }
  const removeColumn = (key) => save({ manualColumns: d.manualColumns.filter(c => c.key !== key) })

  const pickerInitial = {
    source: d.source === 'multi' ? 'multi' : 'this',
    refs: d.allRuns ? table.rows.filter(r => !r.manual).map(r => ({ pageId: r.pageId, runId: r.runId })) : (d.refs || []),
  }

  const runRows = table.rows.filter(r => !r.manual)
  // Columna «ee (%)»: si se elige el mejor por ee, si la pestaña antigua la tenía o si alguna fila tiene ee.
  // La ee de una ejecución se guarda en esta pestaña (eeByRef); no cambia la ejecución.
  const showEe = d.bestBy === 'ee' || !!d.showEe || table.rows.some(r => Number.isFinite(r.ee))
  const gone = runRows.filter(r => r.missing)
  const removeGone = () => {
    const goneKeys = new Set(gone.map(r => r.key))
    save({ refs: (d.refs || []).filter(ref => !goneKeys.has(`${ref.pageId}:${ref.runId}`)) })
  }
  return (
    <div className="opt-root opt2">
      <div className="opt2-bar">
        <span className="opt2-source">
          {scratch ? tr('From scratch') : d.source === 'multi' ? tr('Runs from several reactions') : tr("Runs of this reaction")}
          {!scratch && ` · ${trf(runRows.length === 1 ? '{n} run' : '{n} runs', { n: runRows.length })}`}
          {d.legacy && ` · ${tr('(previous tab: all the runs)')}`}
        </span>
        <span className="opt2-spacer" />
        <label className="opt2-check" title={tr("Which row is marked with ★ (and in dark green in the chart)")}>
          {tr("Best by")}
          <select className="opt2-select" value={d.bestBy === 'ee' ? 'ee' : 'yield'} onChange={e => save({ bestBy: e.target.value, ...(e.target.value === 'ee' ? { showEe: true } : {}) })}>
            <option value="yield">{tr("yield")}</option>
            <option value="ee">ee</option>
          </select>
        </label>
        {!scratch && (
          <label className="opt2-check">
            <input type="checkbox" checked={!!d.showAll} onChange={e => save({ showAll: e.target.checked })} /> {tr("Show all")}
          </label>
        )}
        {!scratch && (
          <button className="opt2-btn" onClick={() => setPicker(true)}><ListChecks size={14} /> {tr("Add or remove runs")}</button>
        )}
        <button className="opt2-btn" onClick={addManual}><Plus size={14} /> {scratch ? tr('Row') : tr('Manual row')}</button>
      </div>

      {/* Ejecuciones enlazadas que ya no existen (borradas, o de una pestaña recuperada) */}
      {gone.length > 0 && (
        <div className="opt2-gone-banner" role="status">
          {gone.length === 1 ? tr("1 linked run no longer exists") : trf("{n} linked runs no longer exist", { n: gone.length })} {tr("(the run or its reaction was deleted).")}
          <button className="opt2-btn" onClick={removeGone}>{tr("Remove them from the table")}</button>
          <button className="opt2-btn" onClick={() => setPicker(true)}>{tr("Choose others")}</button>
        </div>
      )}

      {(scratch || (d.manualColumns || []).length > 0) && (
        <div className="opt2-cols">
          <span className="opt2-muted">{tr("Variables:")}</span>
          {(d.manualColumns || []).map(c => (
            <span key={c.key} className="opt2-col-chip">{c.label}<button onClick={() => removeColumn(c.key)} aria-label={trf("Remove the column {name}", { name: c.label })}><X size={11} /></button></span>
          ))}
          <input className="opt2-col-input" value={newCol} onChange={e => setNewCol(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') addColumn() }} placeholder={tr("+ variable (Enter)")} />
        </div>
      )}

      {!scratch && !d.showAll && runRows.length > 1 && visibleCols.filter(c => !c.manual).length === 0 && (
        <p className="opt2-muted">{tr("The chosen runs do not differ in any variable. Tick «Show all» to see them.")}</p>
      )}

      {/* Gráfica: eje X = la variable que cambia (la primera, si hay varias) */}
      {visibleCols.length > 0 && table.rows.some(r => Number.isFinite(r.yield)) && (
        <OptChart
          table={table}
          columns={visibleCols}
          xKey={visibleCols.some(c => c.key === d.xKey) ? d.xKey : visibleCols[0].key}
          onXKey={(xKey) => save({ xKey })}
        />
      )}

      <div className="opt-table-scroll">
        <table className="opt-table opt2-table">
          <thead>
            <tr>
              <th className="opt-th">Batch</th>
              {table.multi && <th className="opt-th">{tr("Reaction")}</th>}
              {visibleCols.map(c => <th key={c.key} className="opt-th">{c.label}</th>)}
              <th className="opt-th opt-th-yield">{tr("Yield")}</th>
              {showEe && <th className="opt-th opt-th-yield">ee (%)</th>}
              <th className="opt-th opt-th-del" />
            </tr>
          </thead>
          <tbody>
            {table.rows.map(r => {
              const isBest = table.bestKeys.has(r.key) // con empate, todos los empatados
              return (
                <tr key={r.key} className={`opt-tr${isBest ? ' opt2-best' : ''}${r.missing ? ' opt2-gone' : ''}`}>
                  <td className="opt-td mono">
                    {r.manual
                      ? <span className="opt2-manual-cell">
                          <input className="opt-cell" value={d.manualRows.find(m => m.id === r.id)?.label || ''} onChange={e => setManual(r.id, { label: e.target.value })} aria-label={tr("Row name")} />
                          {!scratch && <span className="opt2-manual-tag">{tr("manual")}</span>}
                        </span>
                      : <>{isBest && '★ '}{r.label}</>}
                    {r.manual && isBest && ' ★'}
                  </td>
                  {table.multi && <td className="opt-td opt2-rx">{r.reaction}</td>}
                  {visibleCols.map(c => (
                    <td key={c.key} className="opt-td">
                      {r.manual
                        ? <input className="opt-cell" value={d.manualRows.find(m => m.id === r.id)?.values?.[c.key] ?? ''} onChange={e => setManualValue(r.id, c.key, e.target.value)} placeholder="—" />
                        : fmtCell(c, r.values[c.key])}
                    </td>
                  ))}
                  <td className="opt-td opt-td-yield mono">
                    {r.manual
                      ? <input className="opt-cell opt-cell-yield" inputMode="decimal" value={d.manualRows.find(m => m.id === r.id)?.yield ?? ''} onChange={e => setManual(r.id, { yield: e.target.value })} placeholder="—" aria-label={tr("Yield (%)")} />
                      : pct(r.yield)}
                  </td>
                  {showEe && (
                    <td className="opt-td opt-td-yield mono">
                      {r.missing ? '—' : (
                        <input className="opt-cell opt-cell-yield" inputMode="decimal" placeholder="—" aria-label="ee (%)"
                          value={r.manual ? (d.manualRows.find(m => m.id === r.id)?.ee ?? '') : (d.eeByRef?.[r.key] ?? '')}
                          onChange={e => (r.manual ? setManual(r.id, { ee: e.target.value }) : save({ eeByRef: { ...(d.eeByRef || {}), [r.key]: e.target.value } }))} />
                      )}
                    </td>
                  )}
                  <td className="opt-td opt-td-del">
                    {r.manual
                      ? <button className="opt-del-btn" onClick={() => removeManual(r.id)} aria-label={tr("Remove the row")}><X size={11} /></button>
                      : !r.missing && !r.pending && <button className="opt2-go" onClick={() => goToRun(r)} title={tr("Go to the run")}><ArrowUpRight size={13} /> {tr("go")}</button>}
                  </td>
                </tr>
              )
            })}
            {table.rows.length === 0 && (
              <tr><td colSpan={visibleCols.length + (showEe ? 4 : 3)} className="opt-empty">
                {scratch ? tr("Add variables above and rows with «+ Row».") : tr("No runs chosen: click «Add or remove runs».")}
              </td></tr>
            )}
          </tbody>
        </table>
      </div>

      {picker && (
        <OptSourceDialog
          pageId={activeId}
          initial={pickerInitial}
          onClose={() => setPicker(false)}
          onCreate={({ source, refs }) => { setPicker(false); save({ source, refs, allRuns: false }) }}
        />
      )}
    </div>
  )
}
