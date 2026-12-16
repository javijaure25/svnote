import { useEffect, useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, Search } from 'lucide-react'
import Dialog from '../ui/Dialog.jsx'
import { useApp } from '../../store/AppContext.jsx'
import { reactionsWithRuns, runSummary } from '../../lib/optimization'
import { fmtFecha } from '../../lib/runs'
import '../../styles/optimization.css'
import { tr, trf } from '../../i18n.js'

const pct = (y) => (Number.isFinite(y) ? `${Math.round(y)} %` : '— %')
const refKey = (r) => `${r.pageId}:${r.runId}`

function RunRow({ rx, run, picked, toggle }) {
  const k = refKey({ pageId: rx.pageId, runId: run.id })
  return (
    <label className="opt-src-run">
      <input type="checkbox" checked={picked.has(k)} onChange={() => toggle(k)} />
      <span className="opt-src-batch mono">{run.nombre || run.batch || tr("Run")}</span>
      <span className="opt-src-date">{fmtFecha(run.fecha)}</span>
      <span className="opt-src-yield mono">{pct(run.rendimiento)}</span>
      <span className="opt-src-cond" title={runSummary(run)}>{runSummary(run) || '—'}</span>
    </label>
  )
}

/**
 * «¿De dónde saco los datos?». Al crear la pestaña Optimización o con
 * «Añadir o quitar ejecuciones».
 *   initial: { source, refs } para editar una existente
 *   onCreate({ source, refs, columns? })
 */
export default function OptSourceDialog({ pageId, initial = null, onClose, onCreate }) {
  const { pages, getTabsForFrag, preloadAllPages } = useApp()
  const [source, setSource] = useState(initial?.source || 'this')
  const [picked, setPicked] = useState(() => new Set((initial?.refs || []).map(refKey)))
  const [q, setQ] = useState('')
  const [closed, setClosed] = useState(() => new Set())
  const [cols, setCols] = useState(tr("Ligand, Base, T (°C)"))

  // Para «varias reacciones» hacen falta las pestañas de todas las páginas
  useEffect(() => { if (source === 'multi') preloadAllPages() }, [source, preloadAllPages])

  const reactions = useMemo(() => reactionsWithRuns(pages, getTabsForFrag), [pages, getTabsForFrag])
  const here = reactions.find(r => r.pageId === pageId)

  // Al abrir en «esta reacción» sin nada elegido: todas sus ejecuciones marcadas
  const [seeded, setSeeded] = useState(false)
  if (!seeded && here && !initial) {
    setSeeded(true)
    setPicked(new Set(here.runs.map(r => refKey({ pageId, runId: r.id }))))
  }

  const toggle = (k) => setPicked(s => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n })
  const setMany = (keys, on) => setPicked(s => { const n = new Set(s); keys.forEach(k => (on ? n.add(k) : n.delete(k))); return n })

  const ql = q.trim().toLowerCase()
  const filtered = reactions
    .map(rx => ({ ...rx, runs: rx.runs.filter(r => !ql || `${rx.project} ${rx.title} ${r.batch} ${r.nombre || ''} ${runSummary(r)}`.toLowerCase().includes(ql)) }))
    .filter(rx => rx.runs.length)
  const byProject = filtered.reduce((m, rx) => { (m[rx.project] ||= []).push(rx); return m }, {})

  const chosenRefs = () => {
    const valid = source === 'this' ? (here?.runs || []).map(r => ({ pageId, runId: r.id })) : reactions.flatMap(rx => rx.runs.map(r => ({ pageId: rx.pageId, runId: r.id })))
    return valid.filter(r => picked.has(refKey(r)))
  }

  const create = () => {
    if (source === 'scratch') {
      const columns = cols.split(',').map(s => s.trim()).filter(Boolean).map((label, i) => ({ key: `c${i + 1}-${Date.now().toString(36)}`, label }))
      onCreate({ source, refs: [], columns })
      return
    }
    onCreate({ source, refs: chosenRefs() })
  }
  const count = source === 'scratch' ? null : chosenRefs().length

  return (
    <Dialog
      title={tr("Where should the data come from?")}
      labelledBy="opt-src-title"
      width={720}
      onClose={onClose}
      actions={
        <>
          <span className="opt-src-count">{count === null ? tr("Empty table") : trf("{n} run(s) chosen", { n: count, s: count === 1 ? '' : 'es', p: count === 1 ? '' : 's' })}</span>
          <button className="ui-btn" onClick={onClose}>{tr("Cancel")}</button>
          <button className="ui-btn ui-btn-primary" onClick={create} disabled={count === 0}>{initial ? tr("Save") : tr('Create')}</button>
        </>
      }
    >
      <div className="opt-src">
        <div className="opt-src-options" role="radiogroup" aria-label={tr("Data source")}>
          {[
            ['this', tr("Runs of this reaction"), tr("Choose which of its runs go into the table.")],
            ['multi', tr("Runs from several reactions"), tr("Mix runs from different reactions (project → reaction → run).")],
            ['scratch', tr("Start from scratch"), tr("Empty table: you define the variables (columns) and the rows.")],
          ].map(([k, label, desc]) => (
            <label key={k} className={`opt-src-option${source === k ? ' active' : ''}`}>
              <input type="radio" name="opt-src" checked={source === k} onChange={() => setSource(k)} />
              <span><b>{label}</b><small>{desc}</small></span>
            </label>
          ))}
        </div>

        {source === 'this' && (
          <div className="opt-src-panel">
            {!here?.runs.length
              ? <p className="opt-src-empty">{tr("This reaction has no runs in «Reaction data» yet.")}</p>
              : (
                <>
                  <div className="opt-src-head">
                    <button className="opt-src-link" onClick={() => setMany(here.runs.map(r => refKey({ pageId, runId: r.id })), true)}>{tr("All")}</button>
                    <button className="opt-src-link" onClick={() => setMany(here.runs.map(r => refKey({ pageId, runId: r.id })), false)}>{tr("None")}</button>
                  </div>
                  {here.runs.map(run => <RunRow key={run.id} rx={here} run={run} picked={picked} toggle={toggle} />)}
                </>
              )}
          </div>
        )}

        {source === 'multi' && (
          <div className="opt-src-panel">
            <label className="opt-src-search">
              <Search size={14} />
              <input value={q} onChange={e => setQ(e.target.value)} placeholder={tr("Search by project, reaction, batch or conditions")} autoFocus />
            </label>
            {!Object.keys(byProject).length && <p className="opt-src-empty">{reactions.length ? tr("Nothing matches the search.") : tr("Loading reactions… (or there are no runs yet)")}</p>}
            {Object.entries(byProject).map(([project, rxs]) => {
              const open = !closed.has(project)
              return (
                <div key={project} className="opt-src-project">
                  <button className="opt-src-tw" onClick={() => setClosed(s => { const n = new Set(s); if (n.has(project)) n.delete(project); else n.add(project); return n })}>
                    {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />} <b>{project}</b>
                  </button>
                  {open && rxs.map(rx => {
                    const keys = rx.runs.map(r => refKey({ pageId: rx.pageId, runId: r.id }))
                    const all = keys.every(k => picked.has(k))
                    return (
                      <div key={rx.pageId} className="opt-src-reaction">
                        <label className="opt-src-rx">
                          <input type="checkbox" checked={all} onChange={() => setMany(keys, !all)} />
                          {rx.title}{rx.pageId === pageId ? ` (${tr('this one')})` : ''}
                        </label>
                        {rx.runs.map(run => <RunRow key={run.id} rx={rx} run={run} picked={picked} toggle={toggle} />)}
                      </div>
                    )
                  })}
                </div>
              )
            })}
          </div>
        )}

        {source === 'scratch' && (
          <div className="opt-src-panel">
            <label className="opt-src-cols">
              <span>{tr("Variables (columns), separated by commas")}</span>
              <input value={cols} onChange={e => setCols(e.target.value)} placeholder={tr("Ligand, Base, T (°C)")} />
              <small>{tr("The yield is always added. Then you can add or remove columns and rows in the table.")}</small>
            </label>
          </div>
        )}
      </div>
    </Dialog>
  )
}
