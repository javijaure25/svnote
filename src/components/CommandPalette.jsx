import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Search, FileText, Folder, FlaskConical, Zap, CornerDownLeft, Users } from 'lucide-react'
import { useApp } from '../store/AppContext.jsx'
import { parseCanvas } from '../lib/chemistry'
import '../styles/palette.css'
import { tr } from '../i18n.js'
import { statusInfo } from '../lib/status'
import { isFolderNode } from '../lib/tree.js'
import { buildCompounds } from '../lib/moleculeSearch.js'

function flatten(pages, depth = 0, acc = []) {
  for (const p of pages) {
    acc.push({ page: p, depth })
    if (p.children?.length) flatten(p.children, depth + 1, acc)
  }
  return acc
}

const norm = (s) => (s || '').toString().normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/**
 * Paleta de comandos (Ctrl+K): busca páginas, compuestos y acciones.
 * actions: [{ id, label, group, hint?, run }]
 */
export default function CommandPalette({ actions, onClose }) {
  const { pages, recentPageIds = [], openPage, openProject, getCanvas, getTabs, selectFragment, getBatchId, getPageStatus, lang, labPages, labCanvases, loadLabCanvases, personName, openLabPage } = useApp()
  const [query, setQuery] = useState('')
  const [cursor, setCursor] = useState(0)
  const inputRef = useRef(null)
  const listRef = useRef(null)

  useEffect(() => { inputRef.current?.focus() }, [])
  // Las moléculas del laboratorio (los esquemas de los demás) se cargan al abrir
  useEffect(() => { loadLabCanvases?.() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Compuestos de los esquemas de los demás, marcados con de quién son
  const labCompounds = useMemo(() => {
    const out = []
    for (const p of labPages || []) {
      const molfile = labCanvases?.[p.id]
      if (!molfile) continue
      let parsed
      try { parsed = parseCanvas(molfile) } catch { continue }
      const who = personName(p.autor)
      parsed.fragments.forEach((f, i) => {
        out.push({
          id: `labcmp:${p.id}:${i}`,
          label: (/^(Reactant|Product|Reactivo|Producto) \d+$/.test(f.label || '') ? f.formula : f.label) || f.smiles || `#${i + 1}`,
          hint: `${f.formula || ''}${f.formula ? ' · ' : ''}${p.title || ''} · ${who}`,
          search: `${f.label} ${f.smiles} ${f.formula} ${p.title} ${who}`,
          run: () => openLabPage(p.id),
        })
      })
    }
    return out
  }, [labPages, labCanvases, personName, openLabPage])

  // Compuestos: moléculas de los esquemas ya cargados. Con su NOMBRE (de la tabla
  // de reactivos) o su fórmula, nunca «Reactant 1»; y una sola vez por página.
  // Se calculan una vez al abrir la paleta (parsear todos los canvas en cada tecla sería lento).
  const [compounds] = useState(() => {
    const flatPages = flatten(pages).map(({ page }) => page)
    const canvases = {}
    const tabs = []
    for (const page of flatPages) {
      const m = getCanvas(page.id)
      if (m) canvases[page.id] = m
      for (const t of getTabs?.(page.id, -1) || []) tabs.push({ page_id: page.id, frag_idx: -1, tab_type: t.type, data: t.data })
    }
    let list
    try { list = buildCompounds({ pages: flatPages, canvases, tabs }).filter(c => c.source === 'canvas') } catch { list = [] }
    const seen = new Set()
    return list.filter(c => { const k = `${c.cs}::${c.pageId}`; if (seen.has(k)) return false; seen.add(k); return true }).map(c => ({
      id: `cmp:${c.pageId}:${c.fragIdx}`,
      label: c.name || c.formula || c.smiles,
      hint: [c.name ? c.formula : '', c.pageTitle].filter(Boolean).join(' · '),
      search: `${c.name} ${c.smiles} ${c.formula} ${c.pageTitle}`,
      run: () => { openPage(c.pageId); selectFragment(c.pageId, c.fragIdx) },
    }))
  })

  const results = useMemo(() => {
    const q = norm(query.trim())
    const match = (text) => !q || norm(text).includes(q)

    const pageItems = flatten(pages)
      .map(({ page }) => {
        const batch = getBatchId(page.id)
        const isProject = isFolderNode(page)
        // Las reacciones llevan su estado (traducido) junto al batch
        const st = !isProject ? statusInfo(getPageStatus(page.id)).label : ''
        return {
          id: `page:${page.id}`,
          pageId: page.id,
          label: page.title || tr("Untitled"),
          hint: [batch, st].filter(Boolean).join(' · ') || (isProject ? tr('Project') : ''),
          status: !isProject ? statusInfo(getPageStatus(page.id)).value : undefined,
          icon: isProject ? Folder : FileText,
          search: `${page.title} ${batch || ''} ${st}`,
          run: () => (isProject ? openProject(page.id) : openPage(page.id)),
        }
      })
      .filter(p => match(p.search))

    const actionItems = actions
      .filter(a => match(`${a.label} ${a.group || ''}`))
      .map(a => ({ ...a, id: `act:${a.id}`, icon: Zap, hint: a.hint || a.group }))

    const compoundItems = q ? [...compounds, ...labCompounds].filter(c => match(c.search)).map(c => ({ ...c, icon: FlaskConical })) : []

    // Páginas de los demás (solo lectura), con el nombre de quién es
    const labItems = q ? (labPages || [])
      .map(p => {
        const who = personName(p.autor)
        return {
          id: `lab:${p.id}`, label: p.title || '—', icon: Users,
          hint: [p.batch_id, who].filter(Boolean).join(' · '),
          search: `${p.title} ${p.batch_id || ''} ${who}`,
          run: () => openLabPage(p.id),
        }
      })
      .filter(p => match(p.search)) : []

    // Sin búsqueda, «Recientes» (las últimas 10 abiertas) en vez de las primeras del árbol
    const byPage = new Map(pageItems.map(p => [p.pageId, p]))
    const recentItems = q ? [] : recentPageIds.map(id => byPage.get(id)).filter(Boolean).slice(0, 10)
    const groups = [
      { title: tr("Actions"), items: actionItems.slice(0, q ? 12 : 8) },
      { title: tr("Pages"), items: q ? pageItems.slice(0, 20) : (recentItems.length ? [] : pageItems.slice(0, 8)) },
      { title: tr("Recent"), items: recentItems },
      { title: tr("Lab"), items: labItems.slice(0, 12) },
      { title: tr("Compounds"), items: compoundItems.slice(0, 12) },
    ].filter(g => g.items.length)
    if (!q) groups.reverse() // sin búsqueda: primero páginas, luego acciones
    return groups
  }, [query, pages, actions, compounds, labCompounds, labPages, getPageStatus, lang, recentPageIds]) // eslint-disable-line react-hooks/exhaustive-deps

  const flat = results.flatMap(g => g.items)
  const current = Math.min(cursor, Math.max(0, flat.length - 1))

  const runItem = (item) => {
    onClose()
    // Tras cerrar, para que los diálogos que abra la acción reciban el foco
    setTimeout(() => item.run(), 0)
  }

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setCursor(c => Math.min(c + 1, flat.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setCursor(c => Math.max(c - 1, 0)) }
    else if (e.key === 'Enter') { e.preventDefault(); if (flat[current]) runItem(flat[current]) }
    else if (e.key === 'Escape') { e.preventDefault(); onClose() }
  }

  useEffect(() => {
    listRef.current?.querySelector('.palette-item.active')?.scrollIntoView({ block: 'nearest' })
  }, [current])

  let idx = -1
  return createPortal(
    <div className="palette-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="palette" role="dialog" aria-modal="true" aria-label={tr("Search or run")}>
        <div className="palette-input-row">
          <Search size={16} />
          <input
            ref={inputRef}
            className="palette-input"
            placeholder={tr("Search pages, compounds or actions…")}
            value={query}
            onChange={(e) => { setQuery(e.target.value); setCursor(0) }}
            onKeyDown={onKeyDown}
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
          />
          <kbd className="palette-kbd">Esc</kbd>
        </div>
        <div className="palette-list" id="palette-list" ref={listRef} role="listbox">
          {flat.length === 0 && <div className="palette-empty">{tr("No results")}</div>}
          {results.map(group => (
            <div key={group.title} className="palette-group">
              <div className="palette-group-title">{group.title}</div>
              {group.items.map(item => {
                idx++
                const i = idx
                const Icon = item.icon
                return (
                  <div
                    key={item.id}
                    className={`palette-item${i === current ? ' active' : ''}`}
                    role="option"
                    aria-selected={i === current}
                    onMouseEnter={() => setCursor(i)}
                    onMouseDown={(e) => { e.preventDefault(); runItem(item) }}
                  >
                    {Icon && <Icon size={14} className="palette-item-icon" />}
                    <span className="palette-item-label">{item.label}</span>
                    {item.hint && <span className="palette-item-hint">{item.hint}</span>}
                    {i === current && <CornerDownLeft size={12} className="palette-item-enter" />}
                  </div>
                )
              })}
            </div>
          ))}
        </div>
      </div>
    </div>,
    document.body
  )
}
