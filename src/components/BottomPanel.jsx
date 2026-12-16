import { useState, useEffect, useRef, useMemo, lazy, Suspense } from 'react'
import { useApp } from '../store/AppContext.jsx'
import { parseCanvas } from '../lib/chemistry'
import { Plus, X } from 'lucide-react'
import {
  DndContext, closestCenter, PointerSensor, useSensor, useSensors
} from '@dnd-kit/core'
import { dndAccessibility, dndItemAttributes } from '../lib/dndA11y.js'
import {
  SortableContext, horizontalListSortingStrategy, useSortable, arrayMove
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import AddTabMenu from './AddTabMenu.jsx'
import TabSaveStatus from './TabSaveStatus.jsx'
import OptSourceDialog from './optimization/OptSourceDialog.jsx'
import { notify } from '../lib/ui'
import { tabTypeLabel } from '../lib/tabTypes'
import TableTab from './tabs/TableTab.jsx'
import NotesTab from './tabs/NotesTab.jsx'
const RMNTab = lazy(() => import('./tabs/RMNTab.jsx'))
const HPLCTab = lazy(() => import('./tabs/HPLCTab.jsx'))
const MSTab = lazy(() => import('./tabs/MSTab.jsx'))
const BiblioTab = lazy(() => import('./tabs/BiblioTab.jsx'))
const ScopeTab = lazy(() => import('./tabs/ScopeTab.jsx'))
import CharacterizationTab from './tabs/CharacterizationTab.jsx'
const IRTab = lazy(() => import('./tabs/IRTab.jsx'))
const UVVisTab = lazy(() => import('./tabs/UVVisTab.jsx'))
const GCTab = lazy(() => import('./tabs/GCTab.jsx'))
const GPCTab = lazy(() => import('./tabs/GPCTab.jsx'))
const CVTab = lazy(() => import('./tabs/CVTab.jsx'))
const TGATab = lazy(() => import('./tabs/TGATab.jsx'))
const DSCTab = lazy(() => import('./tabs/DSCTab.jsx'))
const PropertiesTab = lazy(() => import('./tabs/PropertiesTab.jsx'))
const KineticsTab = lazy(() => import('./tabs/KineticsTab.jsx'))
const XRayTab = lazy(() => import('./tabs/XRayTab.jsx'))
const TasksTab = lazy(() => import('./tabs/TasksTab.jsx'))
const ImagesTab = lazy(() => import('./tabs/ImagesTab.jsx'))
const TLCTab = lazy(() => import('./tabs/TLCTab.jsx'))
import ProcedureTab from './tabs/ProcedureTab.jsx'
const OptimizationTab = lazy(() => import('./tabs/OptimizationTab.jsx'))
import '../styles/bottompanel.css'
import { useFragmentNames } from './useFragmentNames'
import { useT } from '../store/useT'
import { tr, trf } from '../i18n.js'

function SortableTab({ tab, label, active, onClick, onRemove, readOnly = false }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: tab.id, disabled: readOnly, attributes: dndItemAttributes() })
  const style = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.4 : 1 }
  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`panel-tab ${active ? 'active' : ''}`}
      onClick={onClick}
      role="tab"
      aria-selected={active}
      {...attributes}
      {...listeners}
    >
      <span className="panel-tab-label">{label}</span>
      {!readOnly && <button
        className="panel-tab-close"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => { e.stopPropagation(); onRemove() }}
        aria-label={trf("Delete tab {name}", { name: label })}
        title={tr("Delete tab")}
      >
        <X size={14} />
      </button>}
    </div>
  )
}

const tabLabel = (type) => tabTypeLabel(type)

export default function BottomPanel() {
  const _ = useT()
  const {
  activeId, pages, getCanvas, getSelectedFragIndex,
  getTabs, getActiveTab, addTab, removeTab, getDeletedTabTypes, setActiveTab, updateTab, reorderTabs,
  getTabsForFrag, openPage, selectFragment, isTabsReady, isCanvasLoaded,
  readOnly = false,
} = useApp()
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }))
  const [addMenuOpen, setAddMenuOpen] = useState(false)
  const [optDialog, setOptDialog] = useState(false) // «¿De dónde saco los datos?»
  const [optReset, setOptReset] = useState(null)    // id de una Optimización recuperada que se quiere empezar de cero
  const autoTabAddedRef = useRef({})

  const molfile = activeId ? getCanvas(activeId) : ''
  // Parsear el molfile con OpenChemLib es caro: solo cuando cambia el dibujo
  const parsed = useMemo(() => parseCanvas(molfile), [molfile])
  const fragments = parsed.fragments
  const fragmentNames = useFragmentNames(activeId, fragments)
  const { isReaction } = parsed
  // Sin dibujo, el panel enseña las pestañas de la página (Notas, Procedimiento…)
  const emptyPage = fragments.length === 0
  const selectedIdx = activeId ? getSelectedFragIndex(activeId) : null
  const fragIdx = activeId ? (emptyPage ? -1 : selectedIdx) : null

  let fragment = null
  let isReactionSelected = false

  if (fragIdx !== null) {
    if (fragIdx === -1) {
      fragment = { label: 'Reaction', formula: '' }
      isReactionSelected = true
    } else if (fragments.length > 0) {
      fragment = fragments[fragIdx] || null
    }
  }

  const tabs = (fragment && activeId) ? getTabs(activeId, fragIdx) : []

useEffect(() => {
  if (!fragment || !isReaction || fragIdx === null || fragIdx === -1) return
  if (tabs.length === 0 && !isTabsReady(activeId)) return
  const key = `${activeId}::${fragIdx}::char`
  if (autoTabAddedRef.current[key]) return
  if (tabs.some(t => t.type === 'characterization') || getDeletedTabTypes(activeId, fragIdx).includes('characterization')) {
    autoTabAddedRef.current[key] = true
    return
  }
  autoTabAddedRef.current[key] = true
  addTab(activeId, fragIdx, 'characterization')
}, [activeId, fragIdx, tabs.length, isReaction, isTabsReady])

useEffect(() => {
  if (!fragment || !isReaction || !isReactionSelected) return
  if (tabs.length === 0 && !isTabsReady(activeId)) return
  const key = `${activeId}::${fragIdx}::rxn`
  if (autoTabAddedRef.current[key]) return
  if (tabs.some(t => t.type === 'reaction-data') || getDeletedTabTypes(activeId, fragIdx).includes('reaction-data')) {
    autoTabAddedRef.current[key] = true
    return
  }
  autoTabAddedRef.current[key] = true
  addTab(activeId, fragIdx, 'reaction-data')
}, [activeId, fragIdx, tabs.length, isReaction, isReactionSelected, isTabsReady])

useEffect(() => {
  if (!fragment || !(isReaction || (emptyPage && isCanvasLoaded?.(activeId))) || !isReactionSelected) return
  if (tabs.length === 0 && !isTabsReady(activeId)) return
  const key = `${activeId}::${fragIdx}::proc`
  if (autoTabAddedRef.current[key]) return
  if (tabs.some(t => t.type === 'procedure') || getDeletedTabTypes(activeId, fragIdx).includes('procedure')) {
    autoTabAddedRef.current[key] = true
    return
  }
  autoTabAddedRef.current[key] = true
  addTab(activeId, fragIdx, 'procedure')
}, [activeId, fragIdx, tabs.length, isReaction, emptyPage, isReactionSelected, isTabsReady])

// Página sin dibujo: también Notas, para poder escribir sin dibujar antes
useEffect(() => {
  if (!activeId || !emptyPage || readOnly || (isCanvasLoaded && !isCanvasLoaded(activeId))) return
  if (tabs.length === 0 && !isTabsReady(activeId)) return
  const key = `${activeId}::-1::notes`
  if (autoTabAddedRef.current[key]) return
  autoTabAddedRef.current[key] = true
  if (tabs.some(t => t.type === 'notes') || getDeletedTabTypes(activeId, -1).includes('notes')) return
  addTab(activeId, -1, 'notes')
}, [activeId, emptyPage, tabs.length, isTabsReady])




  if (!activeId) return <div className="panel-empty">{_('No active page')}</div>

  if (fragIdx === null) {
    return (
      <div className="panel-empty">
        {tr("Click a structure of the reaction to see and edit its data")}
      </div>
    )
  }

  if (fragIdx !== -1 && fragments.length === 0) {
    return (
      <div className="panel-empty">
        {tr("Draw a structure with «Edit structure» to start")}
      </div>
    )
  }

  if (!fragment) {
    return <div className="panel-empty">{tr("Structure not found")}</div>
  }

  const activeTabId = getActiveTab(activeId, fragIdx)
  const activeTab = tabs.find(t => t.id === activeTabId) || tabs[0]

  // Optimización: antes de crearla, «¿De dónde saco los datos?».
  // Si hay una borrada, se recupera con sus datos y un aviso ofrece «Empezar de cero».
  const handleAddTab = async (type) => {
    setAddMenuOpen(false)
    if (type === 'optimization') {
      if (!getDeletedTabTypes(activeId, fragIdx).includes('optimization')) { setOptDialog(true); return }
      const id = await addTab(activeId, fragIdx, type)
      notify(
        tr("The Optimization you had deleted has been recovered, with its data. If any of its runs no longer exists, the table says so."),
        { undo: () => setOptReset(id), undoLabel: tr("Start from scratch"), duration: 15000 },
      )
      return
    }
    addTab(activeId, fragIdx, type)
  }

  const handleOpenReaction = (occ) => {
    openPage(occ.pageId)
    selectFragment(occ.pageId, -1)
  }

  const handleDragEnd = ({ active, over }) => {
    if (!over || active.id === over.id) return
    const oldIndex = tabs.findIndex(t => t.id === active.id)
    const newIndex = tabs.findIndex(t => t.id === over.id)
    if (oldIndex === -1 || newIndex === -1) return
    reorderTabs(activeId, fragIdx, arrayMove(tabs, oldIndex, newIndex))
  }

  const renderTabContent = (tab) => {
    const props = {
      tab,
      onChange: (data) => updateTab(activeId, fragIdx, tab.id, { data })
    }
    switch (tab.type) {
      case 'reaction-data': return <TableTab {...props} autoImport />
      case 'characterization': return (
        <CharacterizationTab
          {...props}
          productSmiles={fragment.smiles}
          pages={pages}
          getCanvas={getCanvas}
          getTabsForFrag={getTabsForFrag}
          onOpenReaction={handleOpenReaction}
        />
      )
      case 'table':      return <TableTab    {...props} />
      case 'notes':      return <NotesTab    {...props} />
      case 'rmn':        return <RMNTab      {...props} productSmiles={fragment?.smiles} />
      case 'hplc':       return <HPLCTab     {...props} />
      case 'ms':         return <MSTab       {...props} />
      case 'biblio':     return <BiblioTab   {...props} />
      case 'scope':      return <ScopeTab    {...props} />
      case 'ir':         return <IRTab       {...props} />
      case 'uvvis':      return <UVVisTab    {...props} />
      case 'gc':         return <GCTab       {...props} />
      case 'gpc':        return <GPCTab      {...props} />
      case 'cv':         return <CVTab       {...props} />
      case 'tga':        return <TGATab      {...props} />
      case 'dsc':        return <DSCTab      {...props} />
      case 'properties': return <PropertiesTab {...props} productSmiles={fragment?.smiles} />
      case 'kinetics':   return <KineticsTab {...props} />
      case 'xray':       return <XRayTab     {...props} />
      case 'tasks':      return <TasksTab    {...props} />
      case 'images':     return <ImagesTab   {...props} />
      case 'tlc':        return <TLCTab       {...props} />
      case 'procedure':    return <ProcedureTab    {...props} fragIdx={fragIdx} />
      case 'optimization': return <OptimizationTab {...props} />
      default: return null
    }
  }

  const roleOf = (f) => (f?.kind === 'Reactivo' ? 'reactant' : f?.kind === 'Producto' ? 'product' : 'other')
  const targetName = fragIdx === -1 ? tr("the reaction") : (fragmentNames[fragIdx]?.full || tr("the molecule"))

  return (
    <div className="panel">
      {/* Bloque sticky: fila 1 = de qué molécula son los datos; fila 2 = pestañas */}
      <div className="panel-sticky">
        <div className="panel-sticky-inner">
          <div className="panel-frag-chips" role="tablist" aria-label={tr("Data of")}>
            <span className="panel-frag-label">{tr("Data of:")}</span>
            {isReaction && (
              <button
                className={`panel-frag-chip${fragIdx === -1 ? ' active' : ''}`}
                onClick={() => selectFragment(activeId, -1)}
                role="tab"
                aria-selected={fragIdx === -1}
              >
                <span className="chip-sq chip-sq--reaction" aria-hidden="true" />
                {tr("Reaction")}
              </button>
            )}
            {fragments.map((f, i) => (
              <button
                key={i}
                className={`panel-frag-chip${fragIdx === i ? ' active' : ''}`}
                onClick={() => selectFragment(activeId, i)}
                role="tab"
                aria-selected={fragIdx === i}
                title={[fragmentNames[i].full, f.smiles].filter(Boolean).join(' · ')}
              >
                <span className={`chip-sq chip-sq--${roleOf(f)}`} aria-hidden="true" />
                <span className="chip-text">{fragmentNames[i].short}</span>
              </button>
            ))}
          </div>

          <div className="panel-tabs">
            <DndContext accessibility={dndAccessibility()} sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
              <SortableContext items={tabs.map(t => t.id)} strategy={horizontalListSortingStrategy}>
                <div className="panel-tabs-list" role="tablist" aria-label={tr("Tabs")}>
                  {tabs.map(tab => {
                    const label = tabLabel(tab.type)
                    return (
                      <SortableTab
                        key={tab.id}
                        tab={tab}
                        label={label}
                        active={activeTab?.id === tab.id}
                        onClick={() => setActiveTab(activeId, fragIdx, tab.id)}
                        onRemove={() => removeTab(activeId, fragIdx, tab.id, label)}
                        readOnly={readOnly}
                      />
                    )
                  })}
                </div>
              </SortableContext>
            </DndContext>

            {!readOnly && (
              <button className="panel-tab-add" onClick={() => setAddMenuOpen(true)}>
                <Plus size={15} /> {tr("Add tab")}
              </button>
            )}

            <span className="panel-tabs-spacer" />
            {activeTab && !readOnly && <TabSaveStatus tabId={activeTab.id} />}
          </div>
        </div>
      </div>

      {optReset && (
        <OptSourceDialog
          pageId={activeId}
          onClose={() => setOptReset(null)}
          onCreate={({ source, refs, columns }) => {
            // La pestaña recuperada se queda, pero vacía y con el origen nuevo (lo anterior va a legacy_backup)
            const old = (getTabs(activeId, fragIdx) || []).find(t => t.id === optReset)
            updateTab(activeId, fragIdx, optReset, { data: { version: 2, source, refs, manualRows: [], manualColumns: columns || [], showAll: false, xKey: null, ...(old?.data ? { legacy_backup: old.data } : {}) } })
            setActiveTab(activeId, fragIdx, optReset)
            setOptReset(null)
          }}
        />
      )}

      {optDialog && (
        <OptSourceDialog
          pageId={activeId}
          onClose={() => setOptDialog(false)}
          onCreate={({ source, refs, columns }) => {
            setOptDialog(false)
            addTab(activeId, fragIdx, 'optimization', { version: 2, source, refs, manualRows: [], manualColumns: columns || [], showAll: false, xKey: null })
          }}
        />
      )}

      {addMenuOpen && (
        <AddTabMenu
          targetName={targetName}
          targetLabel={fragIdx === -1 ? tr("the reaction") : (fragmentNames[fragIdx]?.label || tr("this molecule"))}
          hideReactionData={fragIdx !== null && fragIdx !== -1}
          existingTypes={tabs.map(t => t.type)}
          restorableTypes={getDeletedTabTypes(activeId, fragIdx)}
          onSelect={handleAddTab}
          onClose={() => setAddMenuOpen(false)}
        />
      )}

      <div className={`panel-content${activeTab?.type === 'scope' ? ' panel-content--wide' : ''}`}>
        {activeTab
          ? <Suspense fallback={<div className="panel-no-tab">{tr('Loading…')}</div>}>{renderTabContent(activeTab)}</Suspense>
          : <div className="panel-no-tab">{readOnly ? tr("There are no tabs.") : tr("There are no tabs. Click «+ Add tab».")}</div>
        }
      </div>
    </div>
  )
}
