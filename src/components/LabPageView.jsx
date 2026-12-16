import { useEffect, useMemo, useRef, useState } from 'react'
import { Eye, Copy, History } from 'lucide-react'
import { AppContext, useApp } from '../store/AppContext.jsx'
import { useT } from '../store/useT'
import { fill } from '../i18n.js'
import { db } from '../lib/storage'
import { normalizeStatus } from '../lib/status'
import UseAsBaseDialog from './UseAsBaseDialog.jsx'
import HistoryDialog from './HistoryDialog.jsx'
import CommentsSection from './CommentsSection.jsx'
import Canvas from './Canvas.jsx'
import BottomPanel from './BottomPanel.jsx'
import '../styles/labpage.css'

/**
 * Página de otra persona del laboratorio, en SOLO LECTURA.
 *
 * Se ve IGUAL que una página propia. Son los mismos componentes
 * (esquema dibujado, chips, pestañas, ejecuciones con su batch, scope, espectros…), con
 * un contexto que:
 *   - apunta a la página de la otra persona (su dibujo y sus pestañas, del servidor);
 *   - no guarda NADA (todas las funciones que escriben no hacen nada);
 *   - deja moverse por ella: elegir molécula, pestaña, ejecución o núcleo (solo en memoria).
 * Los campos se ven pero no se pueden cambiar (readOnly / disabled) y los botones de
 * editar no salen. También sirve para ver una versión antigua (desde el Historial).
 */

// Funciones del contexto que escriben: en solo lectura no hacen nada
const WRITERS = [
  'addPage', 'renamePage', 'deletePage', 'requestDeletePage', 'restorePage', 'purgePage', 'movePage',
  'setCanvas', 'setCanvasSvg', 'addTab', 'removeTab', 'restoreTab', 'reorderTabs',
  'setPageStatus', 'assignBatchId', 'setBatchId', 'addTag', 'removeTag',
  'setCompoundData', 'addInventoryItem', 'updateInventoryItem', 'removeInventoryItem', 'consumeFromInventory',
  'addToReagentCatalog', 'removeFromReagentCatalog', 'addUserSnippet', 'updateUserSnippet', 'removeUserSnippet',
  'importProject', 'deleteAllData', 'setBatchPrefix',
]
const noop = () => {}

/** Pestañas de la página, como las guarda la app: { 'id::frag': [{ id, type, data }] } */
function tabsFromPage(page) {
  const out = {}
  ;[...(page.tabs || [])]
    .filter(t => !t.deleted_at)
    .sort((a, b) => (a.tab_order ?? 0) - (b.tab_order ?? 0))
    .forEach(t => { (out[`${page.id}::${t.frag_idx ?? -1}`] ||= []).push({ id: t.id, type: t.tab_type, data: t.data || {} }) })
  return out
}

/** Que los campos se vean pero no se puedan cambiar (también los que aparecen después) */
function useReadOnlyFields(ref) {
  useEffect(() => {
    const root = ref.current
    if (!root) return
    const lock = () => {
      root.querySelectorAll('input, textarea, select, [contenteditable="true"]').forEach(el => {
        if (el.closest('.ro-keep')) return
        if (el.isContentEditable) { el.setAttribute('contenteditable', 'false'); return }
        const type = (el.getAttribute('type') || '').toLowerCase()
        if (el.tagName === 'SELECT' || ['checkbox', 'radio', 'file', 'color', 'range'].includes(type)) el.disabled = true
        else el.readOnly = true
      })
    }
    lock()
    const obs = new MutationObserver(lock)
    obs.observe(root, { childList: true, subtree: true })
    return () => obs.disconnect()
  }, [ref])
}

export default function LabPageView({ pageId, page: givenPage = null, versionLabel = '' }) {
  const _ = useT()
  // givenPage: una versión antigua (desde el historial); entonces no se pide nada al servidor
  const [page, setPage] = useState(givenPage)
  const [error, setError] = useState('')

  useEffect(() => {
    // (el componente lleva key={pageId}: al cambiar de página empieza de cero)
    if (givenPage) return
    let alive = true
    db.rest.get(`/paginas/${encodeURIComponent(pageId)}`).then(({ data, error: err }) => {
      if (!alive) return
      if (err) setError(err.message)
      else setPage(data)
    })
    return () => { alive = false }
  }, [pageId, givenPage])

  if (error) return <div className="labpage-empty">{error}</div>
  if (!page) return <div className="labpage-empty">{_('Loading…')}</div>
  return <ReadOnlyPage page={page} pageId={pageId} versionLabel={versionLabel} />
}

function ReadOnlyPage({ page, pageId, versionLabel }) {
  const _ = useT()
  const app = useApp()
  const { personName, isGuest, labPages } = app
  const [useAsBase, setUseAsBase] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const id = page.id
  // Estado local: se puede mirar todo, pero nada se guarda
  const [tabs, setTabs] = useState(() => tabsFromPage(page))
  const [activeTabs, setActiveTabs] = useState({})
  const [selected, setSelected] = useState(() => (tabsFromPage(page)[`${page.id}::-1`]?.length ? -1 : null))
  const rootRef = useRef(null)
  useReadOnlyFields(rootRef)

  const value = useMemo(() => {
    const mine = (pid) => pid === id
    const key = (pid, f) => `${pid}::${f}`
    const parent = page.parent_id ? (labPages || []).find(p => p.id === page.parent_id) : null
    const node = { id, title: page.title || '', parent_id: page.parent_id || null, children: [] }
    const v = { ...app }
    for (const k of WRITERS) v[k] = noop
    Object.assign(v, {
      readOnly: true,
      readOnlyAuthor: personName(page.autor || page.user_id) || '',
      activeId: id,
      pages: parent ? [{ id: parent.id, title: parent.title || '', children: [node] }] : [node],
      getCanvas: (pid) => (mine(pid) ? page.canvas?.molfile || '' : app.getCanvas(pid)),
      getCanvasSvg: (pid) => (mine(pid) ? page.canvas?.ketcher_svg || '' : app.getCanvasSvg(pid)),
      getTabs: (pid, f) => (mine(pid) ? tabs[key(pid, f)] || [] : app.getTabs(pid, f)),
      getTabsForFrag: (pid, f) => (mine(pid) ? tabs[key(pid, f)] || [] : app.getTabsForFrag(pid, f)),
      getActiveTab: (pid, f) => (mine(pid) ? activeTabs[key(pid, f)] || null : app.getActiveTab(pid, f)),
      setActiveTab: (pid, f, tid) => { if (mine(pid)) setActiveTabs(s => ({ ...s, [key(pid, f)]: tid })) },
      getSelectedFragIndex: (pid) => (mine(pid) ? selected : app.getSelectedFragIndex(pid)),
      selectFragment: (pid, i) => { if (mine(pid)) setSelected(i) },
      // Solo en memoria: para cambiar de ejecución, de núcleo… (no se manda nada al servidor)
      updateTab: (pid, f, tid, patch) => {
        if (!mine(pid)) return
        setTabs(s => ({ ...s, [key(pid, f)]: (s[key(pid, f)] || []).map(t => (t.id === tid ? { ...t, ...patch } : t)) }))
      },
      getDeletedTabTypes: () => [],
      isTabsReady: () => true,
      ensureTabsLoaded: noop,
      getBatchId: (pid) => (mine(pid) ? page.batch_id || null : app.getBatchId(pid)),
      getPageStatus: (pid) => (mine(pid) ? normalizeStatus(page.status) || 'draft' : app.getPageStatus(pid)),
      getPageTags: (pid) => (mine(pid) ? page.tags || [] : app.getPageTags(pid)),
      getBasedOn: (pid) => (mine(pid) ? page.basada_en || null : app.getBasedOn(pid)),
      takeRunBatch: () => '',
    })
    return v
  }, [app, page, id, tabs, activeTabs, selected, labPages, personName])

  const autor = value.readOnlyAuthor || '—'
  const isReaction = page.is_folder === false || (page.is_folder !== true && (!!page.parent_id || !!tabs[`${id}::-1`]?.some(t => t.type === 'reaction-data')))

  return (
    <div className="labpage-full page-readonly" ref={rootRef}>
      <div className="labpage-band" role="note">
        <Eye size={14} aria-hidden="true" />
        <span>
          {versionLabel ? `${versionLabel} · ` : ''}
          {fill(_(isReaction ? 'Reaction by {name}' : 'Page by {name}'), { name: autor })} · {_('read only')}
        </span>
        <span className="labpage-band-actions ro-keep">
          {!versionLabel && (
            <button className="labpage-band-btn" onClick={() => setShowHistory(true)}>
              <History size={13} aria-hidden="true" /> {_('History')}
            </button>
          )}
          {!isGuest && !versionLabel && (
            <button className="labpage-band-btn" onClick={() => setUseAsBase(true)}>
              <Copy size={13} aria-hidden="true" /> {_('Use as base…')}
            </button>
          )}
        </span>
      </div>
      {showHistory && <HistoryDialog pageId={pageId} onClose={() => setShowHistory(false)} />}
      {useAsBase && (
        <UseAsBaseDialog
          source={{ id, title: page.title || '', batch: page.batch_id || '', authorName: autor }}
          onClose={() => setUseAsBase(false)}
        />
      )}

      <AppContext.Provider value={value}>
        <section className="editor">
          <Canvas />
        </section>
        <section className="bottom-panel">
          <BottomPanel />
        </section>
      </AppContext.Provider>
      {!versionLabel && <CommentsSection pageId={pageId} />}
    </div>
  )
}
