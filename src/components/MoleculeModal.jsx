import { useState, useEffect, useRef, useMemo } from 'react'
import { X, Trash2, ChevronLeft, ChevronRight } from 'lucide-react'
import OCL from 'openchemlib'
import { useApp } from '../store/AppContext.jsx'
import { parseCanvas } from '../lib/chemistry'
import { inferSubstituent } from '../lib/substituent'
import { canonicalSmiles } from '../lib/productIndex'
import { getRunEntries } from '../lib/runs'
import { deduceReactant } from '../lib/reactivoDeduction'
import { getIUPACName } from '../lib/pubchem'
import { nmrHasData } from '../lib/nmrData.js'
import {
  DndContext, closestCenter, PointerSensor, useSensor, useSensors
} from '@dnd-kit/core'
import { dndAccessibility, dndItemAttributes } from '../lib/dndA11y.js'
import {
  SortableContext, horizontalListSortingStrategy, useSortable, arrayMove
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import CharacterizationTab from './tabs/CharacterizationTab.jsx'
import RMNTab    from './tabs/RMNTab.jsx'
import DSCTab    from './tabs/DSCTab.jsx'
import TGATab    from './tabs/TGATab.jsx'
import XRayTab   from './tabs/XRayTab.jsx'
import IRTab     from './tabs/IRTab.jsx'
import UVVisTab  from './tabs/UVVisTab.jsx'
import HPLCTab   from './tabs/HPLCTab.jsx'
import TableTab  from './tabs/TableTab.jsx'
import '../styles/scopemodal.css'
import { confirmDialog } from '../lib/ui'
import { useT } from '../store/useT'
import { tr, numText } from '../i18n.js'

/* ─── Helpers ─── */
function getMolInfo(smiles) {
  if (!smiles) return { formula: '', mw: '' }
  try {
    const mol = OCL.Molecule.fromSmiles(smiles)
    const mf = mol.getMolecularFormula()
    return { formula: mf.formula || '', mw: mf.relativeWeight ? mf.relativeWeight.toFixed(2) : '' }
  } catch { return { formula: '', mw: '' } }
}

function getSVG(smiles, w = 280, h = 200) {
  if (!smiles) return ''
  try { return OCL.Molecule.fromSmiles(smiles).toSVG(w, h) } catch { return '' }
}

function formatACS(ref) {
  const authors = (ref.authors || []).join('; ')
  const locator = [ref.year, ref.volume, ref.pages].filter(Boolean).join(', ')
  const venue = ref.journal ? `${ref.journal}${locator ? ` ${locator}` : ''}` : locator
  const parts = [authors, ref.title, venue, ref.doi ? `DOI: ${ref.doi}` : ''].filter(Boolean)
  return parts.join('. ') + (parts.length ? '.' : '')
}

/* ─── Tab metadata ─── */
const TAB_LABELS = {
  characterization: 'Characterization',
  procedure:        'Procedure',
  nmr:              'NMR',
  hplc:             'HPLC',
  ir:               'IR',
  uvvis:            'UV-Vis',
  dsc:              'DSC',
  tga:              'TGA',
  xray:             'X-Ray',
  biblio:           'Bibliography',
  notes:            'Notes',
  reactiondata:     'Reaction data',
}
const ALL_TAB_KEYS = Object.keys(TAB_LABELS)

function hasData(v) {
  if (v === null || v === undefined || v === false) return false
  if (typeof v === 'string') return v.trim().length > 0
  if (typeof v === 'number') return true
  if (Array.isArray(v)) return v.length > 0
  if (typeof v === 'object') return Object.keys(v).length > 0
  return Boolean(v)
}

function getInitialTabs(entry) {
  const always = ['characterization']
  const optional = [
    { key: 'procedure',   data: entry.procedureData?.text },
    { key: 'nmr',         data: nmrHasData(entry.nmrData) },
    { key: 'hplc',        data: entry.hplcData },
    { key: 'ir',          data: hasData(entry.irData) },
    { key: 'uvvis',       data: hasData(entry.uvvisData) },
    { key: 'dsc',         data: hasData(entry.dscData) },
    { key: 'tga',         data: hasData(entry.tgaData) },
    { key: 'xray',        data: hasData(entry.xrayData) },
    { key: 'biblio',      data: entry.biblioData?.length || entry.biblioData?.refs?.length },
    { key: 'notes',       data: entry.notesData?.text },
    { key: 'reactiondata',data: hasData(entry.reactionData) },
  ]
  return [...always, ...optional.filter(t => t.data).map(t => t.key)]
}

/* ─── ScopeReactionData helpers ─── */
function syncProductRow(data, productSmiles) {
  if (!productSmiles || !data?.rows?.length) return data
  const cs = canonicalSmiles(productSmiles)
  if (!cs) return data
  const idx = data.rows.findIndex(r => r.role === 'producto' || r.role === 'product')
  if (idx === -1) return data
  const row = data.rows[idx]
  if (canonicalSmiles(row.smiles || '') === cs) return data
  let mw = row.mw
  try {
    const rel = OCL.Molecule.fromSmiles(productSmiles).getMolecularFormula().relativeWeight
    if (rel) mw = rel.toFixed(2)
  } catch (e) { console.error('[MoleculeModal] No se pudo calcular el peso molecular del producto:', e) }
  // name is reset on purpose: this only runs when the row's smiles is changing (e.g. an
  // inherited row still carries the PARENT entry's product name), so any existing name is
  // stale for the new structure. The resolver effect re-fetches it via getIUPACName, falling
  // back to productLabel if that fails.
  const updated = { ...row, smiles: productSmiles, mw, name: '' }
  const rows = [...data.rows]
  rows[idx] = updated
  return { ...data, rows }
}

function syncReactantRow(data, mainReactantSmiles, mainProductSmiles, productSmiles) {
  if (!mainReactantSmiles || !mainProductSmiles || !productSmiles || !data?.rows?.length) return data
  const mainReactantCs = canonicalSmiles(mainReactantSmiles)
  if (!mainReactantCs) return data
  const idx = data.rows.findIndex(r =>
    (r.role === 'reactivo' || r.role === 'reactant') && canonicalSmiles(r.smiles || '') === mainReactantCs
  )
  if (idx === -1) return data

  const result = deduceReactant(mainReactantSmiles, mainProductSmiles, productSmiles)
  if (!result.success) {
    console.warn('[ScopeReactionData] deduceReactant failed:', result.reason)
    return data
  }

  let mw = data.rows[idx].mw
  try {
    const rel = OCL.Molecule.fromSmiles(result.smiles).getMolecularFormula().relativeWeight
    if (rel) mw = rel.toFixed(2)
  } catch (e) { console.error('[MoleculeModal] No se pudo calcular el peso molecular del reactivo:', e) }
  // name left blank on purpose — resolveRowNames tries getIUPACName(smiles) first and
  // only falls back to the '(deducido)' placeholder if that fails.
  const rows = [...data.rows]
  rows[idx] = { ...rows[idx], smiles: result.smiles, mw, name: '' }
  return { ...data, rows }
}

/* ─── ScopeReactionData sub-component ─── */
function ScopeReactionData({ data, pageId, onChange, productSmiles, productLabel, mainReactantSmiles, mainProductSmiles }) {
  const _ = useT()
  const { getTabsForFrag } = useApp()
  const [showPicker, setShowPicker] = useState(!hasData(data?.rows))

  useEffect(() => {
    if (!productSmiles || !data?.rows?.length) return
    const synced = syncProductRow(data, productSmiles)
    if (synced !== data) onChange(synced)
  }, [data?.rows, productSmiles]) // eslint-disable-line

  useEffect(() => {
    if (!productSmiles || !mainReactantSmiles || !mainProductSmiles || !data?.rows?.length) return
    const synced = syncReactantRow(data, mainReactantSmiles, mainProductSmiles, productSmiles)
    if (synced !== data) onChange(synced)
  }, [data?.rows, productSmiles, mainReactantSmiles, mainProductSmiles]) // eslint-disable-line

  // Keeps the latest `data` reachable from async getIUPACName callbacks below,
  // without making those callbacks stale-close over a `data` snapshot.
  const dataRef = useRef(data)
  useEffect(() => { dataRef.current = data }, [data])
  const nameCacheRef = useRef(new Map()) // smiles -> resolved IUPAC name | null
  const nameInFlightRef = useRef(new Set())

  // For rows with smiles but no name yet, try getIUPACName(smiles) in the background;
  // only fall back to productLabel ('producto' row) / '(deducido)' ('reactivo' row)
  // once that lookup comes back null. Cached per SMILES to avoid repeat network calls.
  useEffect(() => {
    if (!data?.rows?.length) return
    data.rows.forEach(row => {
      if (row.name || !row.smiles) return
      const isProductRow = row.role === 'producto' || row.role === 'product'
      const fallback = isProductRow ? (productLabel || '') : '(deducido)'

      const applyResolved = (name) => {
        const current = dataRef.current
        const idx = current?.rows?.findIndex(r => r.id === row.id) ?? -1
        if (idx === -1) return
        const currentRow = current.rows[idx]
        if (currentRow.name || currentRow.smiles !== row.smiles) return // edited or changed meanwhile
        const resolvedName = name || fallback
        if (!resolvedName) return
        const rows = [...current.rows]
        rows[idx] = { ...currentRow, name: resolvedName }
        onChange({ ...current, rows })
      }

      if (nameCacheRef.current.has(row.smiles)) {
        applyResolved(nameCacheRef.current.get(row.smiles))
        return
      }
      if (nameInFlightRef.current.has(row.smiles)) return
      nameInFlightRef.current.add(row.smiles)
      getIUPACName(row.smiles).then(name => {
        nameCacheRef.current.set(row.smiles, name)
        nameInFlightRef.current.delete(row.smiles)
        applyResolved(name)
      })
    })
  }, [data?.rows, productLabel]) // eslint-disable-line

  const getEntries = () => {
    if (!pageId) return []
    for (let fragIdx = -1; fragIdx <= 10; fragIdx++) {
      const tabs = getTabsForFrag(pageId, fragIdx) || []
      const tableTab = tabs.find(t => t.type === 'table' || t.type === 'reaction-data')
      const runEntries = getRunEntries(tableTab?.data)
      if (runEntries.length) return runEntries
    }
    return []
  }

  const inheritFromEntry = (entry) => {
    const cloned = {
      ...entry,
      id: crypto.randomUUID(),
      rows: (entry.rows || []).map(r => {
        const base = { ...r, id: crypto.randomUUID(), obtained: '', obtainedUnit: 'mg' }
        if (r.role === 'producto' || r.role === 'product') base.name = ''
        if (r.role === 'reactivo' || r.role === 'reactant') base.name = ''
        return base
      }),
    }
    onChange(syncProductRow(cloned, productSmiles))
    setShowPicker(false)
  }

  if (showPicker) {
    const entries = getEntries()
    return (
      <div className="scope-rxn-picker">
        <div className="scope-rxn-picker-title">{tr("Choose an entry to inherit from:")}</div>
        {entries.length === 0 && (
          <div className="scope-rxn-empty">
            <span>{_('No reaction data found in parent reaction.')}</span>
            <button onClick={() => { onChange({ rows: [], extraCols: [], conditions: {} }); setShowPicker(false) }}>
              {tr("Start from scratch")}
            </button>
          </div>
        )}
        {entries.map((entry, i) => (
          <button key={i} className="scope-rxn-entry-btn" onClick={() => inheritFromEntry(entry)}>
            <span className="scope-rxn-entry-label">{entry.name || `Entry ${i + 1}`}</span>
            <span className="scope-rxn-entry-meta">
              {(entry.rows || []).filter(r => r.role === 'reactivo' || r.role === 'reactant').map(r => r.name).filter(Boolean).join(' + ')}
            </span>
          </button>
        ))}
        {entries.length > 0 && (
          <button className="scope-rxn-scratch-btn"
            onClick={() => { onChange({ rows: [], extraCols: [], conditions: {} }); setShowPicker(false) }}>
            {tr("Start from scratch instead")}
          </button>
        )}
      </div>
    )
  }

  return (
    <div className="scope-rxn-table">
      <button className="scope-rxn-re-inherit" onClick={() => setShowPicker(true)}>
        {tr("↺ Re-inherit from reaction")}
      </button>
      <TableTab
        tab={{ id: `scope-rd-${data?.id || 'new'}`, type: 'reaction-data', data: { entries: [data || { rows: [], extraCols: [], conditions: {} }] } }}
        onChange={d => { const e = getRunEntries(d)[0]; onChange(e ? { ...(data || {}), rows: e.rows, extraCols: e.extraCols, conditions: e.conditions } : data) }}
        autoImport={false}
        single
      />
    </div>
  )
}

/* ─── Sortable tab button ─── */
function SortableTab({ id, active, onClick, children }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id, attributes: dndItemAttributes() })
  const style = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.4 : 1 }
  return (
    <button
      ref={setNodeRef}
      style={style}
      className={`smod-tab${active ? ' active' : ''}`}
      onClick={onClick}
      {...attributes}
      {...listeners}
    >
      {children}
    </button>
  )
}

/* ─── Main component ─── */
/**
 * Ficha de un compuesto. variant='sheet' la muestra como panel lateral (Scope),
 * con ‹ › para pasar al anterior/siguiente (guarda los cambios antes de pasar).
 */
export default function MoleculeModal({ entry, onClose, onSave, readOnly = false, variant = 'modal', onPrev = null, onNext = null, position = null }) {
  const _ = useT()
  const { pages, getCanvas, getTabsForFrag, openPage, selectFragment } = useApp()

  const [draft, setDraft] = useState(() => ({
    charData:      {},
    nmrData:       { text: '', files: [], spectra: {} },
    notesData:     { text: '' },
    procedureData: { text: '' },
    hplcData:      null,
    irData:        {},
    uvvisData:     {},
    dscData:       {},
    tgaData:       {},
    xrayData:      {},
    reactionData:  null,
    biblioData:    { refs: [] },
    reportedIn:    [],
    ...entry,
  }))

  const [activeTab, setActiveTab] = useState('characterization')
  const [activeTabs, setActiveTabs] = useState(() => getInitialTabs(entry))
  const [showAddMenu, setShowAddMenu] = useState(false)
  const [showManageMenu, setShowManageMenu] = useState(false)
  const [addMenuPos, setAddMenuPos] = useState(null)
  const [manageMenuPos, setManageMenuPos] = useState(null)
  const [copied, setCopied] = useState(false)
  const dirtyRef = useRef(false)
  const addBtnRef = useRef(null)
  const manageBtnRef = useRef(null)
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }))

  const molInfo = useMemo(() => getMolInfo(draft.smiles), [draft.smiles])
  const smilesSVG = useMemo(() => (draft.svg ? '' : getSVG(draft.smiles)), [draft.svg, draft.smiles])
  const bigSVG = draft.svg || smilesSVG

  const update = (patch) => {
    if (!readOnly) dirtyRef.current = true
    setDraft(d => ({ ...d, ...patch }))
  }

  // Yield calculated from reactionData if no manual yield
  const computedYield = useMemo(() => {
    if (draft.yield) return { value: draft.yield, auto: false }
    const rd = draft.reactionData
    if (!rd?.rows?.length) return null
    const lim  = rd.rows.find(r => r.isLimiting)
    const prod = rd.rows.find(r => r.role === 'producto' || r.role === 'product')
    if (!lim || !prod?.obtained) return null
    const limMw = parseFloat(lim.mw), limAmt = parseFloat(lim.amount)
    const prodMw = parseFloat(prod.mw), prodAmt = parseFloat(prod.obtained)
    if (!Number.isFinite(limAmt) || !Number.isFinite(prodAmt)) return null
    const limMmol  = lim.unit  === 'mmol' ? limAmt  : (limAmt  / limMw)
    const prodMmol = prod.obtainedUnit === 'mmol' ? prodAmt : (prodAmt / prodMw)
    if (!Number.isFinite(limMmol) || limMmol <= 0) return null
    return { value: ((prodMmol / limMmol) * 100).toFixed(0), auto: true }
  }, [draft.reactionData, draft.yield])

  // Main product SMILES from parent reaction canvas
  const mainProductSmiles = useMemo(() => {
    if (!entry.pageId) return ''
    const molfile = getCanvas(entry.pageId)
    if (!molfile) return ''
    try {
      const { fragments, isReaction, nReactants = 0 } = parseCanvas(molfile)
      if (!isReaction || !fragments.length) return ''
      const products = fragments.slice(nReactants)
      return products[0]?.smiles || ''
    } catch { return '' }
  }, [entry.pageId]) // eslint-disable-line react-hooks/exhaustive-deps

  // Main reactant SMILES from parent reaction canvas
  const mainReactantSmiles = useMemo(() => {
    if (!entry.pageId) return ''
    const molfile = getCanvas(entry.pageId)
    if (!molfile) return ''
    try {
      const { fragments, isReaction } = parseCanvas(molfile)
      if (!isReaction || !fragments.length) return ''
      return fragments[0]?.smiles || ''
    } catch { return '' }
  }, [entry.pageId]) // eslint-disable-line react-hooks/exhaustive-deps

  // Auto R substituent (formula-difference approximation)
  const inferredR = useMemo(() => {
    if (draft.conditions) return null
    const r = inferSubstituent(mainProductSmiles, draft.smiles)
    return r || null
  }, [mainProductSmiles, draft.smiles, draft.conditions])

  // Auto obtained from reactionData product row
  const computedObtained = useMemo(() => {
    const rd = draft.reactionData
    if (!rd?.rows?.length) return null
    const prod = rd.rows.find(r => r.role === 'producto' || r.role === 'product')
    if (!prod?.obtained) return null
    return `${prod.obtained} ${prod.obtainedUnit || 'mg'}`
  }, [draft.reactionData])

  const yieldDisplay = computedYield
  const yieldGood = yieldDisplay && parseFloat(yieldDisplay.value) > 70

  const confirmClose = async () => {
    if (dirtyRef.current && !readOnly) {
      const ok = await confirmDialog({ title: tr("Unsaved changes"), message: tr("Close without saving the changes?"), confirmLabel: tr("Close without saving"), danger: true })
      if (!ok) return
    }
    onClose()
  }

  useEffect(() => {
    const h = (e) => { if (e.key === 'Escape') confirmClose() }
    document.addEventListener('keydown', h)
    return () => document.removeEventListener('keydown', h)
  }, []) // eslint-disable-line

  useEffect(() => {
    if (!showAddMenu && !showManageMenu) return
    const handler = () => { setShowAddMenu(false); setShowManageMenu(false) }
    setTimeout(() => document.addEventListener('mousedown', handler), 0)
    return () => document.removeEventListener('mousedown', handler)
  }, [showAddMenu, showManageMenu])

  const openAddMenu = (e) => {
    e.stopPropagation()
    const rect = addBtnRef.current?.getBoundingClientRect()
    if (rect) setAddMenuPos({ top: rect.bottom + 4, left: rect.left })
    setShowAddMenu(m => !m)
    setShowManageMenu(false)
  }

  const openManageMenu = (e) => {
    e.stopPropagation()
    const rect = manageBtnRef.current?.getBoundingClientRect()
    if (rect) setManageMenuPos({ top: rect.bottom + 4, left: rect.left })
    setShowManageMenu(m => !m)
    setShowAddMenu(false)
  }

  // Pasar a otro producto: si hay cambios, se guardan sin cerrar la ficha
  const navigate = (go) => {
    if (dirtyRef.current && !readOnly) onSave(draft, { keepOpen: true })
    go()
  }

  const handleOpenReaction = (occ) => {
    onClose()
    openPage(occ.pageId)
    selectFragment(occ.pageId, -1)
  }

  const handleCopySmiles = () => {
    if (draft.smiles) {
      navigator.clipboard?.writeText(draft.smiles)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    }
  }

  const removeTab = (key) => {
    setActiveTabs(t => t.filter(k => k !== key))
    if (activeTab === key) setActiveTab('characterization')
    setShowManageMenu(false)
  }

  const addTab = (key) => {
    setActiveTabs(t => [...t, key])
    setActiveTab(key)
    setShowAddMenu(false)
  }

  const handleDragEnd = ({ active, over }) => {
    if (!over || active.id === over.id) return
    const oldIndex = activeTabs.indexOf(active.id)
    const newIndex = activeTabs.indexOf(over.id)
    if (oldIndex === -1 || newIndex === -1) return
    setActiveTabs(arrayMove(activeTabs, oldIndex, newIndex))
  }

  return (
    <div className={`smod-overlay${variant === 'sheet' ? ' smod-overlay--sheet' : ''}`} onClick={confirmClose}>
      <div className="smod-modal" onClick={e => e.stopPropagation()}>

        {/* ── Header ── */}
        <div className="smod-header">
          <span className="smod-header-label">{draft.label || molInfo.formula || '—'}</span>
          {molInfo.formula && draft.label && (
            <span className="smod-header-formula">{molInfo.formula}</span>
          )}
          {draft.conditions && <span className="smod-header-cond">{draft.conditions}</span>}
          <div style={{ flex: 1 }} />
          {yieldDisplay && (
            <span
              className={`smod-yield-badge${yieldGood ? ' good' : ''}`}
              title={yieldDisplay.auto ? _('Calculated from reaction data') : undefined}
            >
              {tr("Yield:")} {yieldDisplay.value} %{yieldDisplay.auto ? ' (calc.)' : ''}
            </span>
          )}
          {/* En la ficha lateral las flechas se ven siempre; sin anterior/siguiente
              (p. ej. un solo producto) quedan desactivadas con aria-disabled */}
          {(variant === 'sheet' || onPrev || onNext) && (
            <div className="smod-nav">
              <button
                className="smod-close-btn"
                onClick={() => onPrev && navigate(onPrev)}
                aria-disabled={!onPrev}
                aria-label={tr("Previous product")}
                title={onPrev ? tr('Previous') : tr("No previous product")}
              >
                <ChevronLeft size={16} />
              </button>
              {position && <span className="smod-nav-pos">{position}</span>}
              <button
                className="smod-close-btn"
                onClick={() => onNext && navigate(onNext)}
                aria-disabled={!onNext}
                aria-label={tr("Next product")}
                title={onNext ? tr('Next') : tr("No next product")}
              >
                <ChevronRight size={16} />
              </button>
            </div>
          )}
          <button className="smod-close-btn" onClick={confirmClose} aria-label={tr("Close")}><X size={16} /></button>
        </div>

        {/* ── Body ── */}
        <div className="smod-body">

          {/* Left column */}
          <div className="smod-left">
            <div className="smod-svg-box">
              {bigSVG
                ? <div dangerouslySetInnerHTML={{ __html: bigSVG }} />
                : <span className="smod-no-svg">{_('No structure')}</span>
              }
            </div>

            {draft.smiles && (
              <div className="smod-smiles"
                title={copied ? tr('Copied!') : tr('Click to copy SMILES')}
                onClick={handleCopySmiles}
                style={{ opacity: copied ? 0.7 : 1 }}
              >
                {copied ? `✓ ${tr('Copied')}` : draft.smiles}
              </div>
            )}

            <div className="smod-fields">
              <div className="smod-field-row">
                <label>{_('Label')}</label>
                <input value={draft.label || ''} onChange={e => update({ label: e.target.value })} placeholder="e.g. 3a" />
              </div>
              <div className="smod-field-row">
                <label>MW</label>
                <span className="smod-field-static">{molInfo.mw ? `${numText(molInfo.mw)} g/mol` : '—'}</span>
              </div>
              <div className="smod-field-row">
                <label>{_('Yield (%)')}</label>
                <input value={draft.yield || ''} onChange={e => update({ yield: e.target.value })} placeholder="—" />
              </div>
              <div className="smod-field-row">
                <label>{_('Obtained')}</label>
                {computedObtained
                  ? <span className="smod-field-auto" title={tr("Calculated from the reaction data")}>{computedObtained} (calc.)</span>
                  : <input value={draft.obtained || ''} onChange={e => update({ obtained: e.target.value })} placeholder="mg" />
                }
              </div>
              <div className="smod-field-row">
                <label>ee (%)</label>
                <input value={draft.ee || ''} onChange={e => update({ ee: e.target.value })} placeholder="—" />
              </div>
              <div className="smod-field-row">
                <label>R</label>
                <input
                  value={draft.conditions || ''}
                  onChange={e => update({ conditions: e.target.value })}
                  placeholder={inferredR || '—'}
                />
                {inferredR && !draft.conditions && (
                  <button className="smod-autofill-btn" onClick={() => update({ conditions: inferredR })} title={_('Use auto-detected R')}>
                    {tr("Auto")}
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Right column — dynamic tabs */}
          <div className="smod-right">
            <div className="smod-tabs-bar">
              <DndContext accessibility={dndAccessibility()} sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                <SortableContext items={activeTabs} strategy={horizontalListSortingStrategy}>
                  {activeTabs.map(key => (
                    <SortableTab
                      key={key}
                      id={key}
                      active={activeTab === key}
                      onClick={() => setActiveTab(key)}
                    >
                      {_(TAB_LABELS[key])}
                    </SortableTab>
                  ))}
                </SortableContext>
              </DndContext>
              <button ref={manageBtnRef} className="smod-tab-icon-btn" onClick={openManageMenu} title={_('Manage tabs')}>⋯</button>
              <button ref={addBtnRef} className="smod-tab-icon-btn" onClick={openAddMenu} title={_('Add tab')}>+</button>
            </div>

            <div className="smod-tab-content">

              {activeTab === 'characterization' && (
                <CharacterizationTab
                  tab={{ id: `${draft.id}-char`, type: 'characterization', data: draft.charData || {} }}
                  onChange={data => update({ charData: data })}
                  productSmiles={draft.smiles}
                  pages={pages}
                  getCanvas={getCanvas}
                  getTabsForFrag={getTabsForFrag}
                  onOpenReaction={handleOpenReaction}
                />
              )}

              {activeTab === 'procedure' && (
                <textarea
                  className="smod-notes-text"
                  style={{ minHeight: 260, resize: 'vertical' }}
                  placeholder={_('General procedure: To a solution of [reactant] (X mmol)...')}
                  value={draft.procedureData?.text || ''}
                  readOnly={readOnly}
                  onChange={e => update({ procedureData: { text: e.target.value } })}
                />
              )}

              {activeTab === 'nmr' && (
                <RMNTab
                  tab={{ id: `${draft.id}-nmr`, type: 'rmn', data: draft.nmrData }}
                  onChange={d => update({ nmrData: d })}
                />
              )}

              {activeTab === 'hplc' && (
                <HPLCTab
                  tab={{ id: `${draft.id}-hplc`, type: 'hplc', data: draft.hplcData || { analyses: [] } }}
                  onChange={d => update({ hplcData: d })}
                />
              )}

              {activeTab === 'ir' && (
                <IRTab
                  tab={{ id: `${draft.id}-ir`, type: 'ir', data: draft.irData || {} }}
                  onChange={d => update({ irData: d })}
                />
              )}

              {activeTab === 'uvvis' && (
                <UVVisTab
                  tab={{ id: `${draft.id}-uvvis`, type: 'uvvis', data: draft.uvvisData || {} }}
                  onChange={d => update({ uvvisData: d })}
                />
              )}

              {activeTab === 'dsc' && (
                <DSCTab
                  tab={{ id: `${draft.id}-dsc`, type: 'dsc', data: draft.dscData || {} }}
                  onChange={d => update({ dscData: d })}
                />
              )}

              {activeTab === 'tga' && (
                <TGATab
                  tab={{ id: `${draft.id}-tga`, type: 'tga', data: draft.tgaData || {} }}
                  onChange={d => update({ tgaData: d })}
                />
              )}

              {activeTab === 'xray' && (
                <XRayTab
                  tab={{ id: `${draft.id}-xray`, type: 'xray', data: draft.xrayData || {} }}
                  onChange={d => update({ xrayData: d })}
                />
              )}

              {activeTab === 'reactiondata' && (
                <ScopeReactionData
                  data={draft.reactionData}
                  pageId={entry.pageId}
                  onChange={d => update({ reactionData: d })}
                  productSmiles={draft.smiles}
                  productLabel={draft.label}
                  mainReactantSmiles={mainReactantSmiles}
                  mainProductSmiles={mainProductSmiles}
                />
              )}

              {activeTab === 'biblio' && (
                <div>
                  {(draft.biblioData?.refs?.length > 0)
                    ? draft.biblioData.refs.map(ref => (
                        <div key={ref.id} style={{ marginBottom: 12, fontSize: 12, lineHeight: 1.6 }}>
                          {formatACS(ref)}
                          {ref.doi && (
                            <a href={`https://doi.org/${ref.doi}`} target="_blank" rel="noreferrer"
                              style={{ marginLeft: 8, color: 'var(--accent)', fontSize: 11 }}>↗</a>
                          )}
                        </div>
                      ))
                    : <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>{_('No references available.')}</p>
                  }
                </div>
              )}

              {activeTab === 'notes' && (
                <textarea
                  className="smod-notes-text"
                  placeholder={_('Additional notes about this compound...')}
                  value={draft.notesData?.text || ''}
                  readOnly={readOnly}
                  onChange={e => update({ notesData: { text: e.target.value } })}
                />
              )}
            </div>
          </div>
        </div>

        {/* ── Tab dropdowns (position:fixed to escape overflow:hidden) ── */}
        {showManageMenu && manageMenuPos && (
          <div
            className="smod-tab-dropdown"
            style={{ position: 'fixed', top: manageMenuPos.top, left: manageMenuPos.left, zIndex: 9999 }}
            onMouseDown={e => e.stopPropagation()}
          >
            <div className="smod-manage-title">{_('Manage tabs')}</div>
            {activeTabs.filter(k => k !== 'characterization').map(key => (
              <div key={key} className="smod-manage-row">
                <span className="smod-manage-label">{_(TAB_LABELS[key])}</span>
                <button className="smod-manage-del" onClick={() => removeTab(key)}>
                  <Trash2 size={13}/>
                </button>
              </div>
            ))}
            {activeTabs.filter(k => k !== 'characterization').length === 0 && (
              <div className="smod-tab-drop-empty">{_('No removable tabs')}</div>
            )}
          </div>
        )}
        {showAddMenu && addMenuPos && (
          <div className="smod-tab-dropdown" style={{ position: 'fixed', top: addMenuPos.top, left: addMenuPos.left, zIndex: 9999 }} onMouseDown={e => e.stopPropagation()}>
            {ALL_TAB_KEYS.filter(k => !activeTabs.includes(k)).map(key => (
              <button key={key} className="smod-tab-drop-item" onClick={() => addTab(key)}>
                + {_(TAB_LABELS[key])}
              </button>
            ))}
            {ALL_TAB_KEYS.filter(k => !activeTabs.includes(k)).length === 0 && (
              <div className="smod-tab-drop-empty">{_('All tabs added')}</div>
            )}
          </div>
        )}

        {/* ── Footer ── */}
        <div className="smod-footer">
          <button className="smod-btn-secondary" onClick={confirmClose}>{_('Close')}</button>
          {!readOnly && (
            <button className="smod-btn-primary" onClick={() => onSave(draft)}>{_('Save')}</button>
          )}
        </div>
      </div>
    </div>
  )
}
