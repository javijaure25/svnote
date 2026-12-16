import { useState, useEffect, lazy, Suspense } from 'react'
import { db } from './lib/storage'
import { AppProvider, useApp } from './store/AppContext.jsx'
import Auth from './pages/Auth.jsx'
import TopBar from './components/TopBar.jsx'
import Sidebar from './components/Sidebar.jsx'
import Canvas from './components/Canvas.jsx'
import BottomPanel from './components/BottomPanel.jsx'
import CommentsSection from './components/CommentsSection.jsx'
import StatusBar from './components/StatusBar.jsx'
const ExportPDF = lazy(() => import('./components/ExportPDF.jsx'))
import SaveErrorBanner from './components/SaveErrorBanner.jsx'
import { DamagedPagesBanner, DamagedPageView } from './components/DamagedPages.jsx'
const TrashView = lazy(() => import('./components/TrashView.jsx'))
const SpectraView = lazy(() => import('./components/SpectraView.jsx'))
import HomeView from './components/HomeView.jsx'
const ScaleCalculator = lazy(() => import('./components/ScaleCalculator.jsx'))
const InventoryView = lazy(() => import('./components/inventory/InventoryView.jsx'))
import ProjectView from './components/ProjectView.jsx'
const LabInventoryModal = lazy(() => import('./components/LabInventoryModal.jsx'))
const MoleculeFinder = lazy(() => import('./components/MoleculeFinder.jsx'))
const SnippetManagerModal = lazy(() => import('./components/SnippetManagerModal.jsx'))
const AdminPanel = lazy(() => import('./pages/AdminPanel.jsx'))
import LabPageView from './components/LabPageView.jsx'
import InvitationPage from './pages/InvitationPage.jsx'
import './styles/layout.css'
import { tr } from './i18n.js'
import { notify } from './lib/ui'
import { runsToCsv, csvFileName } from './lib/export/csv.js'
import { downloadText } from './components/inventory/containers.js'


function findPage(pages, id) {
  for (const p of pages) {
    if (p.id === id) return p
    const found = findPage(p.children, id)
    if (found) return found
  }
  return null
}

function AppInner() {
  const [sidebarVisible, setSidebarVisible] = useState(true)
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    try {
      const w = parseInt(localStorage.getItem('svnote-sidebar-width') || '', 10)
      return Number.isFinite(w) ? Math.min(400, Math.max(160, w)) : 240
    } catch { return 240 }
  })
  useEffect(() => {
    try { localStorage.setItem('svnote-sidebar-width', String(sidebarWidth)) } catch { /* sin almacenamiento */ }
  }, [sidebarWidth])

  const handleSidebarResizeStart = (e) => {
    e.preventDefault()
    const startX = e.clientX
    const startWidth = sidebarWidth
    const onMove = (e) => {
      const newWidth = Math.min(400, Math.max(160, startWidth + (e.clientX - startX)))
      setSidebarWidth(newWidth)
    }
    const onUp = () => {
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseup', onUp)
    }
    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseup', onUp)
  }
  const [showPDF, setShowPDF] = useState(false)
  const [showScaleCalc, setShowScaleCalc] = useState(false)
  const [showLabInventory, setShowLabInventory] = useState(false)
  const [showSnippets, setShowSnippets] = useState(false)
  const { pages, activeId, addPage, addFolder, pageReloadTick, getTabs } = useApp()
  const isProjectTab    = activeId?.startsWith('__project__::')
  const projectId       = isProjectTab ? activeId.slice('__project__::'.length) : null
  const isMolFinderTab      = activeId === '__molecule_finder__'
  const isTrashTab          = activeId === '__trash__'
  const isHomeTab           = activeId === '__home__' || !activeId
  const isSpectraTab        = activeId === '__spectra__'
  // Página de otra persona del laboratorio (solo lectura)
  const isLabTab            = activeId?.startsWith('__lab__::')
  const labPageId           = isLabTab ? activeId.slice('__lab__::'.length) : null
  const isPageViewRaw = activeId !== '__inventory__' && !isProjectTab && !isMolFinderTab && !isTrashTab && !isHomeTab && !isSpectraTab && !isLabTab
  // Una página dañada (no se pudo leer) no abre el editor: se explica cómo recuperarla
  const damagedId = isPageViewRaw ? activeId : projectId
  const isDamaged = !!damagedId && !!findPage(pages, damagedId)?.danada
  const isPageView = isPageViewRaw && !isDamaged

  useEffect(() => {
    const active = activeId ? findPage(pages, activeId) : null
    document.title = active ? `${active.title} — SVNote` : 'SVNote'
  }, [activeId, pages])

  // «Exportar datos CSV» descarga las ejecuciones de la reacción abierta, o avisa
  useEffect(() => {
    const exportCsv = () => {
      const page = activeId ? findPage(pages, activeId) : null
      const rxTab = page ? (getTabs(activeId, -1) || []).find(t => (t.type === 'reaction-data' || t.type === 'table') && (t.data?.runs || t.data?.entries || t.data?.rows)) : null
      const csv = rxTab ? runsToCsv(rxTab.data, tr) : ''
      if (!csv) {
        notify(tr("Nothing to export: open a reaction with data in its reaction table."), { type: 'warning' })
        return
      }
      downloadText(csv, csvFileName(page.title))
      notify(tr("CSV downloaded."), { type: 'success' })
    }
    window.addEventListener('export-csv', exportCsv)
    return () => window.removeEventListener('export-csv', exportCsv)
  }, [activeId, pages, getTabs])

  useEffect(() => {
    const on = (ev, fn) => {
      window.addEventListener(ev, fn)
      return () => window.removeEventListener(ev, fn)
    }
    const offs = [
      on('export-pdf',         () => setShowPDF(true)),
      on('open-scale-calc',    () => setShowScaleCalc(true)),
      on('open-lab-inventory', () => setShowLabInventory(true)),
      on('open-snippets',      () => setShowSnippets(true)),
    ]
    return () => offs.forEach(off => off())
  }, [])

  useEffect(() => {
    const handler = (e) => {
      const key = e.key.toLowerCase()
      // Ctrl+N, Ctrl+Shift+N y Ctrl+W son de Chrome (no llegan a la página).
      // Nueva reacción: Alt+N · Nueva carpeta: Alt+Shift+N
      if (e.altKey && !e.ctrlKey && !e.metaKey && key === 'n') {
        e.preventDefault()
        if (e.shiftKey) addFolder(null); else addPage(activeId)
      } else if (e.ctrlKey && key === 'b') {
        e.preventDefault(); setSidebarVisible(v => !v)
      }
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [activeId, addPage, addFolder])

  return (
    <div className="app">
      <TopBar setSidebarVisible={setSidebarVisible} />
      <SaveErrorBanner />
      <DamagedPagesBanner />
      <div
        className="app-body"
        style={!sidebarVisible ? { gridTemplateColumns: '1fr' } : { gridTemplateColumns: `${sidebarWidth}px 1fr` }}
      >
        {sidebarVisible && (
          <aside className="sidebar" style={{ width: sidebarWidth }}>
            <Sidebar />
            <div className="sidebar-resize-handle" onMouseDown={handleSidebarResizeStart} />
          </aside>
        )}
        <main className="main">
          {/* Único scroll vertical de la zona derecha: Canvas arriba y BottomPanel
              debajo, en flujo normal. La barra de pestañas del BottomPanel es sticky. */}
          <div className="main-scroll">
            <Suspense fallback={null}>
            {isPageView ? (
              <>
                <section className="editor">
                  <Canvas key={`cv-${pageReloadTick}`} />
                </section>
                <section className="bottom-panel">
                  <BottomPanel key={`bp-${pageReloadTick}`} />
                </section>
                <CommentsSection pageId={activeId} />
              </>
            ) : isLabTab ? (
              // La página de otra persona se ve igual que una propia (solo lectura)
              <LabPageView key={labPageId} pageId={labPageId} />
            ) : (
              <section className="editor editor--fill">
                {isDamaged
                  ? <DamagedPageView pageId={damagedId} />
                  : isTrashTab
                  ? <TrashView />
                  : isHomeTab
                  ? <HomeView />
                  : isSpectraTab
                  ? <SpectraView />
                  : activeId === '__inventory__'
                  ? <InventoryView />
                  : isProjectTab
                    ? <ProjectView projectId={projectId} />
                    : <MoleculeFinder />
                }
              </section>
            )}
            </Suspense>
          </div>
        </main>
      </div>
      <StatusBar />
      <Suspense fallback={null}>
      {showPDF       && <ExportPDF        onClose={() => setShowPDF(false)} />}
      {showScaleCalc && <ScaleCalculator  onClose={() => setShowScaleCalc(false)} />}
      {showLabInventory && <LabInventoryModal onClose={() => setShowLabInventory(false)} />}
      {showSnippets     && <SnippetManagerModal onClose={() => setShowSnippets(false)} />}
      </Suspense>
    </div>
  )
}

export default function App() {
  const [session, setSession] = useState(undefined)
  const [isAdmin, setIsAdmin] = useState(false)
  // Id del usuario cuyo perfil ya se comprobó (admin / bloqueado)
  const [checkedFor, setCheckedFor] = useState(null)
  const [blockedNotice, setBlockedNotice] = useState('')

  useEffect(() => {
    db.auth.getSession().then(({ data: { session } }) => {
      setSession(session)
    })
    const { data: { subscription } } = db.auth.onAuthStateChange((_event, session) => {
      setSession(session)
    })
    return () => subscription.unsubscribe()
  }, [])

  useEffect(() => {
    const uid = session?.user?.id
    if (!uid) return
    ;(async () => {
      // select('*'): si la columna blocked no existe no da 400, simplemente no viene
      const { data, error } = await db.from('profiles').select('*').eq('id', uid).maybeSingle()
      if (error) console.error('[App] Error leyendo el perfil:', error)
      if (data?.blocked === true) {
        setBlockedNotice(tr("This account is blocked. Contact the lab administrator."))
        await db.auth.signOut()
        return
      }
      setBlockedNotice('')
      setIsAdmin(data?.is_admin === true)
      setCheckedFor(uid)
    })()
  }, [session?.user?.id])

  const adminChecked = !session?.user || checkedFor === session.user.id

  // /invitacion/<token> → crear la cuenta (con o sin sesión abierta)
  const [invToken, setInvToken] = useState(() => {
    const m = /^\/invitacion\/([^/?#]+)/.exec(window.location.pathname)
    return m ? decodeURIComponent(m[1]) : null
  })
  if (invToken) {
    return <InvitationPage token={invToken} onDone={() => { window.history.replaceState(null, '', '/'); setInvToken(null) }} />
  }

  if (session === undefined || !adminChecked) {
    return (
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        height: '100vh', color: 'var(--text-muted)', fontSize: 14
      }}>
        {tr("Loading...")}
      </div>
    )
  }

  if (!session) return <Auth notice={blockedNotice} />

  const isAdminRoute   = window.location.pathname === '/admin'
  const forceNotebook  = new URLSearchParams(window.location.search).has('notebook')

  if (isAdminRoute || (isAdmin && !forceNotebook)) return <Suspense fallback={null}><AdminPanel session={session} /></Suspense>

  return (
    <AppProvider session={session}>
      <AppInner />
    </AppProvider>
  )
}