import { useState, useMemo, useEffect } from 'react'
import { useApp } from '../store/AppContext.jsx'
import { getRunEntries } from '../lib/runs'
import { Folder, FlaskConical, ArrowRight } from 'lucide-react'
import '../styles/projectview.css'
import { useT } from '../store/useT'
import { tr, trf } from '../i18n.js'
import { statusLabel } from '../lib/status'
import { ancestorsOf, isFolderNode } from '../lib/tree.js'
import { parseCanvas, fragmentToSVG } from '../lib/chemistry'

function findPage(pages, id) {
  for (const p of pages) {
    if (p.id === id) return p
    const found = findPage(p.children, id)
    if (found) return found
  }
  return null
}

// Colores de cada estado. El TEXTO sale de i18n (statusLabel), nunca de aquí.
const STATUS_META = {
  'draft':       { bg: '#f1f3f5', color: '#495057' },
  'in-progress': { bg: '#fff3bf', color: '#6d5700' },
  'complete':    { bg: '#d3f9d8', color: '#2b8a3e' },
  'failed':      { bg: '#ffe3e3', color: '#c92a2a' },
}

const YIELD_COLORS = {
  'complete':    '#2b8a3e',
  'in-progress': '#c07800',
  'failed':      '#c92a2a',
  'draft':       '#868e96',
}

// Filtros: «todas» y los cuatro estados (por su código)
const FILTER_OPTIONS = ['all', 'complete', 'in-progress', 'draft', 'failed']

function computeMmol(row) {
  const mw = parseFloat(row.mw), amt = parseFloat(row.amount)
  if (!Number.isFinite(amt)) return null
  if (row.unit === 'mmol') return amt
  if (!Number.isFinite(mw) || mw <= 0) return null
  if (row.unit === 'mg') return amt / mw
  if (row.unit === 'g') return (amt * 1000) / mw
  const d = parseFloat(row.density)
  if (!Number.isFinite(d) || d <= 0) return null
  if (row.unit === 'mL') return (amt * d * 1000) / mw
  if (row.unit === 'µL') return (amt * d) / mw
  return null
}

function getChildYield(childId, getTabsForFrag) {
  const tabs = getTabsForFrag(childId, -1) || []
  const tableTab = tabs.find(t => t.type === 'reaction-data' || t.type === 'table')
  if (!tableTab) return null
  const entries = getRunEntries(tableTab.data)
  let best = null
  for (const entry of entries) {
    const rows = entry.rows || []
    const limRow = rows.find(r => r.isLimiting)
    const limMmol = limRow ? computeMmol(limRow) : null
    if (!limMmol) continue
    const prodRow = rows.find(r => r.role === 'producto' && r.obtained)
    if (!prodRow) continue
    const mw = parseFloat(prodRow.mw), amt = parseFloat(prodRow.obtained)
    if (!Number.isFinite(amt)) continue
    let obtMmol = null
    if (prodRow.obtainedUnit === 'mmol') obtMmol = amt
    else if (Number.isFinite(mw) && mw > 0) {
      if (prodRow.obtainedUnit === 'mg') obtMmol = amt / mw
      if (prodRow.obtainedUnit === 'g') obtMmol = (amt * 1000) / mw
    }
    if (obtMmol !== null) {
      const y = (obtMmol / limMmol) * 100
      if (best === null || y > best) best = y
    }
  }
  return best
}

function getChildConditions(childId, getTabsForFrag) {
  const tabs = getTabsForFrag(childId, -1) || []
  const tableTab = tabs.find(t => t.type === 'reaction-data' || t.type === 'table')
  if (!tableTab) return null
  const entries = getRunEntries(tableTab.data)
  for (const entry of entries) {
    const c = entry.conditions || {}
    if (c.temp || c.time) return c
  }
  return null
}

export default function ProjectView({ projectId }) {
  const _ = useT()
  const { pages, openPage, openProject, getPageStatus, getBatchId, getPageTags, getTabsForFrag, getCanvasSvg, getCanvas, preloadAllPages } = useApp()
  const [filter, setFilter] = useState('all')
  // Los dibujos y datos de las reacciones de la carpeta (miniatura y rendimiento)
  useEffect(() => { preloadAllPages?.() }, [preloadAllPages])

  const project = findPage(pages, projectId)

  // Las estadísticas cuentan también las reacciones de las subcarpetas
  const allReactions = useMemo(() => {
    const out = []
    const walk = (n) => (n.children || []).forEach(c => { if (isFolderNode(c)) walk(c); else out.push(c) })
    if (project) walk(project)
    return out
  }, [project])

  const childStats = useMemo(() => {
    if (!project) return {}
    const map = {}
    for (const child of allReactions) {
      map[child.id] = {
        yieldPct: getChildYield(child.id, getTabsForFrag),
        conditions: getChildConditions(child.id, getTabsForFrag),
      }
    }
    return map
  }, [project, allReactions, getTabsForFrag])

  if (!project) {
    return <div className="pv-empty">{_('Project not found.')}</div>
  }

  // Las subcarpetas aparte. Las estadísticas, de TODAS las reacciones
  // de dentro (también las de las subcarpetas); las tarjetas, las de esta carpeta
  const subfolders = project.children.filter(isFolderNode)
  const children = project.children.filter(c => !isFolderNode(c))
  const crumbs = ancestorsOf(pages, projectId) || []
  const countIn = (n) => (n.children || []).reduce((k, c) => k + (isFolderNode(c) ? countIn(c) : 1), 0)
  const statuses = allReactions.map(c => getPageStatus(c.id))
  const completedCount = statuses.filter(s => s === 'complete').length
  const yields = allReactions.map(c => childStats[c.id]?.yieldPct).filter(y => y !== null && y !== undefined)
  const bestYield = yields.length > 0 ? Math.max(...yields) : null
  const avgYield = yields.length > 0 ? yields.reduce((a, b) => a + b, 0) / yields.length : null

  const filteredChildren = filter === 'all'
    ? children
    : children.filter(c => getPageStatus(c.id) === filter)

  const projectStatus = getPageStatus(projectId)
  const projectBatchId = getBatchId(projectId)
  const projectTags = getPageTags(projectId)
  const psm = STATUS_META[projectStatus]

  return (
    <div className="pv-root">
      {/* Ruta completa: Proyectos › … › esta carpeta */}
      <nav className="cv-crumbs pv-crumbs" aria-label={_('Breadcrumb')}>
        <span>{_('Projects')}</span>
        {crumbs.map(f => (
          <span key={f.id} className="cv-crumb">
            <span aria-hidden="true">›</span>
            <button className="cv-crumb-btn" title={f.title} onClick={() => openProject(f.id)}>{f.title || _('Untitled')}</button>
          </span>
        ))}
        <span aria-hidden="true">›</span>
        <span className="cv-crumb-current" title={project.title}>{project.title || _('Untitled')}</span>
      </nav>

      {/* Header */}
      <div className="pv-header">
        <div className="pv-header-icon"><Folder size={30} /></div>
        <div className="pv-header-body">
          <h1 className="pv-title" title={project.title}>{project.title || _('Untitled')}</h1>
          <div className="pv-header-meta">
            {projectBatchId && <span className="pv-badge pv-badge-batch">{projectBatchId}</span>}
            {psm && projectStatus !== 'draft' && (
              <span className="pv-badge" data-status={projectStatus} style={{ background: psm.bg, color: psm.color }}>{statusLabel(projectStatus)}</span>
            )}
            {projectTags.map(tag => (
              <span key={tag} className="pv-badge pv-badge-tag">{tag}</span>
            ))}
          </div>
        </div>
      </div>

      {/* Subcarpetas */}
      {subfolders.length > 0 && (
        <section className="pv-subfolders">
          <div className="pv-subfolders-title">{_('Subfolders')}</div>
          <div className="pv-subfolder-list">
            {subfolders.map(f => {
              const n = countIn(f)
              const nSub = f.children.filter(isFolderNode).length
              return (
                <button key={f.id} className="pv-subfolder" onClick={() => openProject(f.id)} title={f.title}>
                  <Folder size={16} />
                  <span className="pv-subfolder-name">{f.title || _('Untitled')}</span>
                  <span className="pv-subfolder-meta">
                    {[nSub ? trf(nSub === 1 ? '{n} subfolder' : '{n} subfolders', { n: nSub }) : '', trf(n === 1 ? '{n} reaction' : '{n} reactions', { n })].filter(Boolean).join(' · ')}
                  </span>
                </button>
              )
            })}
          </div>
        </section>
      )}

      {/* Stats row */}
      <div className="pv-stat-row">
        <div className="pv-stat-card">
          <div className="pv-stat-label">{_('Reactions')}</div>
          <div className="pv-stat-val">{allReactions.length}</div>
        </div>
        <div className="pv-stat-card">
          <div className="pv-stat-label">{_('Completed')}</div>
          <div className={`pv-stat-val${completedCount > 0 ? ' green' : ''}`}>{completedCount}</div>
        </div>
        <div className="pv-stat-card">
          <div className="pv-stat-label">{_('Best yield')}</div>
          <div className={`pv-stat-val${bestYield !== null ? ' green' : ''}`}>
            {bestYield !== null ? `${bestYield.toFixed(0)}%` : '—'}
          </div>
        </div>
        <div className="pv-stat-card">
          <div className="pv-stat-label">{_('Avg yield')}</div>
          <div className={`pv-stat-val${avgYield !== null ? ' green' : ''}`}>
            {avgYield !== null ? `${avgYield.toFixed(0)}%` : '—'}
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="pv-filters">
        {FILTER_OPTIONS.map(f => (
          <button
            key={f}
            className={`pv-filter-btn${filter === f ? ' active' : ''}`}
            data-status={f}
            onClick={() => setFilter(f)}
          >
            {f === 'all' ? _('All') : statusLabel(f)}
          </button>
        ))}
        <span className="pv-filter-count">{trf(filteredChildren.length === 1 ? '{n} reaction' : '{n} reactions', { n: filteredChildren.length })}</span>
      </div>

      {/* Grid */}
      {filteredChildren.length === 0 ? (
        <div className="pv-empty-state">
          {children.length === 0
            ? (subfolders.length ? _('No reactions yet.') : _('This folder is empty. Use «⋯» in the sidebar to add a subfolder or a reaction.'))
            : _('No reactions match the selected filter.')}
        </div>
      ) : (
        <div className="pv-grid">
          {filteredChildren.map(child => (
            <ReactionCard
              key={child.id}
              page={child}
              stats={childStats[child.id] || {}}
              onOpen={openPage}
              getStatus={getPageStatus}
              getBatchId={getBatchId}
              getPageTags={getPageTags}
              getCanvasSvg={getCanvasSvg}
              getCanvas={getCanvas}
            />
          ))}
        </div>
      )}
    </div>
  )
}

// Miniatura a partir del esquema cuando no hay imagen guardada
function schemeThumb(molfile) {
  if (!molfile) return ''
  try {
    const { fragments, isReaction, nReactants = 0 } = parseCanvas(molfile)
    if (!fragments.length) return ''
    const svg = (f) => `<span class="pv-thumb-mol">${fragmentToSVG(f, 90, 70)}</span>`
    if (!isReaction) return fragments.map(svg).join('')
    const r = fragments.slice(0, nReactants).map(svg).join('<span class="pv-thumb-op">+</span>')
    const p = fragments.slice(nReactants).map(svg).join('<span class="pv-thumb-op">+</span>')
    return `${r}<span class="pv-thumb-op">→</span>${p}`
  } catch { return '' }
}

function ReactionCard({ page, stats, onOpen, getStatus, getBatchId, getPageTags, getCanvasSvg, getCanvas }) {
  const status = getStatus(page.id)
  const batchId = getBatchId(page.id)
  const tags = getPageTags(page.id)
  const sm = STATUS_META[status] || STATUS_META['draft']
  const molfile = getCanvas ? getCanvas(page.id) : ''
  const savedSvg = getCanvasSvg ? getCanvasSvg(page.id) : ''
  const svg = useMemo(() => savedSvg || schemeThumb(molfile), [savedSvg, molfile])
  const { yieldPct, conditions } = stats
  const yieldColor = YIELD_COLORS[status] || '#868e96'

  const condLabel = (() => {
    if (!conditions) return '—'
    const parts = []
    if (conditions.temp) parts.push(`${conditions.temp} °C`)
    if (conditions.time) parts.push(`${conditions.time} h`)
    return parts.length > 0 ? parts.join(' · ') : '—'
  })()

  return (
    <div className="pv-card" onClick={() => onOpen(page.id)}>
      {/* SVG area */}
      <div className="pv-card-svg">
        {svg
          ? <div className="pv-card-svg-inner" dangerouslySetInnerHTML={{ __html: svg }} />
          : <FlaskConical size={28} style={{ opacity: 0.25, color: 'var(--text-muted)' }} />
        }
      </div>

      {/* Title */}
      <div className="pv-card-title">{page.title || tr('Untitled')}</div>

      {/* Batch + badges */}
      {batchId && <div className="pv-card-batch">{batchId}</div>}
      {(status !== 'draft' || tags.length > 0) && (
        <div className="pv-card-badges">
          {status !== 'draft' && (
            <span className="pv-card-badge" data-status={status} style={{ background: sm.bg, color: sm.color }}>{statusLabel(status)}</span>
          )}
          {tags.map(tag => (
            <span key={tag} className="pv-card-tag">{tag}</span>
          ))}
        </div>
      )}

      {/* Yield */}
      {yieldPct !== null && yieldPct !== undefined && (
        <div className="pv-card-yield-wrap">
          <div className="pv-card-yield" style={{ color: yieldColor }}>{yieldPct.toFixed(0)}%</div>
          <div className="pv-card-yield-label">{tr('yield')}</div>
        </div>
      )}

      {/* Footer: conditions + arrow */}
      <div className="pv-card-footer">
        <span>{condLabel}</span>
        <ArrowRight size={12} style={{ flexShrink: 0, color: 'var(--accent)' }} />
      </div>
    </div>
  )
}
