import { useEffect, useMemo, useState } from 'react'
import { Home, Clock, CheckSquare, ShieldCheck, Download, FileText, FlaskConical, Folder } from 'lucide-react'
import { useApp } from '../store/AppContext.jsx'
import { statusInfo } from '../lib/status'
import { isFolderNode } from '../lib/tree.js'
import '../styles/home.css'
import { tr, trf } from '../i18n.js'

function flatten(pages, parent = null, acc = []) {
  for (const p of pages) {
    acc.push({ ...p, parentTitle: parent?.title || null })
    if (p.children?.length) flatten(p.children, p, acc)
  }
  return acc
}

const BACKUP_KEY = 'svnote-last-export'
const BACKUP_DAYS = 7

function daysSince(iso) {
  if (!iso) return null
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return null
  return Math.floor((Date.now() - t) / 86400000)
}

export default function HomeView() {
  const {
    pages, recentPageIds, openPage, selectFragment, setActiveTab,
    fetchTaskTabs, getPageStatus, getBatchId, user,
  } = useApp()
  const [taskTabs, setTaskTabs] = useState(null)   // null = cargando
  const [tasksError, setTasksError] = useState(false)
  const [lastExport, setLastExport] = useState(() => {
    try { return localStorage.getItem(BACKUP_KEY) } catch { return null }
  })

  useEffect(() => {
    let alive = true
    // Nunca «Cargando…» para siempre: como mucho 8 s
    const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error(tr("Timed out (8 s)"))), 8000))
    Promise.race([fetchTaskTabs(), timeout])
      .then(t => { if (alive) setTaskTabs(t || []) })
      .catch(e => {
        console.error('[Inicio] Error cargando tareas:', e)
        if (alive) { setTasksError(true); setTaskTabs([]) }
      })
    const onExport = () => { try { setLastExport(localStorage.getItem(BACKUP_KEY)) } catch { /* nada */ } }
    window.addEventListener('svnote-exported', onExport)
    return () => { alive = false; window.removeEventListener('svnote-exported', onExport) }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const all = useMemo(() => flatten(pages), [pages])
  const byId = useMemo(() => Object.fromEntries(all.map(p => [p.id, p])), [all])

  // «Recientes» = las últimas 10 páginas abiertas (reacciones y carpetas)
  const recent = recentPageIds.map(id => byId[id]).filter(Boolean).slice(0, 10)
  // Si aún no hay historial, sugerir las últimas reacciones del árbol
  const suggestions = recent.length ? recent : all.filter(p => !isFolderNode(p)).slice(-6).reverse()

  const pending = useMemo(() => {
    if (!taskTabs) return null
    const out = []
    taskTabs.forEach(tt => {
      if (!byId[tt.pageId]) return
      ;(tt.data.tasks || []).filter(t => !t.done && t.text?.trim()).forEach(t => {
        out.push({ ...t, pageId: tt.pageId, fragIdx: tt.fragIdx, tabId: tt.tabId, pageTitle: byId[tt.pageId].title })
      })
    })
    const po = { alta: 0, media: 1, baja: 2 }
    return out.sort((a, b) => (po[a.priority] ?? 1) - (po[b.priority] ?? 1) || String(a.date || '9').localeCompare(String(b.date || '9')))
  }, [taskTabs, byId])

  const goTask = (t) => {
    openPage(t.pageId)
    selectFragment(t.pageId, t.fragIdx)
    setActiveTab(t.pageId, t.fragIdx, t.tabId)
  }

  const days = daysSince(lastExport)
  const backupDue = days === null || days >= BACKUP_DAYS
  const name = user?.user_metadata?.full_name?.split(' ')[0] || ''

  return (
    <div className="home">
      <header className="home-header">
        <h1 className="home-title"><Home size={22} /> {name ? trf('Hello, {name}', { name }) : tr('Home')}</h1>
      </header>

      <div className={`home-backup${backupDue ? ' due' : ''}`} role={backupDue ? 'alert' : 'status'}>
        <ShieldCheck size={18} />
        <div className="home-backup-text">
          {days === null
            ? tr("You have not made any backup from this browser yet.")
            : backupDue
              ? trf("Your last backup is {days} days old.", { days })
              : (days === 0 ? tr('Last backup: less than a day ago.') : trf(days === 1 ? 'Last backup: {n} day ago.' : 'Last backup: {n} days ago.', { n: days }))}
          <span className="home-backup-sub"> {tr("Download the whole project to an .svn file, just in case.")}</span>
        </div>
        <button className={`ui-btn ${backupDue ? 'ui-btn-primary' : ''}`} onClick={() => window.dispatchEvent(new Event('export-svn'))}>
          <Download size={14} /> {tr("Export .svn")}
        </button>
      </div>

      <section className="home-section">
        <h2 className="home-section-title"><Clock size={15} /> {tr("Recent")}</h2>
        {suggestions.length === 0 ? (
          <div className="home-empty">
            {tr("There are no reactions yet. Use")} <strong><FlaskConical size={12} /> {tr("New reaction")}</strong> {tr("in the sidebar.")}
          </div>
        ) : (
          <div className="home-cards">
            {suggestions.map(p => {
              const folder = isFolderNode(p)
              const st = statusInfo(getPageStatus(p.id))
              const batch = getBatchId(p.id)
              // Sin «·» sueltos: solo se unen las partes que existen
              const meta = folder
                ? [tr('Folder'), p.parentTitle].filter(Boolean)
                : [batch, p.parentTitle].filter(Boolean)
              return (
                <button key={p.id} className="home-card" onClick={() => openPage(p.id)} title={p.title}>
                  <div className="home-card-top">
                    {folder ? <Folder size={14} /> : <FileText size={14} />}
                    <span className="home-card-title">{p.title || tr("Untitled")}</span>
                  </div>
                  <div className="home-card-meta">
                    {!folder && <><span className="status-dot" style={{ background: st.color }} /> {st.label}</>}
                    {meta.length > 0 && <span className={folder ? '' : 'mono'}>{folder ? '' : ' · '}{meta.join(' · ')}</span>}
                  </div>
                </button>
              )
            })}
          </div>
        )}
      </section>

      <section className="home-section">
        <h2 className="home-section-title"><CheckSquare size={15} /> {tr("Pending tasks")}</h2>
        {tasksError ? (
          <div className="home-empty home-empty-error" role="alert">{tr("The tasks could not be loaded.")}</div>
        ) : pending === null ? (
          <div className="home-empty">{tr("Loading tasks…")}</div>
        ) : pending.length === 0 ? (
          <div className="home-empty">{tr("You have no pending tasks.")}</div>
        ) : (
          <ul className="home-tasks">
            {pending.slice(0, 15).map(t => (
              <li key={`${t.tabId}:${t.id}`}>
                <button className="home-task" onClick={() => goTask(t)}>
                  <span className={`home-task-prio prio-${t.priority || 'media'}`} aria-label={`Prioridad ${t.priority || 'media'}`} />
                  <span className="home-task-text">{t.text}</span>
                  {t.date && <span className="home-task-date mono">{t.date}</span>}
                  <span className="home-task-page">{t.pageTitle || tr("Untitled")}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
