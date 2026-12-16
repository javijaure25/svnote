import { useEffect, useMemo, useState } from 'react'
import { Activity, CornerDownRight, Download } from 'lucide-react'
import { useApp } from '../store/AppContext.jsx'
import '../styles/trash.css'
import { tr, localeOf } from '../i18n.js'
import { useT } from '../store/useT'
import { tabTypeLabel } from '../lib/tabTypes'
import { parseCanvas } from '../lib/chemistry'
import { requestSpectrumFocus } from '../lib/nmrData.js'
import { typeOfFile, groupOf, FILE_TYPES } from '../lib/instrumentFiles'
import { downloadAttachment } from '../lib/attachments'
import { iconForType } from '../lib/fileIcons'
import '../styles/fileattach.css'
import OpenWithButton from './OpenWith.jsx'
import { db } from '../lib/storage'
import { subscriptFormula } from './useFragmentNames'

// Pestañas de las que se listan los archivos (las de análisis)
const TABS_WITH_FILES = new Set(['rmn', 'scope', 'ir', 'ms', 'uvvis', 'cv', 'dsc', 'tga', 'hplc', 'gc', 'gpc', 'xray'])
const TAB_LABELS = { ir: 'IR', ms: 'MS', uvvis: 'UV-Vis', cv: 'CV', dsc: 'DSC', tga: 'TGA', hplc: 'HPLC', gc: 'GC' }

// Archivos adjuntos dentro de los datos de una pestaña (objetos con nombre y dirección)
function findFiles(value, acc = []) {
  if (!value || typeof value !== 'object') return acc
  if (Array.isArray(value)) { value.forEach(v => findFiles(v, acc)); return acc }
  if (typeof value.name === 'string' && (value.path || value.dataUrl)) { acc.push(value); return acc }
  for (const k of Object.keys(value)) if (k !== 'dataUrl') findFiles(value[k], acc)
  return acc
}

function flatten(pages, acc = []) {
  for (const p of pages) { acc.push(p); if (p.children?.length) flatten(p.children, acc) }
  return acc
}

/**
 * Espectros: lista de los ARCHIVOS de los equipos (ya no hay visor): nombre,
 * tipo, fecha y reacción o molécula, con «Abrir con…», «Ir a la reacción» y «Descargar».
 * De TODAS las páginas (pestañas y dibujos se piden al servidor de una vez); lo que
 * hay en memoria manda, porque puede no haberse guardado aún.
 */
export default function SpectraView() {
  const _ = useT()
  const { pages, tabsByFrag, openPage, selectFragment, setActiveTab, getCanvas, user } = useApp()
  const [server, setServer] = useState(null) // { tabs: { 'pagina::frag': [tab] }, canvases: { pagina: molfile } }

  useEffect(() => {
    if (!user) return
    let alive = true
    Promise.all([
      db.from('tabs_data').select('*').eq('user_id', user.id),
      db.from('canvases').select('page_id, molfile').eq('user_id', user.id),
    ]).then(([{ data: tabRows }, { data: cvRows }]) => {
      if (!alive) return
      const tabs = {}
      for (const t of tabRows || []) {
        if (t.deleted_at || !TABS_WITH_FILES.has(t.tab_type)) continue
        ;(tabs[`${t.page_id}::${t.frag_idx}`] ||= []).push({ id: t.id, type: t.tab_type, data: t.data })
      }
      const canvases = {}
      for (const c of cvRows || []) if (c.molfile) canvases[c.page_id] = c.molfile
      setServer({ tabs, canvases })
    }).catch(e => { console.error('[Espectros] No se pudieron pedir las pestañas:', e); if (alive) setServer({ tabs: {}, canvases: {} }) })
    return () => { alive = false }
  }, [user])

  const items = useMemo(() => {
    const titles = Object.fromEntries(flatten(pages).map(p => [p.id, p.title]))
    const frags = {}
    const fragName = (pageId, idx) => {
      if (idx < 0) return tr('Reaction')
      if (!(pageId in frags)) {
        try { frags[pageId] = parseCanvas(getCanvas(pageId) || server?.canvases?.[pageId] || '').fragments || [] } catch { frags[pageId] = [] }
      }
      const f = frags[pageId].find(x => x.idx === idx)
      return f ? `${f.label}${f.formula ? ` (${subscriptFormula(f.formula)})` : ''}` : tr('Molecule')
    }
    const out = []
    // Las del servidor y, encima, las de memoria (por id de pestaña)
    const all = {}
    for (const [key, tabs] of Object.entries(server?.tabs || {})) all[key] = new Map(tabs.map(t => [t.id, t]))
    for (const [key, tabs] of Object.entries(tabsByFrag || {})) {
      const m = (all[key] ||= new Map())
      for (const t of tabs || []) m.set(t.id, t)
    }
    Object.entries(all).forEach(([key, tabMap]) => {
      const tabs = [...tabMap.values()]
      const [pageId, fragStr] = key.split('::')
      if (!(pageId in titles)) return
      const fragIdx = Number(fragStr)
      tabs.forEach(tab => {
        if (!TABS_WITH_FILES.has(tab.type)) return
        findFiles(tab.data).forEach((f, i) => {
          const type = typeOfFile(f, tab.type)
          out.push({
            key: `${tab.id}:${i}:${f.id || f.name}`,
            name: f.name,
            file: f,
            type,
            group: groupOf(type, tab.type),
            date: f.uploadedAt || '',
            pageId, fragIdx, tabId: tab.id,
            page: titles[pageId] || tr('Untitled'),
            where: `${fragName(pageId, fragIdx)} · ${tab.type === 'rmn' ? tr('NMR') : (TAB_LABELS[tab.type] || tr(tabTypeLabel(tab.type)))}`,
          })
        })
      })
    })
    return out.sort((a, b) => String(b.date).localeCompare(String(a.date)))
  }, [pages, tabsByFrag, getCanvas, server])

  // «Ir a la reacción»: su molécula y su pestaña, con el archivo resaltado
  const go = (it) => {
    requestSpectrumFocus(it.tabId, it.file.id || it.name)
    openPage(it.pageId)
    selectFragment(it.pageId, it.fragIdx)
    setActiveTab(it.pageId, it.fragIdx, it.tabId)
  }
  const fmtDate = (iso) => { try { return iso ? new Date(iso).toLocaleDateString(localeOf()) : '' } catch { return '' } }

  return (
    <div className="trash-view">
      <header className="trash-header">
        <h1 className="trash-title"><Activity size={20} /> {tr("Spectra")}</h1>
        <p className="trash-sub">{_('Instrument files (NMR, IR, MS…) attached to your pages.')}</p>
      </header>
      {items.length === 0 ? (
        <div className="trash-empty">{server ? _('There are no instrument files in your pages yet. Attach them in the NMR, IR or MS tab of a reaction.') : _('Loading…')}</div>
      ) : (
        <ul className="trash-list">
          {items.map(it => {
            const Icon = iconForType(it.type)
            return (
              <li key={it.key} className="trash-item spectra-item" data-ftype={it.type}>
                <Icon size={16} className="trash-item-icon" />
                <div className="trash-item-main">
                  <div className="trash-item-title mono">{it.name}</div>
                  <div className="trash-item-meta">
                    {_(FILE_TYPES[it.type]?.name || 'Other')}{it.date ? ` · ${fmtDate(it.date)}` : ''} · {it.page} · {it.where}
                  </div>
                </div>
                <div className="file-actions">
                  {it.file.path && <OpenWithButton file={it.file} group={it.group} />}
                  <button className="fa-icon-btn spectra-go" title={_('Go to the reaction')} aria-label={_('Go to the reaction')} onClick={() => go(it)}>
                    <CornerDownRight size={14} />
                  </button>
                  <button className="fa-icon-btn" title={_('Download')} aria-label={`${_('Download')} ${it.name}`} onClick={() => downloadAttachment(it.file)}>
                    <Download size={14} />
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
