import { useState } from 'react'
import { useApp } from '../../store/AppContext.jsx'
import { LocationPicker } from './LocationTree.jsx'

import { UNITS, unitLabel } from './containers'
import { tr } from '../../i18n.js'

/**
 * Formulario de un contenedor. `value` y `onChange(patch)` → controlado por fuera:
 * - Añadir: el estado vive en la vista y se guarda con «Guardar contenedor».
 * - Ficha: cada cambio va directo a updateInventoryItem (se guarda solo).
 */
export default function ContainerForm({ value, onChange, loc, autoFocus = false }) {
  const { getReagentCatalog } = useApp()
  const [locAnchor, setLocAnchor] = useState(null)
  const [catalogQ, setCatalogQ] = useState('')
  const v = value
  const set = (k) => (e) => onChange({ [k]: e.target.value })
  const catalog = catalogQ.trim().length >= 2
    ? getReagentCatalog().filter(r => `${r.name} ${r.cas}`.toLowerCase().includes(catalogQ.trim().toLowerCase())).slice(0, 6)
    : []

  return (
    <div className="invf">
      <div className="invf-grid">
        <label className="invf-field invf-wide">
          <span>{tr("Name")}</span>
          <input value={v.name} onChange={set('name')} autoFocus={autoFocus} placeholder={tr("Anhydrous toluene")} required />
        </label>
        <label className="invf-field invf-wide">
          <span>{tr("Synonyms")} <small>{tr("(separated by commas)")}</small></span>
          <input
            value={(v.synonyms || []).join(', ')}
            onChange={e => onChange({ synonyms: e.target.value.split(',').map(s => s.trim()).filter(Boolean) })}
            placeholder={tr("methylbenzene, toluol")}
          />
        </label>
        <label className="invf-field">
          <span>Nº CAS</span>
          <input className="mono" value={v.cas} onChange={set('cas')} placeholder="108-88-3" />
        </label>
        <label className="invf-field">
          <span>{tr("Barcode")}</span>
          <input className="mono" value={v.barcode} onChange={set('barcode')} placeholder="SV000123" />
        </label>
        <label className="invf-field invf-wide">
          <span>SMILES</span>
          <input className="mono" value={v.smiles} onChange={set('smiles')} placeholder="Cc1ccccc1" />
        </label>
        <label className="invf-field">
          <span>{tr("Amount left")}</span>
          <input className="mono" inputMode="decimal" value={v.currentAmount} onChange={set('currentAmount')} placeholder="—" />
        </label>
        <label className="invf-field">
          <span>{tr("Initial amount")}</span>
          <input className="mono" inputMode="decimal" value={v.totalAmount} onChange={set('totalAmount')} placeholder="—" />
        </label>
        <label className="invf-field">
          <span>{tr("Units")}</span>
          <select value={v.unit} onChange={set('unit')}>
            {UNITS.map(u => <option key={u} value={u}>{unitLabel(u)}</option>)}
          </select>
        </label>
        <label className="invf-field">
          <span>{tr("Container size")}</span>
          <input value={v.containerSize} onChange={set('containerSize')} placeholder="1 L" />
        </label>
        <label className="invf-field">
          <span>{tr('MW (g/mol)')}</span>
          <input className="mono" inputMode="decimal" value={v.mw} onChange={set('mw')} placeholder="—" />
        </label>
        <label className="invf-field">
          <span>{tr("Density (g/mL)")}</span>
          <input className="mono" inputMode="decimal" value={v.density} onChange={set('density')} placeholder="—" />
        </label>
        <div className="invf-field invf-wide">
          <span>{tr("Location")}</span>
          <button type="button" className="invf-loc" onClick={(e) => { const el = e.currentTarget; setLocAnchor(a => (a ? null : el)) }}>
            {v.locationId ? loc.pathOf(v.locationId) : tr("No location — choose…")}
          </button>
        </div>
        <label className="invf-field invf-wide">
          <span>{tr("Notes")}</span>
          <input value={v.notes} onChange={set('notes')} placeholder="—" />
        </label>
      </div>

      <div className="invf-catalog">
        <input
          className="invf-catalog-search"
          value={catalogQ}
          onChange={e => setCatalogQ(e.target.value)}
          placeholder={tr("Fill in from the reagent catalog (name or CAS)…")}
          aria-label={tr("Search the catalog")}
        />
        {catalog.map((r, i) => (
          <button key={i} type="button" className="invf-catalog-item"
            onClick={() => { onChange({ name: v.name || r.name, cas: r.cas || v.cas, mw: r.mw || v.mw, density: r.density || v.density, smiles: r.smiles || v.smiles }); setCatalogQ('') }}>
            <b>{r.name}</b> {r.cas && <span className="mono">{r.cas}</span>}
          </button>
        ))}
      </div>

      {locAnchor && (
        <LocationPicker
          anchorEl={locAnchor}
          loc={loc}
          value={v.locationId || null}
          allowAll={false}
          title={tr("Location of the container")}
          onPick={(id) => onChange({ locationId: id || '', location: id ? loc.pathOf(id) : '' })}
          onClose={() => setLocAnchor(null)}
        />
      )}
    </div>
  )
}
