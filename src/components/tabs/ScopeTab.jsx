import { useState, useRef, useEffect, useMemo, lazy, Suspense } from 'react'
import OCL from 'openchemlib'
import { Plus, Pencil, Copy, Trash2, Image, LayoutGrid, Table2, FileText } from 'lucide-react'
const SIDialog = lazy(() => import('../si/SIDialog.jsx'))
const SIPreview = lazy(() => import('../si/SIPreview.jsx'))
import ChemEditor from '../LazyChemEditor.jsx'
import MoleculeModal from '../MoleculeModal.jsx'
import { useApp } from '../../store/AppContext.jsx'
import { parseCanvas, molFromMolfile } from '../../lib/chemistry'
import { inferSubstituent } from '../../lib/substituent'
import '../../styles/scope.css'
import { confirmDialog } from '../../lib/ui'
import { tr, trf, fmtNum } from '../../i18n.js'
import { nmrHasData } from '../../lib/nmrData.js'
import { subscriptFormula } from '../useFragmentNames'

function molfileToSVG(molfile, w = 180, h = 140) {
  if (!molfile?.trim()) return ''
  try { return molFromMolfile(molfile).toSVG(w, h) } catch { return '' }
}

function molfileToSmiles(molfile) {
  if (!molfile?.trim()) return ''
  try { return molFromMolfile(molfile).toSmiles() } catch { return '' }
}

function ensureEntryFields(entry) {
  return {
    charData:      {},
    nmrData:       { text: '', files: [], spectra: {} },
    procedureData: { text: '' },
    hplcData:      null,
    irData:        {},
    uvvisData:     {},
    dscData:       {},
    tgaData:       {},
    xrayData:      {},
    biblioData:    [],
    notesData:     { text: '' },
    ...entry,
  }
}

const filled = (v) => {
  if (v === null || v === undefined || v === false) return false
  if (typeof v === 'string') return v.trim().length > 0
  if (typeof v === 'number') return true
  if (Array.isArray(v)) return v.some(filled)
  if (typeof v === 'object') return Object.values(v).some(filled)
  return Boolean(v)
}

/** Qué le falta a un producto del scope para estar completo. */
function missingData(entry) {
  const missing = []
  // claves internas (en inglés); se traducen al enseñarlas
  if (!filled(entry.yield)) missing.push('yield')
  if (!nmrHasData(entry.nmrData)) missing.push('NMR')
  if (!filled(entry.charData)) missing.push('characterization')
  return missing
}

const isUncharacterized = (missing) => missing.includes('NMR') || missing.includes('characterization')

// Chip corto («Completo», «Falta RMN», «Faltan 2»); la lista completa, en el tooltip
function CompletenessChip({ missing }) {
  if (missing.length === 0) return <span className="scope-chip scope-chip-ok" title={tr("Has yield, NMR and characterization")}>{tr("Complete")}</span>
  const short = missing.length === 1 ? trf('Missing {what}', { what: tr(missing[0]) }) : trf('{n} missing', { n: missing.length })
  return <span className="scope-chip scope-chip-missing" title={trf('Missing: {what}', { what: missing.map(m => tr(m)).join(', ') })}>{short}</span>
}

// Nombre corto de la tarjeta: el nombre si lo tiene; si no, el sustituyente o la fórmula
const formulaCache = new Map()
function formulaOf(smiles) {
  if (!smiles) return ''
  if (!formulaCache.has(smiles)) {
    let f
    try { f = OCL.Molecule.fromSmiles(smiles).getMolecularFormula().formula } catch { f = '' }
    formulaCache.set(smiles, f)
  }
  return formulaCache.get(smiles)
}

// «R = OMe» es el sustituyente, no unas condiciones
const isRText = (t) => /^\s*R\d*\s*[=:]/i.test(String(t || ''))
const rValue = (t) => String(t || '').replace(/^\s*R\d*\s*[=:]\s*/i, '').trim()

export default function ScopeTab({ tab, onChange }) {
  const { activeId, getCanvas } = useApp()
  const entries = useMemo(() => tab.data?.entries || [], [tab.data?.entries])

useEffect(() => {
  const needsUpdate = entries.some(e => e.smiles && !e.svg)
  if (!needsUpdate) return
  const updated = entries.map(e => {
    if (!e.smiles || e.svg) return e
    try {
      const mol = OCL.Molecule.fromSmiles(e.smiles)
      mol.inventCoordinates()
      const svg = mol.toSVG(180, 140)
      const molfile = e.molfile || mol.toMolfile()
      return { ...e, svg, molfile }
    } catch { return e }
  })
  onChange({ ...tab.data, entries: updated })
}, [tab.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const [editorOpen, setEditorOpen] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [editorMolfile, setEditorMolfile] = useState('')
  const [selectedEntry, setSelectedEntry] = useState(null)
  const [view, setView] = useState('grid')          // 'grid' | 'table'
  // Generar SI: diálogo de opciones → vista previa
  const [siOpen, setSiOpen] = useState(false)
  const [siRequest, setSiRequest] = useState(null)
  const [siResume, setSiResume] = useState(null) // al cerrar la ficha, vuelve a la vista previa
  const [onlyUncharacterized, setOnlyUncharacterized] = useState(false)
  const gridRef = useRef(null)

  // Producto principal de la reacción (para calcular el sustituyente de cada entrada)
  const molfile = activeId ? getCanvas(activeId) : ''
  const mainProductSmiles = useMemo(() => {
    try {
      const { fragments } = parseCanvas(molfile)
      return fragments.find(f => f.kind === 'Producto')?.smiles || ''
    } catch { return '' }
  }, [molfile])

  const info = useMemo(() => {
    const map = {}
    entries.forEach(e => {
      map[e.id] = {
        substituent: e.substituent || inferSubstituent(mainProductSmiles, e.smiles),
        missing: missingData(e),
      }
    })
    return map
  }, [entries, mainProductSmiles])

  const visible = onlyUncharacterized
    ? entries.filter(e => isUncharacterized(info[e.id]?.missing || []))
    : entries
  const uncharacterizedCount = entries.filter(e => isUncharacterized(info[e.id]?.missing || [])).length

  const save = (newEntries) => onChange({ ...tab.data, entries: newEntries })

  const updateEntry = (id, patch) => {
    save(entries.map(e => e.id === id ? { ...e, ...patch } : e))
  }

  const openAdd = () => {
    setEditingId(null)
    setEditorMolfile('')
    setEditorOpen(true)
  }

  const openEdit = (entry, e) => {
    e.stopPropagation()
    setEditingId(entry.id)
    setEditorMolfile(entry.molfile || '')
    setEditorOpen(true)
  }

  const openCopy = (entry, e) => {
    e.stopPropagation()
    const newId = crypto.randomUUID()
    const copyLabel = entry.label ? `${entry.label}a` : String(entries.length + 1)
    const copied = ensureEntryFields({ ...entry, id: newId, label: copyLabel })
    save([...entries, copied])
    setEditingId(newId)
    setEditorMolfile(entry.molfile || '')
    setEditorOpen(true)
  }

  const handleEditorSave = (molfile) => {
    const svg = molfileToSVG(molfile)
    const smiles = molfileToSmiles(molfile)
    if (editingId === null) {
      const newEntry = ensureEntryFields({
        id: crypto.randomUUID(),
        molfile, smiles, svg,
        label: String((tab.data?.entries || []).length + 1),
        yield: '', ee: '', conditions: '',
      })
      save([...(tab.data?.entries || []), newEntry])
    } else {
      save(
        (tab.data?.entries || []).map(e =>
          e.id === editingId ? { ...e, molfile, smiles, svg } : e
        )
      )
    }
    setEditorOpen(false)
    setEditingId(null)
  }

  const removeEntry = async (id, e) => {
    e.stopPropagation()
    const ok = await confirmDialog({ title: tr("Delete entry"), message: tr("Delete this entry from the scope?"), confirmLabel: tr("Delete"), danger: true })
    if (!ok) return
    save(entries.filter(e => e.id !== id))
  }

  const toModalEntry = (entry) => {
    const base = ensureEntryFields(entry)
    const yieldPct = base.yield || (
      base.obtained && base.scale && base.mw
        ? ((parseFloat(base.obtained) / (parseFloat(base.scale) * parseFloat(base.mw))) * 100).toFixed(1)
        : null
    )
    return {
      ...base,
      type: 'scope',
      pageId: activeId,
      yield: yieldPct || base.yield || '',
      procedureData: base.procedureData || { text: base.notesData?.text || '' },
      hplcData: base.hplcData || null,
      biblioData: base.biblioData || null,
      reportedIn: [],
    }
  }

  const handleCardClick = (entry) => setSelectedEntry(toModalEntry(entry))

  // keepOpen: guardar sin cerrar la ficha (al pasar con ‹ › a otro producto)
  const handleModalSave = (updatedEntry, opts = {}) => {
    save(entries.map(e => e.id === updatedEntry.id ? { ...e, ...updatedEntry } : e))
    if (!opts.keepOpen) setSelectedEntry(null)
  }

  const selectedIdx = selectedEntry ? visible.findIndex(e => e.id === selectedEntry.id) : -1
  const goTo = (delta) => {
    const next = visible[selectedIdx + delta]
    if (next) setSelectedEntry(toModalEntry(next))
  }

  const exportImage = async () => {
    if (!gridRef.current) return
    try {
      const { default: html2canvas } = await import('html2canvas')
      const canvas = await html2canvas(gridRef.current, { backgroundColor: '#ffffff', scale: 2 })
      const a = document.createElement('a')
      a.download = 'scope.png'
      a.href = canvas.toDataURL('image/png')
      a.click()
    } catch (e) { console.error('exportImage:', e) }
  }

  const yieldValues = entries.map(e => parseFloat(e.yield)).filter(v => Number.isFinite(v))
  const avg = yieldValues.length ? yieldValues.reduce((a, b) => a + b, 0) / yieldValues.length : null
  const max = yieldValues.length ? Math.max(...yieldValues) : null
  const min = yieldValues.length ? Math.min(...yieldValues) : null

  return (
    <div className="scope">
      <div className="scope-toolbar">
        <button className="scope-btn-add" onClick={openAdd}>
          <Plus size={13} /> {tr("Add product")}
        </button>
        {entries.length > 0 && (
          <>
            <div className="scope-view-toggle" role="group" aria-label={tr("View")}>
              <button className={view === 'grid' ? 'active' : ''} onClick={() => setView('grid')} aria-pressed={view === 'grid'}>
                <LayoutGrid size={13} /> {tr("Grid")}
              </button>
              <button className={view === 'table' ? 'active' : ''} onClick={() => setView('table')} aria-pressed={view === 'table'}>
                <Table2 size={13} /> {tr("Table")}
              </button>
            </div>
            <label className="scope-filter">
              <input
                type="checkbox"
                checked={onlyUncharacterized}
                onChange={(e) => setOnlyUncharacterized(e.target.checked)}
              />
              {trf('Not characterized ({n})', { n: uncharacterizedCount })}
            </label>
            <button className="scope-btn-export scope-btn-si" onClick={() => setSiOpen(true)} title={tr("Generate the Supporting Information of the scope")}>
              <FileText size={13} /> {tr("Generate SI")}
            </button>
            {view === 'grid' && (
              <button className="scope-btn-export" onClick={exportImage}>
                <Image size={13} /> {tr("Export image")}
              </button>
            )}
          </>
        )}
      </div>

      {entries.length === 0 && (
        <div className="scope-empty">
          {tr("No products. Click «+ Add product» to draw the first one.")}
        </div>
      )}

      {entries.length > 0 && visible.length === 0 && (
        <div className="scope-empty">{tr("All products have NMR and characterization.")}</div>
      )}

      {visible.length > 0 && view === 'grid' && (
        <div className="scope-grid" ref={gridRef}>
          {visible.map((entry) => {
            const i = entries.indexOf(entry)
            const yieldNum = parseFloat(entry.yield)
            const yieldGood = Number.isFinite(yieldNum) && yieldNum > 70
            const { substituent, missing } = info[entry.id] || { missing: [] }
            return (
              <div
                key={entry.id}
                className="scope-card"
                style={{ cursor: 'pointer' }}
                onClick={() => handleCardClick(entry)}
              >
                <span className="scope-entry-num">{i + 1}</span>

                {/* Botones: stopPropagation para que no abran la ficha */}
                <div className="scope-card-actions" onClick={e => e.stopPropagation()}>
                  <button className="scope-action-btn" title={tr("Edit structure")} onClick={e => openEdit(entry, e)}>
                    <Pencil size={11} />
                  </button>
                  <button className="scope-action-btn" title={tr("Duplicate")} onClick={e => openCopy(entry, e)}>
                    <Copy size={11} />
                  </button>
                  <button className="scope-action-btn scope-action-danger" title={tr("Delete")} onClick={e => removeEntry(entry.id, e)}>
                    <Trash2 size={11} />
                  </button>
                </div>

                <div className="scope-svg">
                  {entry.svg
                    ? <div dangerouslySetInnerHTML={{ __html: entry.svg }} />
                    : <span className="scope-no-svg">{tr("No structure")}</span>
                  }
                </div>

                <input
                  className="scope-field-label"
                  value={entry.label || ''}
                  onChange={e => updateEntry(entry.id, { label: e.target.value })}
                  onClick={e => e.stopPropagation()}
                  placeholder={tr("Label")}
                />

                {(() => {
                  // La fórmula con subíndices (C₁₁H₁₅NO)
                  const formula = subscriptFormula(formulaOf(entry.smiles))
                  const shortName = entry.name || substituent || formula
                  const full = [entry.name, substituent && `${tr('Substituent').toLowerCase()} ${substituent}`, formula].filter(Boolean).join(' · ')
                  return shortName ? <div className="scope-name" title={full}>{shortName}</div> : null
                })()}

                <div className="scope-yield-row">
                  <input
                    className={`scope-field-yield${yieldGood ? ' good' : ''}`}
                    value={entry.yield || ''}
                    onChange={e => updateEntry(entry.id, { yield: e.target.value })}
                    onClick={e => e.stopPropagation()}
                    placeholder="—"
                    aria-label={tr("Yield (%)")}
                  />
                  {entry.yield && <span className="scope-pct">%</span>}
                </div>

                <input
                  className="scope-field-small"
                  value={entry.ee || ''}
                  onChange={e => updateEntry(entry.id, { ee: e.target.value })}
                  onClick={e => e.stopPropagation()}
                  placeholder="ee%"
                />

                <input
                  className="scope-field-small"
                  value={entry.conditions || ''}
                  onChange={e => updateEntry(entry.id, { conditions: e.target.value })}
                  onClick={e => e.stopPropagation()}
                  placeholder="R"
                  title={tr("Substituent (R)")}
                />

                <CompletenessChip missing={missing} />
              </div>
            )
          })}
        </div>
      )}

      {visible.length > 0 && view === 'table' && (
        <div className="scope-table-wrap">
          <table className="scope-table">
            <thead>
              <tr>
                <th>#</th>
                <th>{tr("Structure")}</th>
                <th>{tr("Label")}</th>
                <th>{tr("Substituent")}</th>
                <th className="num">{tr("Yield %")}</th>
                <th className="num">ee %</th>
                <th>{tr("Conditions")}</th>
                <th>{tr("Data")}</th>
              </tr>
            </thead>
            <tbody>
              {visible.map(entry => {
                const i = entries.indexOf(entry)
                const { substituent, missing } = info[entry.id] || { missing: [] }
                return (
                  <tr key={entry.id} onClick={() => handleCardClick(entry)} tabIndex={0}
                    onKeyDown={(e) => { if (e.key === 'Enter') handleCardClick(entry) }}>
                    <td className="mono">{i + 1}</td>
                    <td className="scope-table-svg">
                      {entry.svg ? <div dangerouslySetInnerHTML={{ __html: entry.svg }} /> : '—'}
                    </td>
                    <td className="mono">{entry.label || '—'}</td>
                    <td className="mono">{(isRText(entry.conditions) ? rValue(entry.conditions) : substituent) || '—'}</td>
                    <td className="num mono">{entry.yield || '—'}</td>
                    <td className="num mono">{entry.ee || '—'}</td>
                    <td>{(!isRText(entry.conditions) && entry.conditions) || '—'}</td>
                    <td><CompletenessChip missing={missing} /></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {yieldValues.length >= 2 && avg !== null && (
        <div className="scope-summary">
          {trf(entries.length === 1 ? '{n} product' : '{n} products', { n: entries.length })} · {trf('Average yield: {avg} % · Max.: {max} % · Min.: {min} %', { avg: fmtNum(avg, { decimals: 1 }), max: fmtNum(max, { decimals: 1 }), min: fmtNum(min, { decimals: 1 }) })}
        </div>
      )}

      {selectedEntry && (
        <MoleculeModal
          key={selectedEntry.id}
          entry={selectedEntry}
          variant="sheet"
          position={selectedIdx >= 0 ? `${selectedIdx + 1} / ${visible.length}` : null}
          onPrev={selectedIdx > 0 ? () => goTo(-1) : null}
          onNext={selectedIdx >= 0 && selectedIdx < visible.length - 1 ? () => goTo(1) : null}
          onClose={() => { setSelectedEntry(null); if (siResume) { setSiRequest(siResume); setSiResume(null) } }}
          onSave={handleModalSave}
        />
      )}

      <Suspense fallback={null}>
      {siOpen && (
        <SIDialog
          entries={entries}
          onClose={() => setSiOpen(false)}
          onContinue={(req) => { setSiOpen(false); setSiRequest(req) }}
        />
      )}
      {siRequest && (
        <SIPreview
          request={siRequest}
          entries={entries}
          onClose={() => setSiRequest(null)}
          onOpenEntry={(id) => {
            // Abre la ficha del producto; al cerrarla se vuelve a la vista previa (con los datos nuevos)
            const e = entries.find(x => x.id === id)
            if (e) { setSiResume(siRequest); setSiRequest(null); setSelectedEntry(toModalEntry(e)) }
          }}
        />
      )}
      </Suspense>

      {editorOpen && (
        <ChemEditor
          initialMolfile={editorMolfile}
          onSave={handleEditorSave}
          onClose={() => { setEditorOpen(false); setEditingId(null) }}
        />
      )}
    </div>
  )
}
