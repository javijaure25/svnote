import { useState, useRef, useEffect, useMemo } from 'react'
import { Search, Settings, Users, LogOut, ShieldCheck, Languages, Check, Power } from 'lucide-react'
import { useApp } from '../store/AppContext.jsx'
import SettingsModal from './SettingsModal.jsx'
import LabMembers from './LabMembers.jsx'
import CommandPalette from './CommandPalette.jsx'
import SaveIndicator from './SaveIndicator.jsx'
import Popover from './ui/Popover.jsx'
import '../styles/topbar.css'
import '../styles/palette.css'
import { notify, promptDialog } from '../lib/ui'
import { tr } from '../i18n.js'
import { pageIdOfView } from '../lib/routes.js'
import { cerrarSVNote } from '../lib/presencia.js'
import { ancestorsOf, findNodeIn, isFolderNode } from '../lib/tree.js'


/**
 * Barra superior: logo · buscador/paleta de comandos (Ctrl+K) · estado de guardado ·
 * Exportar · avatar. Todas las acciones de los antiguos menús (Archivo, Ver,
 * Proyecto, Reacción, Herramientas) están en la paleta.
 */
export default function TopBar({ setSidebarVisible }) {
  const {
    pages, activeId, addPage, addFolder, renamePage, requestDeletePage, user, signOut,
    exportProject, importProject, openInventory, openMoleculeFinder, openTrash, openHome,
    batchPrefix, lang, setLang,
  } = useApp()
  const isAdmin = user?.role === 'admin'
  // La carpeta abierta, o la carpeta (más cercana) de la reacción abierta
  const currentProject = (() => {
    const id = pageIdOfView(activeId)
    if (!id) return null
    const node = findNodeIn(pages, id)
    return isFolderNode(node) ? node : (ancestorsOf(pages, id)?.slice(-1)[0] || null)
  })()
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [membersOpen, setMembersOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  // Elemento al que se anclan los popovers (null = cerrado)
  const [exportAnchor, setExportAnchor] = useState(null)
  const [userAnchor, setUserAnchor] = useState(null)
  const openFileRef = useRef(null)

  // Ctrl+K (o el evento global) abre la paleta
  useEffect(() => {
    const open = () => setPaletteOpen(true)
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPaletteOpen(v => !v) }
    }
    window.addEventListener('open-command-palette', open)
    const openSettings = () => setSettingsOpen(true)
    window.addEventListener('open-settings', openSettings)
    document.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('open-command-palette', open)
      window.removeEventListener('open-settings', openSettings)
      document.removeEventListener('keydown', onKey)
    }
  }, [])

  const handleSaveAs = () => {
    const data = exportProject()
    const name = (currentProject?.title || 'svnote').replace(/[^a-zA-Z0-9_-]/g, '_')
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${name}.svn`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 5000)
    // Fecha de la última copia (la usa el aviso de Inicio)
    try { localStorage.setItem('svnote-last-export', new Date().toISOString()) } catch { /* sin almacenamiento */ }
    window.dispatchEvent(new Event('svnote-exported'))
  }

  // «Exportar .svn» desde Inicio
  const saveAsRef = useRef(handleSaveAs)
  useEffect(() => { saveAsRef.current = handleSaveAs })
  useEffect(() => {
    const onExport = () => saveAsRef.current()
    window.addEventListener('export-svn', onExport)
    return () => window.removeEventListener('export-svn', onExport)
  }, [])

  const handleOpenFile = () => openFileRef.current?.click()

  const handleFileRead = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = (ev) => {
      try {
        const data = JSON.parse(ev.target.result)
        importProject(data)
      } catch (err) {
        console.error('[TopBar] Error leyendo .svn:', err)
        notify(tr("Error reading the .svn file. Make sure it is a valid SVNote file."), { type: 'error' })
      }
    }
    reader.readAsText(file)
    e.target.value = ''
  }

  const fire = (name) => () => window.dispatchEvent(new Event(name))

  // Acciones de la paleta (las de los 5 menús antiguos + navegación)
  const actions = useMemo(() => [
    { id: 'new-page',     group: tr("File"),      label: tr("New page"),              hint: 'Alt+N', run: () => addPage(activeId) },
    { id: 'new-folder',   group: tr("File"),      label: tr("New project (folder)"),  hint: 'Alt+Shift+N', run: () => addFolder(null) },
    { id: 'open-file',    group: tr("File"),      label: tr("Open .svn file…"),       run: handleOpenFile },
    { id: 'save-svn',     group: tr("Export"),     label: tr("Export as .svn"),        run: handleSaveAs },
    { id: 'export-pdf',   group: tr("Export"),     label: tr("Export PDF"),              run: fire('export-pdf') },
    { id: 'export-csv',   group: tr("Export"),     label: tr("Export CSV data"),        run: fire('export-csv') },
    { id: 'print',        group: tr("File"),      label: tr("Print"),                  run: () => window.print() },
    { id: 'settings',     group: tr("File"),      label: tr("Preferences"),                   run: () => setSettingsOpen(true) },
    { id: 'toggle-side',  group: tr('View'),          label: tr("Show/hide sidebar"), hint: 'Ctrl+B', run: () => setSidebarVisible(v => !v) },
    { id: 'fullscreen',   group: tr('View'),          label: tr("Full screen"),         run: () => document.documentElement.requestFullscreen?.() },
    { id: 'home',         group: tr('Go to'),         label: tr("Home"),                    run: () => openHome?.() },
    { id: 'trash',        group: tr('Go to'),         label: tr("Trash"),                  run: () => openTrash() },
    { id: 'rename-proj',  group: tr('Project'),     label: tr("Rename current project"), run: async () => {
      if (!currentProject) { notify(tr("First open a page of a project."), { type: 'warning' }); return }
      const name = await promptDialog({ title: tr("Rename project"), label: tr("Project name"), defaultValue: currentProject.title, confirmLabel: tr("Rename") })
      if (name !== null && name.trim()) renamePage(currentProject.id, name.trim())
    } },
    { id: 'add-page',     group: tr('Project'),     label: tr("Add page to the project"), run: () => addPage(activeId) },
    { id: 'del-proj',     group: tr('Project'),     label: tr("Delete current project"),  run: () => {
      if (!currentProject) { notify(tr("First open a page of a project."), { type: 'warning' }); return }
      requestDeletePage(currentProject.id)
    } },
    { id: 'edit-canvas',  group: tr("Reaction"),     label: tr("Edit structure (Ketcher)"), run: fire('open-ketcher') },
    { id: 'scale',        group: tr('Tools'), label: tr("Scale calculator"),     run: fire('open-scale-calc') },
    { id: 'finder',       group: tr('Tools'), label: tr("Molecule finder"),     run: () => openMoleculeFinder() },
    { id: 'inventory',    group: tr('Tools'), label: tr("Compound inventory"),  run: () => openInventory() },
    { id: 'lab-inv',      group: tr('Tools'), label: tr("Lab inventory"), run: fire('open-lab-inventory') },
    { id: 'snippets',     group: tr('Tools'), label: tr("My snippets"),              run: fire('open-snippets') },
    { id: 'members',      group: tr('Account'),       label: tr("Lab members"),  run: () => setMembersOpen(true) },
    { id: 'signout',      group: tr('Account'),       label: tr("Sign out"),             run: () => signOut() },
    { id: 'close-svnote', group: tr('Account'),       label: tr("Close SVNote"),         run: () => cerrarSVNote() },
  ], [activeId, currentProject, pages, lang]) // eslint-disable-line react-hooks/exhaustive-deps

  const name = user?.full_name || user?.user_metadata?.full_name || user?.email?.split('@')[0] || tr('User')
  const initial = name.charAt(0).toUpperCase()

  return (
    <>
      <header className="topbar">
        <div className="brand" aria-label="SVNote" translate="no">
          <svg className="brand-logo" width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5 20.5 7.5v9L12 21.5 3.5 16.5v-9z" fill="#13795B"></path><path d="M12 7.5 16 9.8v4.4L12 16.5 8 14.2V9.8z" fill="#FFFFFF"></path></svg>
          <span className="brand-name">SVNote</span>
        </div>

        <button className="topbar-search" onClick={() => setPaletteOpen(true)} aria-label={tr("Search or run (Ctrl+K)")}>
          <Search size={14} />
          <span className="topbar-search-text">{tr("Search pages, compounds or actions…")}</span>
          <kbd className="topbar-search-kbd">Ctrl K</kbd>
        </button>

        <div className="topbar-right">
          <SaveIndicator />
          <button className="topbar-ghost" onClick={(e) => { const el = e.currentTarget; setExportAnchor(a => a ? null : el) }}>
            <svg className="i" width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11m-5-5 5 5 5-5M5 20h14"></path></svg>
            <span>{tr("Export")}</span>
          </button>
          <button
            className="topbar-avatar"
            onClick={(e) => { const el = e.currentTarget; setUserAnchor(a => a ? null : el) }}
            aria-label={`${tr('Account')}: ${name}`}
            title={user?.email || name}
          >
            <span className="topbar-avatar-dot">{initial}</span>
          </button>
        </div>
      </header>

      {exportAnchor && (
        <Popover anchorEl={exportAnchor} onClose={() => setExportAnchor(null)} align="end" width={220}>
          <div className="ui-popover-title">{tr("Export")}</div>
          <button className="ui-popover-item" onClick={() => { setExportAnchor(null); handleSaveAs() }}>{tr("Whole project (.svn)")}</button>
          <button className="ui-popover-item" onClick={() => { setExportAnchor(null); fire('export-pdf')() }}>{tr("PDF report")}</button>
          <button className="ui-popover-item" onClick={() => { setExportAnchor(null); fire('export-csv')() }}>{tr("CSV data")}</button>
          <button className="ui-popover-item" onClick={() => { setExportAnchor(null); handleOpenFile() }}>{tr("Import .svn…")}</button>
        </Popover>
      )}

      {userAnchor && (
        <Popover anchorEl={userAnchor} onClose={() => setUserAnchor(null)} align="end" width={240}>
          <div className="topbar-user-head">
            <div className="topbar-user-name">{name}</div>
            <div className="topbar-user-email">{user?.email}</div>
            {batchPrefix && (
              <div className="topbar-user-prefix">{tr('Batch prefix')}: <strong>{batchPrefix}</strong></div>
            )}
          </div>
          <button className="ui-popover-item" onClick={() => { setUserAnchor(null); setSettingsOpen(true) }}><Settings size={14} /> {tr("Preferences")}</button>
          {isAdmin && (
            <button className="ui-popover-item" onClick={() => { setUserAnchor(null); window.open('/admin', '_blank') }}><ShieldCheck size={14} /> {tr("Administration")}</button>
          )}
          <button className="ui-popover-item" onClick={() => { setUserAnchor(null); setMembersOpen(true) }}><Users size={14} /> {tr("Lab members")}</button>
          <div className="topbar-user-sep" role="separator" />
          <div className="topbar-user-label"><Languages size={14} /> {tr("Language")}</div>
          <div role="group" aria-label={tr("Language")}>
            {[['es', 'Español'], ['en', 'English']].map(([code, label]) => (
              <button
                key={code}
                className="ui-popover-item topbar-user-lang"
                aria-pressed={lang === code}
                onClick={() => { if (lang !== code) setLang(code) }}
              >
                <span className="topbar-user-check">{lang === code && <Check size={14} />}</span> {label}
              </button>
            ))}
          </div>
          <div className="topbar-user-sep" role="separator" />
          <button className="ui-popover-item" onClick={() => { setUserAnchor(null); signOut() }}><LogOut size={14} /> {tr("Sign out")}</button>
          {/* Apaga SVNote del todo (guarda lo pendiente y apaga el servidor) */}
          <button className="ui-popover-item" data-testid="cerrar-svnote" onClick={() => { setUserAnchor(null); cerrarSVNote() }}><Power size={14} /> {tr("Close SVNote")}</button>
        </Popover>
      )}

      <input
        ref={openFileRef}
        type="file"
        accept=".svn"
        style={{ display: 'none' }}
        onChange={handleFileRead}
      />

      {paletteOpen && <CommandPalette actions={actions} onClose={() => setPaletteOpen(false)} />}
      {settingsOpen && <SettingsModal onClose={() => setSettingsOpen(false)} />}
      {membersOpen && <LabMembers onClose={() => setMembersOpen(false)} />}
    </>
  )
}
