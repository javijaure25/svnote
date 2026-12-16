import { useMemo, useState, useEffect, useCallback } from 'react'
import {
  Search, PlusCircle, MapPin, FileText, FlaskConical, Info,
  AlertTriangle, ListChecks, MinusCircle, Trash2, X, ExternalLink, Download, Upload, Link2,
} from 'lucide-react'
import { useApp } from '../../store/AppContext.jsx'
import { notify, confirmDialog, promptDialog } from '../../lib/ui'
import { storeFile, openAttachment, downloadAttachment, canOpen } from '../../lib/attachments'
import Popover from '../ui/Popover.jsx'
import CompoundSearch from './CompoundSearch.jsx'
import SynthesizedView from './SynthesizedView.jsx'
import { ConsumeDialog } from '../LabInventoryModal.jsx'
import ContainerForm from './ContainerForm.jsx'
import { LocationTree, LocationPicker } from './LocationTree.jsx'
import { useLocations } from './useLocations'
import { UNITS, unitLabel, emptyContainer, norm, stockBadge, stockFraction, containersToCsv, downloadText, printContainers } from './containers'
import '../../styles/inventoryview.css'
import { tr, trf, decSep } from '../../i18n.js'

const NAV = [
  // Las etiquetas son claves en inglés: se traducen al pintarlas
  { id: 'buscar', label: 'Search', icon: Search },
  { id: 'anadir', label: 'Add container', icon: PlusCircle },
  { id: 'ubicaciones', label: 'Locations', icon: MapPin },
  { id: 'fichas', label: 'Safety data sheets and files', icon: FileText },
  { id: 'sintetizados', label: 'Synthesized compounds', icon: FlaskConical },
]
const SEL_KEY = 'svnote-inventario-seleccion'
const fmtQty = (n) => { const x = parseFloat(n); return Number.isFinite(x) ? String(Math.round(x * 1000) / 1000).replace('.', decSep()) : '—' }

/**
 * Inventario estilo ChemInventory, con el tema claro de SVNote.
 * Datos: los contenedores del inventario (AppContext) + el árbol de ubicaciones.
 */
export default function InventoryView() {
  const { labInventory, addInventoryItem, updateInventoryItem, removeInventoryItem, getReagentCatalog } = useApp()
  const loc = useLocations(labInventory)
  const [view, setView] = useState(tr("search"))

  // ── Mi selección (se recuerda en este navegador) ──
  const [selection, setSelection] = useState(() => {
    try { return new Set(JSON.parse(localStorage.getItem(SEL_KEY) || '[]')) } catch { return new Set() }
  })
  useEffect(() => { try { localStorage.setItem(SEL_KEY, JSON.stringify([...selection])) } catch { /* sin localStorage */ } }, [selection])
  const toggleSel = (id) => setSelection(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const selectedItems = labInventory.filter(it => selection.has(it.id))
  const [selAnchor, setSelAnchor] = useState(null)

  // ── Ficha (panel lateral) ──
  const [detailId, setDetailId] = useState(null)
  const detail = labInventory.find(it => it.id === detailId) || null
  const [consuming, setConsuming] = useState(null)
  const [focusLocation, setFocusLocation] = useState(null)

  const consume = (item, qty) => {
    const curr = parseFloat(item.currentAmount)
    const next = Math.max(0, (Number.isFinite(curr) ? curr : 0) - qty) // «Consumir» nunca baja de 0
    updateInventoryItem(item.id, { currentAmount: String(Math.round(next * 1000) / 1000) })
    const after = stockBadge({ ...item, currentAmount: String(next) })
    if (after === 'empty') notify(trf("«{name}» is out of stock.", { name: item.name }), { type: 'warning' })
    else if (after === 'low') notify(trf("Low stock of «{name}»: {qty} {unit} left.", { name: item.name, qty: fmtQty(next), unit: item.unit }), { type: 'warning' })
  }

  const removeContainer = async (item) => {
    const ok = await confirmDialog({ title: tr("Delete container"), message: trf("Delete «{name}» from the inventory?", { name: item.name || tr('Unnamed') }), confirmLabel: tr("Delete"), danger: true })
    if (!ok) return
    removeInventoryItem(item.id)
    setSelection(s => { const n = new Set(s); n.delete(item.id); return n })
    setDetailId(null)
  }

  const showLocation = (item) => {
    const id = loc.locationIdOf(item)
    if (!id) { notify(tr("This container has no location.")); return }
    setFocusLocation(id)
    setView('ubicaciones')
  }

  const catalogSmiles = (it) => it.smiles || getReagentCatalog().find(r => r.cas && it.cas && r.cas.trim() === it.cas.trim())?.smiles || ''

  return (
    <div className="inv">
      <nav className="inv-nav" aria-label={tr("Inventory")}>
        <div className="inv-nav-title">{tr("Inventory")}</div>
        {NAV.map(n => (
          <button key={n.id} className={`inv-nav-item${view === n.id ? ' active' : ''}`} onClick={() => setView(n.id)} aria-current={view === n.id ? 'page' : undefined}>
            <n.icon size={15} /> <span>{tr(n.label)}</span>
          </button>
        ))}
        <div className="inv-nav-foot">
          {trf(labInventory.length === 1 ? '{n} container' : '{n} containers', { n: labInventory.length })} · {trf(loc.list.length === 1 ? '{n} location' : '{n} locations', { n: loc.list.length })}
        </div>
      </nav>

      <div className="inv-main">
        <header className="inv-top">
          <h1 className="inv-title">{tr(NAV.find(n => n.id === view)?.label || '')}</h1>
          <button className="inv-sel-btn" onClick={(e) => { const el = e.currentTarget; setSelAnchor(a => (a ? null : el)) }} aria-haspopup="menu">
            <ListChecks size={15} /> {tr("My selection")} <span className="inv-sel-count">{selectedItems.length}</span>
          </button>
        </header>

        {view === tr("search") && (
          <SearchView
            items={labInventory} loc={loc} catalogSmiles={catalogSmiles}
            selection={selection} toggleSel={toggleSel}
            onDetail={setDetailId} onShowLocation={showLocation} onConsume={setConsuming}
          />
        )}
        {view === 'anadir' && (
          <AddView loc={loc} onAdd={(v) => {
            const id = addInventoryItem(v)
            notify(trf("«{name}» added to the inventory.", { name: v.name }), { type: 'success' })
            setDetailId(id || null)
            setView(tr("search"))
          }} />
        )}
        {view === 'ubicaciones' && (
          <LocationsView loc={loc} items={labInventory} focusId={focusLocation} onDetail={setDetailId} />
        )}
        {view === 'fichas' && <SafetyView items={labInventory} onUpdate={updateInventoryItem} onDetail={setDetailId} />}
        {view === 'sintetizados' && <SynthesizedView />}
      </div>

      {detail && (
        <aside className="inv-drawer" aria-label={trf("Record of {name}", { name: detail.name })}>
          <div className="inv-drawer-head">
            <div>
              <div className="inv-drawer-kicker">{tr("Container record")}</div>
              <div className="inv-drawer-title">{detail.name || tr("Unnamed")}</div>
            </div>
            <button className="inv-icon-btn" onClick={() => setDetailId(null)} aria-label={tr("Close the record")}><X size={16} /></button>
          </div>
          <StockLine item={detail} />
          <div className="inv-drawer-actions">
            <button className="inv-btn" onClick={() => setConsuming(detail)}><MinusCircle size={14} /> {tr("Consume")}</button>
            <button className="inv-btn" onClick={() => showLocation(detail)}><MapPin size={14} /> {tr("See location")}</button>
            <button className="inv-btn inv-btn-danger" onClick={() => removeContainer(detail)}><Trash2 size={14} /> {tr("Delete")}</button>
          </div>
          <ContainerForm value={detail} loc={loc} onChange={(patch) => updateInventoryItem(detail.id, patch)} />
          <SafetySheetCell item={detail} onUpdate={updateInventoryItem} wide />
        </aside>
      )}

      {consuming && (
        <ConsumeDialog
          item={labInventory.find(i => i.id === consuming.id) || consuming}
          onConsume={(qty) => consume(labInventory.find(i => i.id === consuming.id) || consuming, qty)}
          onClose={() => setConsuming(null)}
        />
      )}

      {selAnchor && (
        <Popover anchorEl={selAnchor} onClose={() => setSelAnchor(null)} align="end" width={240} role="menu">
          <div className="ui-popover-title">{tr("My selection ·")} {selectedItems.length}</div>
          <button className="ui-popover-item" disabled={!selectedItems.length} onClick={() => {
            downloadText(containersToCsv(selectedItems, loc.displayPath), `inventario-seleccion-${new Date().toISOString().slice(0, 10)}.csv`)
            setSelAnchor(null)
          }}><Download size={14} /> {tr("Export CSV")}</button>
          <button className="ui-popover-item" disabled={!selectedItems.length} onClick={() => {
            if (!printContainers(selectedItems, loc.displayPath)) notify(tr("The browser blocked the print window."), { type: 'error' })
            setSelAnchor(null)
          }}><FileText size={14} /> {tr("Print")}</button>
          <button className="ui-popover-item" disabled={!selectedItems.length} onClick={() => { setSelection(new Set()); setSelAnchor(null) }}>
            <X size={14} /> {tr("Empty the selection")}
          </button>
        </Popover>
      )}
    </div>
  )
}

// ── Barra de stock ──
function StockLine({ item, compact = false }) {
  const f = stockFraction(item)
  const badge = stockBadge(item)
  return (
    <div className={`inv-stock${compact ? ' compact' : ''}`}>
      <span className="mono">{fmtQty(item.currentAmount)} {item.unit}</span>
      {f !== null && (
        <span className="inv-stock-bar" title={trf("{pct} % left ({qty} of {total} {unit})", { pct: Math.round(f * 100), qty: fmtQty(item.currentAmount), total: fmtQty(item.totalAmount), unit: item.unit })}>
          <span className={`inv-stock-fill${badge ? ` ${badge}` : ''}`} style={{ width: `${Math.max(2, f * 100)}%` }} />
        </span>
      )}
      {badge === 'empty' && <span className="inv-badge inv-badge-empty">{tr("Out of stock")}</span>}
      {badge === 'low' && <span className="inv-badge inv-badge-low">{tr("Low stock")}</span>}
    </div>
  )
}

// ── Buscar (con el buscador compartido, CompoundSearch) ──
const INV_BLANK = { cas: '', barcode: '', unit: '', locationId: null }

function LocationLimit({ loc, form, setForm }) {
  const [anchor, setAnchor] = useState(null)
  return (
    <span className="inv-limit">
      {tr("Limit to:")}{' '}
      <button type="button" className="inv-link" onClick={(e) => { const el = e.currentTarget; setAnchor(a => (a ? null : el)) }}>
        {form.locationId ? loc.pathOf(form.locationId) : tr("All locations")}
      </button>
      {anchor && (
        <LocationPicker anchorEl={anchor} loc={loc} value={form.locationId}
          onPick={(id) => setForm(f => ({ ...f, locationId: id }))} onClose={() => setAnchor(null)} title={tr("Limit to a location")} />
      )}
    </span>
  )
}

function SearchView({ items, loc, catalogSmiles, selection, toggleSel, onDetail, onShowLocation, onConsume }) {
  const low = items.filter(it => stockBadge(it))
  const filter = useCallback((it, a) => {
    const cas = norm(a.cas), bc = norm(a.barcode)
    if (cas && !norm(it.cas).includes(cas)) return false
    if (bc && !norm(it.barcode).includes(bc)) return false
    if (a.unit && it.unit !== a.unit) return false
    if (a.locationId && !loc.subtreeIds(a.locationId).has(loc.locationIdOf(it))) return false
    return true
  }, [loc])
  const getNames = useCallback((it) => [it.name, ...(it.synonyms || [])].filter(Boolean), [])
  const columns = useMemo(() => [
    {
      key: 'sel', thClass: 'inv-col-sel', tdClass: 'inv-col-sel',
      header: (results) => {
        const allSel = results.length > 0 && results.every(it => selection.has(it.id))
        return <input type="checkbox" checked={allSel} aria-label={tr("Add all to My selection")}
          onChange={() => results.forEach(it => { if (allSel === selection.has(it.id)) toggleSel(it.id) })} />
      },
      cell: (it) => <input type="checkbox" checked={selection.has(it.id)} onChange={() => toggleSel(it.id)} aria-label={trf("My selection: {n}", { n: it.name })} />,
    },
    {
      key: 'name', header: tr("Name"), sortValue: (it) => norm(it.name),
      cell: (it, { nameButton }) => <>{nameButton(it, it.name)}{it.cas && <span className="inv-cas mono">{it.cas}</span>}</>,
    },
    {
      key: 'qty', header: tr("Amount"),
      sortValue: (it) => { const x = parseFloat(it.currentAmount); return Number.isFinite(x) ? x : -Infinity },
      cell: (it) => <StockLine item={it} compact />,
    },
    {
      key: 'loc', header: tr("Location"), tdClass: 'inv-col-loc', sortValue: (it) => norm(loc.displayPath(it)),
      cell: (it) => { const path = loc.displayPath(it); return <span className="inv-path" title={path}>{path || '—'}</span> },
    },
    {
      key: 'act', thClass: 'inv-col-act', tdClass: 'inv-col-act', header: null, ariaLabel: tr("Actions"),
      cell: (it) => <>
        <button className="inv-icon-btn" title={tr("Record")} aria-label={trf("Record of {name}", { name: it.name })} onClick={() => onDetail(it.id)}><Info size={15} /></button>
        <button className="inv-icon-btn" title={tr("Consume")} aria-label={trf('Consume {name}', { name: it.name })} onClick={() => onConsume(it)}><MinusCircle size={15} /></button>
        <button className="inv-link inv-link-sm" onClick={() => onShowLocation(it)}>{tr("see location")}</button>
      </>,
    },
  ], [selection, toggleSel, loc, onDetail, onConsume, onShowLocation])

  return (
    <CompoundSearch
      items={items} getNames={getNames} getSmiles={catalogSmiles} onOpen={(it) => onDetail(it.id)}
      title={tr("Search a container")} namePlaceholder={tr("e.g. toluene")} nameHint={tr("search by partial name or synonym")}
      extraBlank={INV_BLANK} filter={filter} columns={columns}
      rowClass={(it) => (selection.has(it.id) ? 'selected' : '')}
      countText={(n) => (n === 1 ? tr('container') : tr('containers'))}
      emptyText={(hay) => (hay ? tr("No container matches the search.") : tr("The inventory is empty: use «Add container»."))}
      hoverLines={(it) => [
        { text: it.synonyms?.length ? it.synonyms.join(' · ') : '', className: 'inv-hover-syn' },
        { text: it.cas ? `CAS ${it.cas}` : 'Sin CAS', className: 'inv-hover-cas mono' },
      ]}
      before={low.length > 0 && (
        <div className="inv-low" role="status">
          <AlertTriangle size={14} />
          {trf(low.length === 1 ? '{n} container with low or no stock:' : '{n} containers with low or no stock:', { n: low.length })} {low.slice(0, 5).map(it => it.name || it.cas || '—').join(', ')}{low.length > 5 ? '…' : ''}
        </div>
      )}
      renderFields={(form, setForm) => <>
        <label className="inv-field">
          <span>Nº CAS</span>
          <input className="mono" value={form.cas} onChange={e => setForm(f => ({ ...f, cas: e.target.value }))} placeholder="108-88-3" />
        </label>
        <label className="inv-field">
          <span>{tr("Barcode")}</span>
          <input className="mono" value={form.barcode} onChange={e => setForm(f => ({ ...f, barcode: e.target.value }))} placeholder="—" />
        </label>
        <label className="inv-field">
          <span>{tr("Units")}</span>
          <select value={form.unit} onChange={e => setForm(f => ({ ...f, unit: e.target.value }))}>
            <option value="">{tr("All")}</option>
            {UNITS.map(u => <option key={u} value={u}>{unitLabel(u)}</option>)}
          </select>
        </label>
      </>}
      renderFoot={(form, setForm) => <LocationLimit loc={loc} form={form} setForm={setForm} />}
    />
  )
}

// ── Añadir contenedor ──
function AddView({ loc, onAdd }) {
  const [v, setV] = useState(emptyContainer)
  const save = (e) => {
    e.preventDefault()
    if (!v.name.trim()) { notify(tr("Enter at least the name."), { type: 'warning' }); return }
    onAdd({ ...v, name: v.name.trim() })
    setV(emptyContainer())
  }
  return (
    <form className="inv-panel inv-add" onSubmit={save}>
      <div className="inv-panel-title">{tr("New container")}</div>
      <ContainerForm value={v} loc={loc} autoFocus onChange={(patch) => setV(s => ({ ...s, ...patch }))} />
      <div className="inv-search-foot">
        <span className="inv-spacer" />
        <button type="button" className="inv-btn inv-btn-ghost" onClick={() => setV(emptyContainer())}>{tr("Empty")}</button>
        <button type="submit" className="inv-btn inv-btn-primary"><PlusCircle size={14} /> {tr("Save container")}</button>
      </div>
    </form>
  )
}

// ── Ubicaciones (árbol editable) ──
function LocationsView({ loc, items, focusId, onDetail }) {
  const [selected, setSelected] = useState(focusId || null)
  const [moveFor, setMoveFor] = useState(null) // { el, node }
  const sel = selected && loc.byId.get(selected) ? selected : null
  const here = sel ? items.filter(it => loc.subtreeIds(sel).has(loc.locationIdOf(it))) : []

  const addNode = async (parent = null) => {
    const name = await promptDialog({ title: parent ? trf("New location inside «{name}»", { name: loc.byId.get(parent)?.name }) : tr("New location"), label: tr("Name"), confirmLabel: tr("Create") })
    if (!name?.trim()) return
    const n = await loc.create(name.trim(), parent)
    if (n) setSelected(n.id)
  }
  const renameNode = async (node) => {
    const name = await promptDialog({ title: tr("Rename location"), label: tr("Name"), defaultValue: node.name, confirmLabel: tr("Rename") })
    if (name?.trim() && name.trim() !== node.name) loc.rename(node.id, name.trim())
  }
  const removeNode = async (node) => {
    const ok = await confirmDialog({ title: tr("Delete location"), message: trf("Delete «{name}»? Only possible if it is empty.", { name: node.name }), confirmLabel: tr("Delete"), danger: true })
    if (ok && await loc.remove(node.id) && selected === node.id) setSelected(null)
  }

  return (
    <div className="inv-locs">
      <div className="inv-panel inv-locs-tree">
        <div className="inv-panel-title">
          {tr("Location tree")}
          {loc.editable && <button className="inv-btn inv-btn-sm" onClick={() => addNode(null)}>{tr("+ Location")}</button>}
        </div>
        <LocationTree
          loc={loc}
          selectedId={sel}
          onSelect={setSelected}
          renderActions={loc.editable ? (node) => (
            <span className="invt-actions">
              <button title={tr("New inside")} aria-label={trf("New location inside {name}", { name: node.name })} onClick={() => addNode(node.id)}>+</button>
              <button title={tr("Rename")} onClick={() => renameNode(node)}>{tr("Rename")}</button>
              <button title={tr("Move")} onClick={(e) => { const el = e.currentTarget; setMoveFor(m => (m ? null : { el, node })) }}>{tr("Move")}</button>
              <button title={tr("Delete (if it is empty)")} className="danger" onClick={() => removeNode(node)}>{tr("Delete")}</button>
            </span>
          ) : undefined}
        />
      </div>
      <div className="inv-panel inv-locs-items">
        <div className="inv-panel-title">{sel ? loc.pathOf(sel) : tr("Choose a location")}</div>
        {sel && (
          <>
            <div className="inv-note">{here.length} {tr("container")}{here.length === 1 ? '' : 'es'} {tr("here and inside")}</div>
            <ul className="inv-locs-list">
              {here.map(it => (
                <li key={it.id}>
                  <button className="inv-name" onClick={() => onDetail(it.id)}>{it.name || tr("Unnamed")}</button>
                  <span className="inv-path" title={loc.displayPath(it)}>{loc.displayPath(it)}</span>
                  <StockLine item={it} compact />
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      {moveFor && (
        <LocationPicker
          anchorEl={moveFor.el}
          loc={loc}
          value={moveFor.node.parent}
          title={trf("Move «{name}» to…", { name: moveFor.node.name })}
          disabledIds={loc.subtreeIds(moveFor.node.id)}
          allLabel={tr('Root (outside any other location)')}
          onPick={(parent) => loc.move(moveFor.node.id, parent)}
          onClose={() => setMoveFor(null)}
        />
      )}
    </div>
  )
}

// ── Fichas de seguridad y archivos ──
function SafetySheetCell({ item, onUpdate, wide = false }) {
  const sheet = item.safetySheet
  const upload = () => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.pdf,application/pdf'
    input.onchange = async () => {
      const f = input.files?.[0]
      if (!f) return
      try {
        const stored = await storeFile(f, `inventario/${item.id}`)
        onUpdate(item.id, { safetySheet: { name: f.name, path: stored.path, dataUrl: stored.dataUrl, size: f.size, uploadedAt: new Date().toISOString() } })
        notify(trf("Safety data sheet of «{name}» saved.", { name: item.name }), { type: 'success' })
      } catch (e) { notify(trf("Could not upload: {error}", { error: e.message }), { type: 'error' }) }
    }
    input.click()
  }
  const link = async () => {
    const url = await promptDialog({ title: tr("Link to the safety data sheet"), label: tr("Address (https://…)"), defaultValue: sheet?.url || '', confirmLabel: tr("Save") })
    if (url === null || url === undefined) return
    const u = url.trim()
    if (u && !/^https?:\/\//i.test(u)) { notify(tr("The address must start with http:// or https://"), { type: 'error' }); return }
    onUpdate(item.id, { safetySheet: u ? { url: u } : null })
  }
  return (
    <div className={`inv-sheet${wide ? ' wide' : ''}`}>
      {wide && <div className="inv-sheet-label">{tr("Safety data sheet")}</div>}
      {sheet?.url && <a className="inv-link" href={sheet.url} target="_blank" rel="noopener noreferrer"><ExternalLink size={13} /> {tr("Open link")}</a>}
      {sheet?.dataUrl && (
        <>
          {canOpen(sheet) && <button className="inv-link" onClick={() => openAttachment(sheet)}><ExternalLink size={13} /> {tr("Open")} {sheet.name}</button>}
          <button className="inv-icon-btn" title={tr("Download")} onClick={() => downloadAttachment(sheet)}><Download size={14} /></button>
        </>
      )}
      {!sheet && <span className="inv-muted">{tr("No sheet")}</span>}
      <span className="inv-spacer" />
      <button className="inv-btn inv-btn-sm" onClick={upload}><Upload size={13} /> PDF</button>
      <button className="inv-btn inv-btn-sm" onClick={link}><Link2 size={13} /> {tr("Link")}</button>
      {sheet && <button className="inv-icon-btn" title={tr("Remove the sheet")} onClick={() => onUpdate(item.id, { safetySheet: null })}><X size={14} /></button>}
    </div>
  )
}

function SafetyView({ items, onUpdate, onDetail }) {
  const [onlyMissing, setOnlyMissing] = useState(false)
  const [q, setQ] = useState('')
  const list = items
    .filter(it => !onlyMissing || !it.safetySheet)
    .filter(it => !q.trim() || norm(`${it.name} ${it.cas}`).includes(norm(q)))
    .sort((a, b) => norm(a.name).localeCompare(norm(b.name)))
  const withSheet = items.filter(it => it.safetySheet).length
  return (
    <div className="inv-panel">
      <div className="inv-panel-title">
        {tr("Safety data sheets")}
        <span className="inv-note">{trf('{n} of {m}', { n: withSheet, m: items.length })} {tr("containers with a sheet")}</span>
      </div>
      <div className="inv-search-foot">
        <input className="inv-filter" value={q} onChange={e => setQ(e.target.value)} placeholder={tr("Filter by name or CAS")} aria-label={tr("Filter")} />
        <label className="inv-check"><input type="checkbox" checked={onlyMissing} onChange={e => setOnlyMissing(e.target.checked)} /> {tr("Only those without a sheet")}</label>
      </div>
      <ul className="inv-sheets">
        {list.map(it => (
          <li key={it.id}>
            <button className="inv-name" onClick={() => onDetail(it.id)}>{it.name || tr("Unnamed")}</button>
            <span className="inv-cas mono">{it.cas || '—'}</span>
            <SafetySheetCell item={it} onUpdate={onUpdate} />
          </li>
        ))}
        {!list.length && <li className="inv-empty">{tr("There are no containers to show.")}</li>}
      </ul>
    </div>
  )
}
