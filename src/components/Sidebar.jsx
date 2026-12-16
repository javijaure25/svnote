import { useState, useMemo, useCallback, useEffect, useRef } from 'react'
import { useApp } from '../store/AppContext.jsx'
import { isFolderNode } from '../store/usePages'
import { ancestorsOf, dropTarget, findNodeIn as findPageInTree } from '../lib/tree.js'
import { pageIdOfView } from '../lib/routes.js'
import { t, tr, trf } from '../i18n.js'
import { Trash2, Pencil, GripVertical, FolderPlus, FilePlus, FolderInput, AlertTriangle } from 'lucide-react'
import { IconPlus, IconFolder, IconFolderPlus, IconHome, IconHexSearch, IconBox, IconSpectrum, IconTrash, IconChevronDown, IconChevronRight, IconMore } from './MockIcons.jsx'
import { statusInfo, STATUS_OPTIONS } from '../lib/status'
import { countLowStock } from '../lib/stock'
import RowMenu from './RowMenu.jsx'
import MoveDialog from './MoveDialog.jsx'
import { DndContext, pointerWithin, PointerSensor, useSensor, useSensors, DragOverlay, useDraggable, useDroppable } from '@dnd-kit/core'
import { dndAccessibility, dndItemAttributes } from '../lib/dndA11y.js'
import '../styles/sidebar.css'
import '../styles/badges.css'
import '../styles/tags.css'
import '../styles/danadas.css'

const INDENT = 14 // px por nivel



export default function Sidebar() {
  const {
    pages, addPage, addFolder, movePage, trash, openTrash, activeId: currentId, isGuest,
    openHome, openMoleculeFinder, openInventory, openSpectraList, labInventory,
  } = useApp()
  const [dragActiveId, setDragActiveId] = useState(null)
  const [drop, setDrop] = useState(null) // { id, pos: 'before'|'after'|'inside', ok }
  const [moving, setMoving] = useState(null) // id de la página de «Mover a…»
  const lowStock = countLowStock(labInventory)
  const treeRef = useRef(null)

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }))

  // «Nueva reacción»: dentro de la carpeta abierta (o de la carpeta de la reacción abierta)
  const newReaction = () => {
    const id = pageIdOfView(currentId)
    const node = id ? findPageInTree(pages, id) : null
    const folder = node && isFolderNode(node) ? node : (id ? ancestorsOf(pages, id)?.slice(-1)[0] : null)
    addPage(folder ? folder.id : (pages.find(isFolderNode)?.id ?? null))
  }

  // La página abierta se ve en la barra lateral (las carpetas ya se despliegan en AppContext)
  useEffect(() => {
    const el = treeRef.current?.querySelector('.tree-row.active')
    el?.scrollIntoView?.({ block: 'nearest' })
  }, [currentId, pages])

  const navItems = [
    { id: '__home__',            label: tr("Home"),     Icon: IconHome,     onClick: openHome },
    { id: '__molecule_finder__', label: tr("Molecule finder"), Icon: IconHexSearch, onClick: openMoleculeFinder },
    { id: '__inventory__',       label: tr("Inventory"), Icon: IconBox,  onClick: openInventory, badge: lowStock > 0 ? trf('{n} low', { n: lowStock }) : null },
    { id: '__spectra__',         label: tr("Spectra"),  Icon: IconSpectrum, onClick: openSpectraList },
    { id: '__trash__',           label: tr("Trash"),   Icon: IconTrash,  onClick: openTrash, count: trash.length },
  ]

  const pointerY = (e) => (e.activatorEvent?.clientY ?? 0) + (e.delta?.y ?? 0)
  const handleDragMove = (e) => {
    const { over, active } = e
    if (!over || over.id === active.id) { setDrop(null); return }
    const node = findPageInTree(pages, over.id)
    const r = over.rect
    const rel = r.height ? (pointerY(e) - r.top) / r.height : 0.5
    const pos = isFolderNode(node)
      ? (rel < 0.25 ? 'before' : rel > 0.75 ? 'after' : 'inside')
      : (rel < 0.5 ? 'before' : 'after')
    const ok = !!dropTarget(pages, active.id, over.id, pos)
    setDrop(d => (d && d.id === over.id && d.pos === pos && d.ok === ok ? d : { id: over.id, pos, ok }))
  }
  const handleDragEnd = ({ active }) => {
    const d = drop
    setDragActiveId(null)
    setDrop(null)
    if (!d) return
    const target = dropTarget(pages, active.id, d.id, d.pos)
    if (!target) {
      if (d.pos === 'inside' || !d.ok) movePage(active.id, d.id) // avisa de por qué no se puede
      return
    }
    movePage(active.id, target.parentId, target.index)
  }

  return (
    <div className="sidebar-inner">
      <nav className="sidebar-nav" aria-label={tr("Sections")}>
        {navItems.map(it => (
          <button
            key={it.id}
            className={`sidebar-nav-item${currentId === it.id ? ' active' : ''}`}
            onClick={it.onClick}
          >
            <it.Icon size={16} />
            <span>{it.label}</span>
            {it.badge && <span className="sidebar-nav-badge">{it.badge}</span>}
            {it.count > 0 && <span className="sidebar-nav-count">{it.count}</span>}
          </button>
        ))}
      </nav>

      {/* «Nueva reacción» y «Nuevo proyecto», justo encima de PROYECTOS */}
      {!isGuest && <div className="sidebar-top">
        <button className="sidebar-new-btn" onClick={newReaction}>
          <IconPlus size={16} /> {tr("New reaction")}
        </button>
        <button className="sidebar-newproj-btn" onClick={() => addFolder(null)} title={tr("New project")} aria-label={tr("New project")}>
          <IconFolderPlus size={16} />
        </button>
      </div>}

      {/* La búsqueda de páginas está en Ctrl+K */}
      <div className="sidebar-header">
        <span className="sidebar-title">{tr("PROJECTS")}</span>
        <span className="sidebar-hint">{tr("drag to sort")}</span>
      </div>

      <div className="sidebar-tree" ref={treeRef} role="tree">
        <DndContext accessibility={dndAccessibility()}
          sensors={sensors}
          collisionDetection={pointerWithin}
          onDragStart={({ active }) => setDragActiveId(active.id)}
          onDragMove={handleDragMove}
          onDragEnd={handleDragEnd}
          onDragCancel={() => { setDragActiveId(null); setDrop(null) }}
        >
          {pages.map(page => (
            <PageNode key={page.id} page={page} depth={0} drop={drop} dragActiveId={dragActiveId} onMove={setMoving} />
          ))}
          <DragOverlay dropAnimation={null}>
            {dragActiveId ? <div className="tree-drag-overlay">{findPageInTree(pages, dragActiveId)?.title || tr("Untitled")}</div> : null}
          </DragOverlay>
        </DndContext>
      </div>

      {moving && <MoveDialog pageId={moving} onClose={() => setMoving(null)} />}

      <LabSection />
    </div>
  )
}

/**
 * LABORATORIO — las reacciones de los DEMÁS, agrupadas por persona.
 * Plegada por defecto (la sección y cada persona). Se abren en solo lectura.
 */
function LabSection() {
  const { labPages, labPeople, personName, openLabPage, refreshLab, activeId, lang } = useApp()
  const _ = (s) => t(s, lang)
  const [open, setOpen] = useState(false)
  const [openPeople, setOpenPeople] = useState(() => new Set())

  const groups = useMemo(() => {
    const parents = new Set(labPages.map(p => p.parent_id).filter(Boolean))
    const byPerson = new Map()
    for (const p of labPages) {
      if (parents.has(p.id)) continue // proyectos y carpetas: solo las reacciones
      if (!byPerson.has(p.autor)) byPerson.set(p.autor, [])
      byPerson.get(p.autor).push(p)
    }
    return [...byPerson.entries()]
      .map(([id, list]) => ({ id, name: personName(id) || '—', list: list.sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || ''))) }))
      .sort((a, b) => a.name.localeCompare(b.name, lang))
  }, [labPages, personName, lang, labPeople]) // eslint-disable-line react-hooks/exhaustive-deps

  const togglePerson = (id) => setOpenPeople(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const toggle = () => { if (!open) refreshLab(); setOpen(o => !o) }
  const total = groups.reduce((n, g) => n + g.list.length, 0)

  return (
    <div className="lab-section">
      <button className="sidebar-header lab-section-header" onClick={toggle} aria-expanded={open}>
        <span className="lab-section-chevron">{open ? <IconChevronDown size={14} /> : <IconChevronRight size={14} />}</span>
        <span className="sidebar-title">{_('LAB')}</span>
        {total > 0 && <span className="tree-count">{total}</span>}
      </button>
      {open && (
        <div className="lab-section-body">
          {groups.length === 0 && <div className="lab-section-empty">{_('No reactions from other people yet.')}</div>}
          {groups.map(g => {
            const isOpen = openPeople.has(g.id)
            return (
              <div key={g.id}>
                <button className="tree-row tree-row--project lab-person" onClick={() => togglePerson(g.id)} aria-expanded={isOpen}>
                  <span className="chevron">{isOpen ? <IconChevronDown size={14} /> : <IconChevronRight size={14} />}</span>
                  <span className="tree-label">{g.name}</span>
                  <span className="tree-count">{g.list.length}</span>
                </button>
                {isOpen && g.list.map(p => {
                  const st = statusInfo(p.status)
                  return (
                    <button
                      key={p.id}
                      className={`tree-row tree-row--reaction lab-reaction${activeId === `__lab__::${p.id}` ? ' active' : ''}`}
                      style={{ paddingLeft: 34 }}
                      onClick={() => openLabPage(p.id)}
                      title={`${p.title} · ${st.label} · ${g.name} · ${_('read only')}`}
                    >
                      <span className="tree-status-dot" style={{ background: st.color }} title={st.label} data-status={st.value} aria-hidden="true" />
                      <span className="tree-label">{p.title || _('Untitled')}</span>
                      {p.batch_id && <span className="tree-batch">{p.batch_id}</span>}
                    </button>
                  )
                })}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

// Número de reacciones (no carpetas) por debajo de una carpeta, a cualquier profundidad
const countReactions = (node) => (node.children || []).reduce((n, c) => n + (isFolderNode(c) ? 0 : 1) + countReactions(c), 0)

function PageNode({ page, depth, drop, dragActiveId, onMove }) {
  const {
    activeId, expanded, toggleExpanded, addPage, addFolder, openPage, openProject,
    renamePage, requestDeletePage, setPageStatus, lang, getPageStatus, getBatchId, isGuest,
  } = useApp()
  const _ = (s) => t(s, lang)
  const [menu, setMenu] = useState(null)   // elemento ancla del menú «⋯» (null = cerrado)
  const closeMenu = useCallback(() => setMenu(null), [])
  const [renaming, setRenaming] = useState(false)
  const [draftName, setDraftName] = useState(page.title)

  // Dañada (no se pudo leer): se ve en su sitio, pero no se arrastra, ni recibe nada, ni tiene menú
  const danada = !!page.danada
  const { attributes, listeners, setNodeRef: setDragRef, isDragging } = useDraggable({ id: page.id, disabled: isGuest || renaming || danada, attributes: dndItemAttributes() })
  const { setNodeRef: setDropRef } = useDroppable({ id: page.id, disabled: danada })

  const isFolder = isFolderNode(page)
  const hasChildren = page.children.length > 0
  const isExpanded = expanded.has(page.id)
  const isActive = activeId === page.id || activeId === `__project__::${page.id}`
  const dropHere = drop && drop.id === page.id && dragActiveId !== page.id ? drop : null

  const stop = (e) => e.stopPropagation()
  const openMenu = (e) => {
    e.stopPropagation()
    const el = e.currentTarget
    setMenu(m => (m ? null : el))
  }

  const startRename = () => { setDraftName(page.title); setRenaming(true) }
  const commitRename = () => {
    renamePage(page.id, draftName.trim() || _('Untitled'))
    setRenaming(false)
  }

  const items = isFolder
    ? [
        { label: _('New subfolder'), icon: FolderPlus, onClick: () => addFolder(page.id) },
        { label: _('New reaction here'), icon: FilePlus, onClick: () => addPage(page.id) },
        { label: _('Rename'), icon: Pencil, onClick: startRename },
        { label: _('Move to…'), icon: FolderInput, onClick: () => onMove(page.id) },
        { sep: true },
        { label: _('Delete'), icon: Trash2, danger: true, onClick: () => requestDeletePage(page.id) },
      ]
    : [
        { label: _('Rename'), icon: Pencil, onClick: startRename },
        { label: _('Move to…'), icon: FolderInput, onClick: () => onMove(page.id) },
        { sep: true },
        {
          label: _('Change status'), icon: null, onClick: () => {},
          children: STATUS_OPTIONS.map(o => ({ label: o.label, onClick: () => setPageStatus(page.id, o.value) })),
        },
        { sep: true },
        { label: _('Delete'), icon: Trash2, danger: true, onClick: () => requestDeletePage(page.id) },
      ]

  const dropClass = dropHere ? ` drop-${dropHere.pos}${dropHere.ok ? '' : ' drop-invalid'}` : ''

  return (
    <div role="none">
      <div
        ref={(el) => { setDragRef(el); setDropRef(el) }}
        role="treeitem"
        aria-expanded={isFolder ? isExpanded : undefined}
        aria-selected={isActive}
        aria-level={depth + 1}
        data-page-id={page.id}
        className={`tree-row ${isFolder ? 'tree-row--project' : 'tree-row--reaction'}${danada ? ' tree-row--danada' : ''}${isActive ? ' active' : ''}${isDragging ? ' dragging' : ''}${dropClass}`}
        style={{ paddingLeft: 8 + depth * INDENT }}
        onClick={() => (isFolder ? openProject(page.id) : openPage(page.id))}
        title={danada ? `${page.title} · ${_('Damaged: it cannot be opened. It can be recovered from the backups folder.')}` : page.title}
      >
        {/* Asa para arrastrar: aparece al pasar el ratón */}
        {!isGuest && !danada && (
          <span className="tree-drag-handle" {...listeners} {...attributes} title={tr("Drag to sort")}>
            <GripVertical size={12} />
          </span>
        )}

        {isFolder ? (
          <>
            <span className="chevron" onClick={(e) => { e.stopPropagation(); toggleExpanded(page.id) }}>
              {hasChildren
                ? (isExpanded ? <IconChevronDown size={14} /> : <IconChevronRight size={14} />)
                : <span style={{ width: 13 }} />}
            </span>
            <span className="tree-icon"><IconFolder size={16} /></span>
          </>
        ) : danada ? (
          <span className="tree-danada-icon" aria-label={_('Damaged page')}><AlertTriangle size={13} /></span>
        ) : (
          (() => { const st = statusInfo(getPageStatus(page.id)); return (
            <span className="tree-status-dot" style={{ background: st.color }} title={st.label} data-status={st.value} aria-label={`${_('Status')}: ${st.label}`} />
          ) })()
        )}

        {renaming ? (
          <input
            className="tree-rename"
            value={draftName}
            autoFocus
            onChange={(e) => setDraftName(e.target.value)}
            onBlur={commitRename}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitRename()
              if (e.key === 'Escape') setRenaming(false)
            }}
            onClick={(e) => e.stopPropagation()}
          />
        ) : (
          <span className="tree-label">{page.title || _('Untitled')}</span>
        )}
        {danada && isFolder && <span className="tree-danada-icon" aria-label={_('Damaged page')}><AlertTriangle size={13} /></span>}

        {isFolder && !renaming && hasChildren && (
          <span className="tree-count" title={tr("Reactions")}>{countReactions(page)}</span>
        )}
        {!isFolder && !renaming && getBatchId(page.id) && (
          <span className="tree-batch">{getBatchId(page.id)}</span>
        )}

        {!isGuest && !danada && (
          // El «⋯» solo abre el menú; ningún clic llega a la fila (ni pliega ni despliega la carpeta)
          <button className="row-action" onClick={openMenu} onPointerDown={stop} onMouseDown={stop} onDoubleClick={stop}
            title={_('Options')} aria-label={_('Options')} aria-haspopup="menu" aria-expanded={!!menu}>
            <IconMore size={16} />
          </button>
        )}
      </div>

      {menu && <RowMenu anchorEl={menu} onClose={closeMenu} items={items} />}

      {isExpanded && hasChildren && (
        <div role="group">
          {page.children.map(child => (
            <PageNode key={child.id} page={child} depth={depth + 1} drop={drop} dragActiveId={dragActiveId} onMove={onMove} />
          ))}
        </div>
      )}
    </div>
  )
}
