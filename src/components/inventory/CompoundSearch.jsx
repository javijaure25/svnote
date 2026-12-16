import { useMemo, useState } from 'react'
import { Search, ChevronDown, ChevronUp, X } from 'lucide-react'
import { notify } from '../../lib/ui'
import { matchesStructure, molfileToSmiles, smilesToSvg } from '../../lib/structureSearch'
import { matchesName } from '../../lib/synthesized.js'
import Popover from '../ui/Popover.jsx'
import ChemEditor from '../LazyChemEditor.jsx'
import { tr, trf } from '../../i18n.js'

const STRUCT_MODES = { substructure: 'Substructure', exact: 'Exact structure', similarity: 'Similarity' }

function SortIcon({ k, sort }) {
  if (sort.key !== k) return null
  return sort.dir > 0 ? <ChevronUp size={12} /> : <ChevronDown size={12} />
}

/**
 * Buscador del inventario: el MISMO para los contenedores y para los compuestos
 * sintetizados. Por nombre (cualquier nombre o sinónimo, sin mayúsculas ni tildes) y por
 * estructura con Ketcher (Subestructura / Exacta / Similitud). Resultados en la misma tabla,
 * con la tarjeta de la estructura al pasar el ratón y el mismo aviso si no hay resultados.
 *
 *   items, getNames(it) → [nombres], getSmiles(it) → SMILES, onOpen(it) (clic en el nombre)
 *   title, namePlaceholder, nameHint
 *   extraBlank: campos de más del formulario · renderFields(form, setForm) · renderFoot(form, setForm)
 *   filter(it, applied) → false para descartar (campos de más)
 *   columns: [{ key, header, sortValue?(it), cell(it, { nameButton }), thClass?, tdClass? }]
 *   countText(n) · emptyText(hayAlgo) · hoverLines(it) → [{ text, className }] · rowClass(it)
 *   before: lo que va encima del formulario (p. ej. el aviso de stock bajo)
 */
export default function CompoundSearch({
  items, getNames, getSmiles, onOpen,
  title, namePlaceholder, nameHint,
  extraBlank = {}, renderFields = null, renderFoot = null, filter = null,
  columns, defaultSort = 'name', countText, emptyText, hoverLines = () => [], rowClass = () => '',
  before = null, testId,
}) {
  const blank = useMemo(() => ({ name: '', structure: null, ...extraBlank }), [extraBlank])
  const [form, setForm] = useState(blank)
  const [applied, setApplied] = useState(blank)
  const [structAnchor, setStructAnchor] = useState(null)
  const [structMode, setStructMode] = useState(null) // abre Ketcher con este modo por defecto
  const [sort, setSort] = useState({ key: defaultSort, dir: 1 })
  const [hover, setHover] = useState(null) // { id, top, left }

  const results = useMemo(() => {
    let out = items.filter(it => {
      if (applied.name && !matchesName(getNames(it), applied.name)) return false
      if (filter && !filter(it, applied)) return false
      if (applied.structure && !matchesStructure(applied.structure.mode, applied.structure.smiles, getSmiles(it))) return false
      return true
    })
    const col = columns.find(c => c.key === sort.key && c.sortValue)
    if (col) out = [...out].sort((a, b) => { const x = col.sortValue(a), y = col.sortValue(b); return x < y ? -sort.dir : x > y ? sort.dir : 0 })
    return out
  }, [items, applied, sort, columns, getNames, getSmiles, filter])

  const sortBy = (key) => setSort(s => ({ key, dir: s.key === key ? -s.dir : 1 }))
  const submit = (e) => { e?.preventDefault(); setApplied(form) }
  const clear = () => { setForm(blank); setApplied(blank) }

  const onStructAction = (mode, molfile) => {
    const smiles = molfileToSmiles(molfile)
    if (!smiles) { notify(tr("Draw a structure (or load it) before searching."), { type: 'warning' }); return }
    const structure = { mode, smiles }
    setForm(f => ({ ...f, structure }))
    setApplied(a => ({ ...a, ...form, structure }))
    setStructMode(null)
  }

  const hoverItem = hover && items.find(it => it.id === hover.id)
  const hoverSmiles = hoverItem ? getSmiles(hoverItem) : ''
  const hoverSvg = useMemo(() => (hoverSmiles ? smilesToSvg(hoverSmiles, 180, 130) : ''), [hoverSmiles])
  const showHover = (it) => (e) => { const r = e.currentTarget.getBoundingClientRect(); setHover({ id: it.id, top: r.bottom + 6, left: r.left }) }

  // El nombre: abre la ficha (o la reacción) y enseña la estructura al pasar el ratón
  const nameButton = (it, label) => (
    <button className="inv-name"
      onClick={() => onOpen?.(it)}
      onMouseEnter={showHover(it)} onMouseLeave={() => setHover(null)}
      onFocus={showHover(it)} onBlur={() => setHover(null)}
    >{label || tr("Unnamed")}</button>
  )

  return (
    <div className="inv-search" data-testid={testId}>
      {before}

      <form className="inv-panel" onSubmit={submit}>
        <div className="inv-panel-title">{title}</div>
        <div className="inv-search-grid">
          <label className="inv-field inv-field-name">
            <span>{tr("Name")}</span>
            <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder={namePlaceholder} />
            <small>{nameHint}</small>
          </label>
          {renderFields?.(form, setForm)}
        </div>
        <div className="inv-search-foot">
          {renderFoot?.(form, setForm)}
          {form.structure && (
            <span className="inv-struct-chip" title={form.structure.smiles}>
              {tr(STRUCT_MODES[form.structure.mode])}: <span className="mono">{form.structure.smiles.length > 28 ? `${form.structure.smiles.slice(0, 28)}…` : form.structure.smiles}</span>
              <button type="button" onClick={() => { setForm(f => ({ ...f, structure: null })); setApplied(a => ({ ...a, structure: null })) }} aria-label={tr("Remove the structure search")}><X size={12} /></button>
            </span>
          )}
          <span className="inv-spacer" />
          <button type="button" className="inv-btn" onClick={(e) => { const el = e.currentTarget; setStructAnchor(a => (a ? null : el)) }} aria-haspopup="menu">
            {tr('Structure search')} <ChevronDown size={13} />
          </button>
          <button type="button" className="inv-btn inv-btn-ghost" onClick={clear}>{tr("Clear")}</button>
          <button type="submit" className="inv-btn inv-btn-primary"><Search size={14} /> {tr("Search")}</button>
        </div>
      </form>

      <div className="inv-results-head">
        {tr('Found:')} <b>{results.length}</b> {countText(results.length)}
      </div>
      <div className="inv-table-wrap">
        <table className="inv-table">
          <thead>
            <tr>
              {columns.map(c => (
                <th key={c.key} className={c.thClass} aria-label={c.ariaLabel}>
                  {typeof c.header === 'function' ? c.header(results)
                    : c.sortValue ? <button className="inv-th" onClick={() => sortBy(c.key)}>{c.header} <SortIcon k={c.key} sort={sort} /></button>
                    : c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {results.map(it => (
              <tr key={it.id} className={rowClass(it)}>
                {columns.map(c => <td key={c.key} className={c.tdClass}>{c.cell(it, { nameButton })}</td>)}
              </tr>
            ))}
            {results.length === 0 && (
              <tr><td colSpan={columns.length} className="inv-empty">{emptyText(items.length > 0)}</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {hoverItem && (
        <div className="inv-hovercard" style={{ top: hover.top, left: hover.left }} role="tooltip">
          {hoverSvg ? <div className="inv-hover-svg" dangerouslySetInnerHTML={{ __html: hoverSvg }} /> : <div className="inv-hover-nosvg">{tr("No structure")}</div>}
          <div className="inv-hover-name">{getNames(hoverItem)[0]}</div>
          {hoverLines(hoverItem).filter(l => l?.text).map((l, i) => <div key={i} className={l.className}>{l.text}</div>)}
        </div>
      )}

      {structAnchor && (
        <Popover anchorEl={structAnchor} onClose={() => setStructAnchor(null)} width={220} role="menu">
          {Object.entries(STRUCT_MODES).map(([k, label]) => (
            <button key={k} className="ui-popover-item" onClick={() => { setStructMode(k); setStructAnchor(null) }}>{tr(label)}…</button>
          ))}
        </Popover>
      )}
      {structMode && (
        <ChemEditor
          title={trf("Structure search · {mode}", { mode: tr(STRUCT_MODES[structMode]) })}
          initialMolfile=""
          loadButton
          actions={[
            ...(structMode === 'similarity' ? [{ key: 'similarity', label: tr("Similarity"), primary: true }] : []),
            { key: 'substructure', label: tr("Substructure"), primary: structMode === 'substructure' },
            { key: 'exact', label: tr("Exact structure"), primary: structMode === 'exact' },
          ]}
          onAction={onStructAction}
          onClose={() => setStructMode(null)}
        />
      )}
    </div>
  )
}
