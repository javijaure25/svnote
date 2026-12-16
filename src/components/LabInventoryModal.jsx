import { useState } from 'react'
import { Plus, Trash2, BookOpen, MinusCircle, AlertTriangle } from 'lucide-react'
import { useApp } from '../store/AppContext.jsx'
import Dialog from './ui/Dialog.jsx'
import { stockBadge } from '../lib/stock'
import { notify } from '../lib/ui'
import '../styles/labinventory.css'
import { useT } from '../store/useT'
import { tr, trf } from '../i18n.js'

const UNITS = ['mg', 'g', 'mL', 'µL', 'mmol']


const fmt = (n) => (Math.round(n * 1000) / 1000).toString()

/** Diálogo «Consumir»: nunca deja el stock por debajo de 0. */
export function ConsumeDialog({ item, onConsume, onClose }) {
  const available = parseFloat(item.currentAmount)
  const [amount, setAmount] = useState('')
  const value = parseFloat(String(amount).replace(',', '.'))
  const valid = Number.isFinite(value) && value > 0
  const tooMuch = valid && Number.isFinite(available) && value > available

  const submit = (qty) => { onConsume(qty); onClose() }

  return (
    <Dialog
      title={trf('Consume {name}', { name: item.name || tr('reagent') })}
      labelledBy="consume-title"
      onClose={onClose}
      actions={
        <>
          <button className="ui-btn" onClick={onClose}>{tr("Cancel")}</button>
          {Number.isFinite(available) && available > 0 && (
            <button className="ui-btn" onClick={() => submit(available)}>
              {trf('Consume what is left ({amount} {unit})', { amount: fmt(available), unit: item.unit })}
            </button>
          )}
          <button className="ui-btn ui-btn-primary" disabled={!valid || tooMuch} onClick={() => submit(value)}>
            {tr("Consume")}
          </button>
        </>
      }
    >
      <p className="ui-dialog-msg">
        {tr("Available:")} <strong className="mono">{Number.isFinite(available) ? `${fmt(available)} ${item.unit}` : '—'}</strong>
      </p>
      <form onSubmit={(e) => { e.preventDefault(); if (valid && !tooMuch) submit(value) }}>
        <label className="ui-field-label" htmlFor="consume-amount">Cantidad a consumir ({item.unit})</label>
        <input
          id="consume-amount"
          className="ui-input mono"
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          autoFocus
          aria-invalid={tooMuch}
        />
      </form>
      {tooMuch && (
        <p className="lim-consume-error" role="alert">
          {tr("Not enough: only")} {fmt(available)} {item.unit}{tr("left. Use «Consume what is left».")}
        </p>
      )}
    </Dialog>
  )
}

export default function LabInventoryModal({ onClose }) {
  const _ = useT()
  const { labInventory, addInventoryItem, updateInventoryItem, removeInventoryItem, getReagentCatalog } = useApp()
  const [search, setSearch] = useState('')
  const [showCatalogImport, setShowCatalogImport] = useState(false)
  const [consuming, setConsuming] = useState(null)

  const lowItems = labInventory.filter(it => stockBadge(it))

  const consume = (item, qty) => {
    const curr = parseFloat(item.currentAmount)
    const next = Math.max(0, (Number.isFinite(curr) ? curr : 0) - qty)
    updateInventoryItem(item.id, { currentAmount: fmt(next) })
    const after = stockBadge({ ...item, currentAmount: String(next) })
    if (after === 'empty') notify(trf("«{name}» is out of stock.", { name: item.name }), { type: 'warning' })
    else if (after === 'low') notify(trf("Low stock of «{name}»: {qty} {unit} left.", { name: item.name, qty: fmt(next), unit: item.unit }), { type: 'warning' })
  }

  const q = search.toLowerCase()
  const filtered = q
    ? labInventory.filter(it => it.name.toLowerCase().includes(q) || it.cas.toLowerCase().includes(q))
    : labInventory

  const handleAdd = () => {
    addInventoryItem({ name: '', cas: '', mw: '', density: '', totalAmount: '', currentAmount: '', unit: 'mg', location: '', notes: '' })
  }

  const importFromCatalog = (entry) => {
    addInventoryItem({ name: entry.name, cas: entry.cas, mw: entry.mw, density: entry.density, totalAmount: '', currentAmount: '', unit: 'mg', location: '', notes: '' })
    setShowCatalogImport(false)
  }

  return (
    <div className="lim-modal">
      <div className="lim-overlay" onClick={onClose} />
      <div className="lim-box">
        <div className="lim-header">
          <span className="lim-title">{_('Lab Inventory')}</span>
          <input
            className="lim-search"
            placeholder={_('Search by name or CAS...')}
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
          <button className="lim-btn-icon" title={_('Import from catalog')} onClick={() => setShowCatalogImport(v => !v)}>
            <BookOpen size={14} />
          </button>
          <button className="lim-btn-primary" onClick={handleAdd}>
            <Plus size={13} /> {_('Add')}
          </button>
          <button className="lim-close" onClick={onClose}>×</button>
        </div>

        {showCatalogImport && <CatalogImportBar onImport={importFromCatalog} getCatalog={getReagentCatalog} />}

        {lowItems.length > 0 && (
          <div className="lim-low-banner" role="status">
            <AlertTriangle size={14} />
            {trf(lowItems.length === 1 ? '{n} reagent with low or no stock:' : '{n} reagents with low or no stock:', { n: lowItems.length })} {lowItems.slice(0, 5).map(it => it.name || it.cas || '—').join(', ')}{lowItems.length > 5 ? '…' : ''}
          </div>
        )}

        <div className="lim-body">
          {filtered.length === 0 ? (
            <div className="lim-empty">
              {labInventory.length === 0
                ? _('Inventory is empty. Click "Add" to register reagents.')
                : _('No results.')}
            </div>
          ) : (
            <table className="lim-table">
              <thead>
                <tr>
                  <th>{_('Status')}</th>
                  <th>{_('Name')}</th>
                  <th>CAS</th>
                  <th>MW<br /><span className="th-unit">g/mol</span></th>
                  <th>{_('Available')}</th>
                  <th>Total</th>
                  <th>{_('Unit')}</th>
                  <th>{_('Location')}</th>
                  <th>{_('Notes')}</th>
                  <th style={{ width: 64 }} />
                </tr>
              </thead>
              <tbody>
                {filtered.map(it => {
                  const badge = stockBadge(it)
                  return (
                    <tr key={it.id} className={badge ? `lim-row-${badge}` : ''}>
                      <td>
                        {badge === 'empty' && <span className="lim-badge lim-badge-empty">{tr("Out of stock")}</span>}
                        {badge === 'low'   && <span className="lim-badge lim-badge-low">{tr("Low stock")}</span>}
                      </td>
                      <td>
                        <input className="lim-input" value={it.name}
                          onChange={e => updateInventoryItem(it.id, { name: e.target.value })} placeholder={_('Name')} />
                      </td>
                      <td>
                        <input className="lim-input mono" value={it.cas}
                          onChange={e => updateInventoryItem(it.id, { cas: e.target.value })} placeholder="CAS" />
                      </td>
                      <td>
                        <input className="lim-input num" value={it.mw}
                          onChange={e => updateInventoryItem(it.id, { mw: e.target.value })} placeholder="—" />
                      </td>
                      <td>
                        <input className="lim-input num" value={it.currentAmount}
                          onChange={e => updateInventoryItem(it.id, { currentAmount: e.target.value })} placeholder="—" />
                      </td>
                      <td>
                        <input className="lim-input num" value={it.totalAmount}
                          onChange={e => updateInventoryItem(it.id, { totalAmount: e.target.value })} placeholder="—" />
                      </td>
                      <td>
                        <select className="lim-select" value={it.unit}
                          onChange={e => updateInventoryItem(it.id, { unit: e.target.value })}>
                          {UNITS.map(u => <option key={u} value={u}>{u}</option>)}
                        </select>
                      </td>
                      <td>
                        <input className="lim-input" value={it.location}
                          onChange={e => updateInventoryItem(it.id, { location: e.target.value })} placeholder="—" />
                      </td>
                      <td>
                        <input className="lim-input" value={it.notes}
                          onChange={e => updateInventoryItem(it.id, { notes: e.target.value })} placeholder="—" />
                      </td>
                      <td className="lim-actions">
                        <button className="lim-consume" onClick={() => setConsuming(it)} title={tr("Consume")} aria-label={trf('Consume {name}', { name: it.name })}>
                          <MinusCircle size={13} />
                        </button>
                        <button className="lim-del" onClick={() => removeInventoryItem(it.id)} title={tr("Delete")}>
                          <Trash2 size={12} />
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
      {consuming && (
        <ConsumeDialog
          item={labInventory.find(i => i.id === consuming.id) || consuming}
          onConsume={(qty) => consume(labInventory.find(i => i.id === consuming.id) || consuming, qty)}
          onClose={() => setConsuming(null)}
        />
      )}
    </div>
  )
}

function CatalogImportBar({ onImport, getCatalog }) {
  const _ = useT()
  const [q, setQ] = useState('')
  const catalog = getCatalog()
  const filtered = q.length >= 2
    ? catalog.filter(r => r.name.toLowerCase().includes(q.toLowerCase()) || r.cas.toLowerCase().includes(q.toLowerCase()))
    : catalog.slice(0, 8)

  return (
    <div className="lim-catalog-bar">
      <input className="lim-search" placeholder={_('Search catalog...')} value={q} onChange={e => setQ(e.target.value)} autoFocus />
      <div className="lim-catalog-list">
        {filtered.map((r, i) => (
          <button key={i} className="lim-catalog-item" onClick={() => onImport(r)}>
            <span className="lim-catalog-name">{r.name}</span>
            {r.cas && <span className="lim-catalog-cas">{r.cas}</span>}
          </button>
        ))}
        {filtered.length === 0 && <span className="lim-catalog-empty">{_('No results')}</span>}
      </div>
    </div>
  )
}
