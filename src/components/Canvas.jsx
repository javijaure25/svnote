import { useState, useMemo, useEffect } from 'react'
import { ancestorsOf } from '../lib/tree.js'
import { useApp } from '../store/AppContext.jsx'
import ChemViewer from './ChemViewer.jsx'
import ChemEditor from './LazyChemEditor.jsx'
import { parseFragments } from '../lib/chemistry'
import { X, Check, FilePlus, Trash2, Sparkles, Copy, Link2, History, Lock } from 'lucide-react'
import UseAsBaseDialog from './UseAsBaseDialog.jsx'
import HistoryDialog from './HistoryDialog.jsx'
import { CommentCount } from './CommentsSection.jsx'
import { fill, tr, trf, decSep } from '../i18n.js'
import RowMenu from './RowMenu.jsx'
import { IconChevronDown, IconPencil, IconMore } from './MockIcons.jsx'
import { useFragmentNames } from './useFragmentNames'
import { computeMmol, getEntryStats } from '../lib/reactionStats'
import { getActiveRun, runToEntry, getRuns, getBestRun, ensureRunsData, repeatActiveRun, autoTagsFor, runsByDate } from '../lib/runs'
import Popover from './ui/Popover.jsx'
import { STATUS_OPTIONS, statusInfo as getStatusInfo } from '../lib/status'
import '../styles/canvas.css'
import '../styles/chemviewer.css'
import '../styles/editor.css'
import '../styles/badges.css'
import '../styles/tags.css'
import { useT } from '../store/useT'

function findPage(pages, id) {
  for (const p of pages) {
    if (p.id === id) return p
    const found = findPage(p.children, id)
    if (found) return found
  }
  return null
}

function BatchEditor({ initial, onSave, onCancel }) {
  const [value, setValue] = useState(initial)
  return (
    <form className="batch-editor" onSubmit={(e) => { e.preventDefault(); onSave(value) }}>
      <label className="ui-field-label" htmlFor="batch-input">Batch ID</label>
      <input
        id="batch-input"
        className="ui-input mono"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="SV-001"
        autoFocus
      />
      <div className="batch-editor-actions">
        <button type="button" className="ui-btn" onClick={onCancel}>{tr("Cancel")}</button>
        <button type="submit" className="ui-btn ui-btn-primary" disabled={!value.trim()}>{tr("Save")}</button>
      </div>
    </form>
  )
}

export default function Canvas() {
  const _ = useT()
  const {
    activeId, pages, renamePage,
    getCanvas, setCanvas,
    getCanvasSvg,
    getSelectedFragIndex, selectFragment,
    assignBatchId, setBatchId, getBatchId, takeRunBatch,
    setPageStatus, getPageStatus,
    addTag, removeTag, getPageTags, getAllTags,
    getTabsForFrag, addPage, requestDeletePage, openProject,
    updateTab, setActiveTab,
    getBasedOn, user, isGuest, openLabPage, openPage, personName,
    readOnly = false,
  } = useApp()
  const [useAsBase, setUseAsBase] = useState(false)
  const [showHistory, setShowHistory] = useState(false)

  const [tagInput, setTagInput] = useState('')
  const [tagAc, setTagAc] = useState([])
  const [editing, setEditing] = useState(false)

  // «Editar estructura» desde la paleta de comandos
  useEffect(() => {
    if (readOnly) return
    const open = () => setEditing(true)
    window.addEventListener('open-ketcher', open)
    return () => window.removeEventListener('open-ketcher', open)
  }, [readOnly])

  // Popovers de estado y batch (elemento ancla; null = cerrado)
  const [statusAnchor, setStatusAnchor] = useState(null)
  const [batchAnchor, setBatchAnchor] = useState(null)

  const molfile = activeId ? getCanvas(activeId) : ''
  const ketcherSvg = activeId ? getCanvasSvg(activeId) : ''
  const fragments = useMemo(() => parseFragments(molfile), [molfile])
  const fragNames = useFragmentNames(activeId, fragments)
  const [pageMenu, setPageMenu] = useState(null)   // ancla del «⋯» de la página

  if (!activeId) return <div className="canvas-empty">{_('No page open')}</div>
  const page = findPage(pages, activeId)
  if (!page) return <div className="canvas-empty">{_('Page not found')}</div>

  const selectedIdx = getSelectedFragIndex(activeId)
  const batchId = getBatchId(activeId)
  const status = getPageStatus(activeId)
  const pageTags = getPageTags(activeId)
  const statusInfo = getStatusInfo(status)

  const handleTagInput = (val) => {
    setTagInput(val)
    if (val.trim().length >= 1) {
      const q = val.trim().toLowerCase()
      const suggestions = getAllTags().filter(({ tag }) => tag.includes(q) && !pageTags.includes(tag))
      setTagAc(suggestions.slice(0, 6))
    } else {
      setTagAc([])
    }
  }

  const confirmTag = (tag) => {
    const t = (tag || tagInput).trim().toLowerCase()
    if (t) addTag(activeId, t)
    setTagInput('')
    setTagAc([])
  }

  const handleTagKeyDown = (e) => {
    if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); confirmTag() }
    if (e.key === 'Escape') { setTagInput(''); setTagAc([]) }
  }

  // Proyecto (raíz) de la página, para las migas
  // Todas las carpetas por encima, de la raíz hacia abajo
  const crumbs = ancestorsOf(pages, activeId) || []

  // Datos del esquema: catalizador/ligando encima de la flecha; base, disolvente, T y t
  // debajo; rendimiento del producto. Salen de la ejecución activa de «Datos de reacción».
  const rxnTab = (getTabsForFrag(activeId, -1) || []).find(t => t.type === 'reaction-data')
  // Ejecución que se está viendo en «Datos de reacción» (o la primera)
  const activeRxnRun = rxnTab?.data ? getActiveRun(rxnTab.data) : null
  const entry0 = activeRxnRun ? runToEntry(activeRxnRun) : null
  const rxnRows = entry0?.rows || []
  const rxnCond = entry0?.conditions || {}
  const rxnStats = entry0 ? getEntryStats(entry0) : null

  // Ejecuciones (chips de batch de la cabecera) y etiquetas automáticas
  const headerRuns = rxnTab?.data ? getRuns(rxnTab.data) : []
  const bestHeaderRun = headerRuns.length > 1 ? getBestRun(headerRuns) : null
  // Chips de la cabecera ordenados por fecha (las que no tienen fecha, en su sitio de siempre)
  const sortedHeaderRuns = runsByDate(headerRuns)
  const autoTags = rxnTab?.data ? autoTagsFor(rxnTab.data).filter(t => !pageTags.includes(t)) : []
  const saveRxnData = (fn) => {
    if (!rxnTab) return
    updateTab(activeId, -1, rxnTab.id, { data: fn(ensureRunsData(rxnTab.data, batchId || '')) })
  }
  // Abre «Datos de reacción» abajo y baja hasta ella
  const showRxnTab = () => {
    selectFragment(activeId, -1)
    setActiveTab(activeId, -1, rxnTab.id)
    setTimeout(() => document.querySelector('.panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60)
  }
  const openRun = (runId) => {
    saveRxnData(d => ({ ...d, activeRunId: runId }))
    showRxnTab()
  }
  const repeatFromHeader = async () => {
    const used = headerRuns.map(r => r.batch).filter(Boolean)
    const batch = await takeRunBatch(activeId, used)
    saveRxnData(d => repeatActiveRun(d, { batch, pageBatch: batchId || '' }))
    showRxnTab()
  }
  const dismissAutoTag = (t) => saveRxnData(d => ({ ...d, autoTagsOff: [...new Set([...(d.autoTagsOff || []), t])] }))
  const runChipLabel = (r, i) => r.nombre || r.batch || (i === 0 ? batchId : '') || trf("Run {n}", { n: i + 1 })
  const pct = (y) => `${Math.round(y)} %`
  const limMmol = rxnStats?.scaleMmol
  const es = (n) => String(Number(n.toFixed(n < 1 ? 1 : 0))).replace('.', decSep())
  const arrow = {
    above: rxnRows.filter(r => ['catalizador', 'ligando'].includes(r.role) && r.name).map(r => {
      const m = computeMmol(r)
      return limMmol && m ? `${r.name} (${es((m / limMmol) * 100)} mol%)` : r.name
    }).join(', '),
    below: [
      ...rxnRows.filter(r => ['base', 'disolvente', 'acido', 'aditivo'].includes(r.role) && r.name).map(r => r.name),
      rxnCond.temp && `${rxnCond.temp} °C`,
      rxnCond.time && `${rxnCond.time} h`,
    ].filter(Boolean).join(', '),
  }

  const toggleAnchor = (setter) => (e) => { const el = e.currentTarget; setter(a => a ? null : el) }

  const handleSave = (newMolfile, newKetcherSvg) => {
    setCanvas(activeId, newMolfile, newKetcherSvg || '')
    const newFragments = parseFragments(newMolfile)
    if (selectedIdx !== null && selectedIdx >= newFragments.length) {
      selectFragment(activeId, null)
    }
    setEditing(false)
  }

  return (
    <>
      <div className="canvas">
        {/* Migas: Proyectos › Proyecto › Página */}
        <nav className="cv-crumbs" aria-label={tr("Breadcrumb")}>
          <span>{tr("Projects")}</span>
          {crumbs.map(f => (
            <span key={f.id} className="cv-crumb">
              <span aria-hidden="true">›</span>
              {readOnly
                ? <span className="cv-crumb-text" title={f.title}>{f.title || tr("Untitled")}</span>
                : <button className="cv-crumb-btn" title={f.title} onClick={() => openProject(f.id)}>{f.title || tr("Untitled")}</button>}
            </span>
          ))}
          <span aria-hidden="true">›</span>
          <span className="cv-crumb-current" title={page.title}>{page.title || tr("Untitled")}</span>
        </nav>

        {/* Título (editable) y, al lado, cuántos comentarios tiene */}
        <div className="cv-title-row">
        <input
          className="cv-title"
          type="text"
          dir="ltr"
          value={page.title || ''}
          onChange={(e) => renamePage(activeId, e.target.value)}
          readOnly={readOnly}
          placeholder={tr("Untitled")}
          title={page.title || ""}
          aria-label={tr("Page title")}
        />
        <CommentCount pageId={activeId} />
        </div>

        {/* Píldoras: estado, batch · Editar estructura · ⋯ */}
        <div className="cv-badges">
          <button
            className={`cv-status cv-status--${status}`}
            onClick={readOnly ? undefined : toggleAnchor(setStatusAnchor)}
            title={readOnly ? undefined : tr("Change status")}
            aria-haspopup={readOnly ? undefined : 'listbox'}
          >
            <span className="cv-status-dot" aria-hidden="true" />
            {statusInfo.label}
            {!readOnly && <IconChevronDown size={14} />}
          </button>
          {headerRuns.length > 0 ? (
            <span className="cv-runs" role="group" aria-label={tr("Runs")}>
              {sortedHeaderRuns.map(({ run: r, index: i }) => {
                const isActive = r.id === activeRxnRun?.id
                return (
                  <button
                    key={r.id}
                    className={`cv-batch cv-run${isActive ? ' active' : ''}`}
                    onClick={() => openRun(r.id)}
                    title={`${tr('Open this run in Reaction data')}${Number.isFinite(r.rendimiento) ? ` · ${pct(r.rendimiento)}` : ''}`}
                    aria-pressed={isActive}
                  >
                    {r.cierre && <Lock size={10} aria-label={_('closed')} style={{ marginRight: 3, verticalAlign: -1 }} />}
                    {runChipLabel(r, i)}{bestHeaderRun?.id === r.id ? ' ★' : ''}
                  </button>
                )
              })}
              {!readOnly && <button className="cv-batch cv-run-add" onClick={repeatFromHeader} title={tr("Repeat reaction (new run)")} aria-label={tr("Repeat reaction")}>+</button>}
              <span className="cv-runs-summary">
                {headerRuns.length} {headerRuns.length === 1 ? tr("run") : tr("runs")}
                {bestHeaderRun && Number.isFinite(bestHeaderRun.rendimiento) ? ` · ${trf('best {pct}', { pct: pct(bestHeaderRun.rendimiento) })}` : ''}
              </span>
            </span>
          ) : batchId && readOnly ? (
            <span className="cv-batch">{batchId}</span>
          ) : readOnly ? null : batchId ? (
            <button className="cv-batch" onClick={toggleAnchor(setBatchAnchor)} title={tr("Edit batch ID")} aria-haspopup="dialog">
              {batchId}
              <IconPencil size={12} />
            </button>
          ) : (
            <button className="cv-batch cv-batch--empty" onClick={() => assignBatchId(activeId)} title={tr("Assign the next automatic batch ID")}>
              + Batch ID
            </button>
          )}
          <span className="cv-spacer" />
          {!readOnly && (
            <button className="cv-edit-btn" onClick={() => setEditing(true)}>
              <IconPencil size={15} /> {tr("Edit structure")}
            </button>
          )}
          {!readOnly && (
            <button
              className="cv-more-btn"
              onClick={(e) => { const el = e.currentTarget; setPageMenu(m => (m ? null : el)) }}
              aria-label={tr("More page options")}
              aria-haspopup="menu"
            >
              <IconMore size={16} />
            </button>
          )}
        </div>
        {pageMenu && (
          <RowMenu
            anchorEl={pageMenu}
            onClose={() => setPageMenu(null)}
            items={[
              { label: tr("New subpage"), icon: FilePlus, onClick: () => addPage(activeId) },
              ...(!isGuest ? [{ label: _('Use as base…'), icon: Copy, onClick: () => setUseAsBase(true) }] : []),
              { label: _('History'), icon: History, onClick: () => setShowHistory(true) },
              ...(batchId && headerRuns.length > 0 ? [{ label: trf("Edit the page batch ({batch})…", { batch: batchId }), onClick: () => setBatchAnchor(pageMenu) }] : []),
              { sep: true },
              { label: tr("Move to the Trash…"), icon: Trash2, danger: true, onClick: () => requestDeletePage(activeId) },
            ]}
          />
        )}

        {showHistory && <HistoryDialog pageId={activeId} canRestore={!isGuest} onClose={() => setShowHistory(false)} />}
        {useAsBase && (
          <UseAsBaseDialog
            source={{ id: activeId, title: page.title, batch: batchId, authorName: user?.full_name || user?.email || '' }}
            onClose={() => setUseAsBase(false)}
          />
        )}

        {/* «Basada en SV-012 de Marta», con enlace a la original */}
        {getBasedOn(activeId) && (() => {
          const b = getBasedOn(activeId)
          const own = b.autor === user?.id
          return (
            <button
              className="cv-based-on"
              onClick={() => (own ? openPage(b.id) : openLabPage(b.id))}
              title={b.titulo || ''}
            >
              <Link2 size={12} aria-hidden="true" />
              {fill(_('Based on {batch} by {name}'), { batch: b.batch || b.titulo || '—', name: personName(b.autor) || b.nombre || '' })}
            </button>
          )
        })()}

        {/* Etiquetas */}
        <div className="cv-tags">
          {pageTags.map(t => (
            <span key={t} className="cv-tag">
              {t}
              {!readOnly && (
                <button className="cv-tag-x" onClick={() => removeTag(activeId, t)} aria-label={trf('Remove tag {tag}', { tag: t })}>
                  <X size={12} />
                </button>
              )}
            </span>
          ))}
          {autoTags.map(t => (
            <span key={`auto-${t}`} className="cv-tag cv-tag--auto" title={tr("Automatic tag (comes from Reaction data)")}>
              <Sparkles size={11} className="cv-tag-auto-icon" aria-label={tr("Automatic")} />
              {t}
              {!readOnly && (
                <button className="cv-tag-x" onClick={() => dismissAutoTag(t)} aria-label={trf("Remove automatic tag {tag}", { tag: t })}>
                  <X size={12} />
                </button>
              )}
            </span>
          ))}
          {!readOnly && <div className="tag-input-wrapper">
            <input
              className="cv-tag-input"
              placeholder={tr("+ tag")}
              aria-label={tr("Add tag")}
              value={tagInput}
              onChange={e => handleTagInput(e.target.value)}
              onKeyDown={handleTagKeyDown}
              onBlur={() => setTimeout(() => setTagAc([]), 150)}
            />
            {tagAc.length > 0 && (
              <div className="tag-autocomplete">
                {tagAc.map(({ tag, count }) => (
                  <button key={tag} className="tag-ac-item" onMouseDown={() => confirmTag(tag)}>
                    <span>{tag}</span>
                    <span className="tag-ac-count">{count}</span>
                  </button>
                ))}
              </div>
            )}
          </div>}
        </div>

        {/* Esquema de reacción */}
        <ChemViewer
          molfile={molfile}
          ketcherSvg={ketcherSvg}
          selectedIndex={selectedIdx}
          onSelectFragment={(idx) => selectFragment(activeId, idx)}
          onEdit={readOnly ? null : () => setEditing(true)}
          names={fragNames}
          arrow={arrow}
          productYield={rxnStats?.yieldPct ?? null}
        />
      </div>

      {statusAnchor && (
        <Popover anchorEl={statusAnchor} onClose={() => setStatusAnchor(null)} width={200}>
          <div className="ui-popover-title">{tr("Status")}</div>
          {STATUS_OPTIONS.map(o => (
            <button
              key={o.value}
              className={`ui-popover-item${o.value === status ? ' active' : ''}`}
              onClick={() => { setPageStatus(activeId, o.value); setStatusAnchor(null) }}
            >
              <span className="status-dot" style={{ background: o.color }} />
              <span style={{ flex: 1 }}>{o.label}</span>
              {o.value === status && <Check size={14} />}
            </button>
          ))}
        </Popover>
      )}

      {batchAnchor && (
        <Popover anchorEl={batchAnchor} onClose={() => setBatchAnchor(null)} width={260}>
          <BatchEditor
            initial={batchId || ''}
            onSave={(v) => { if (v.trim()) setBatchId(activeId, v.trim()); setBatchAnchor(null) }}
            onCancel={() => setBatchAnchor(null)}
          />
        </Popover>
      )}

      {editing && (
        <ChemEditor
          initialMolfile={molfile}
          onSave={handleSave}
          onClose={() => setEditing(false)}
        />
      )}
    </>
  )
}