import { useMemo, useState, useEffect, useRef } from 'react'
import { Plus, Trash2, Star, Download, Loader2, BookOpen, ChevronRight, ChevronDown, Shield, AlertTriangle, Lock, LockOpen } from 'lucide-react'
import Popover from '../ui/Popover.jsx'
import { stockBadge } from '../../lib/stock'
import { useApp } from '../../store/AppContext.jsx'
import { parseCanvas } from '../../lib/chemistry'
import { lookupByCAS, lookupBySMILES, getGHSData, ghsColor } from '../../lib/pubchem'
import { canonicalSmiles } from '../../lib/productIndex.js'
import ReagentCatalogModal from '../ReagentCatalogModal.jsx'
import CombinatoricsModal from '../CombinatoricsModal.jsx'
import '../../styles/table.css'
import '../../styles/entries.css'
import { notify, confirmDialog, promptDialog } from '../../lib/ui'
import { useT } from '../../store/useT'
import { computeMmol, toMg, toMgProduct, fmt } from '../../lib/reactionStats'
import { migrateToRuns, getRunEntries, runToEntry, applyEntryToRun, getBestRun, runLabel, cloneRunForRepeat, compareValues, fmtFecha } from '../../lib/runs'
import RowMenu from '../RowMenu.jsx'
import { fill, tr, trf, decSep } from '../../i18n.js'
import { closedLabel, closeRunOnServer, reopenRunOnServer } from '../../lib/closeRun'

// Igual que fmt, pero con coma decimal (solo para textos de lectura, no para campos editables)
const fmtEs = (n, dec) => fmt(n, dec).replace('.', decSep())
// Códigos GHS en una sola píldora: «GHS02 05 06»
const ghsCompact = (codes) => codes.map((c, i) => (i === 0 ? c : c.replace(/^GHS/, ''))).join(' ')

// Roles: el valor se guarda; la etiqueta es una clave en inglés que se traduce al pintarla
// (el color va en table.css, .rx-role--<rol>)
const ROLE_OPTIONS = [
  { value: 'reactivo', label: 'Reagent' },
  { value: 'catalizador', label: 'Catalyst' },
  { value: 'ligando', label: 'Ligand' },
  { value: 'base', label: 'Base' },
  { value: 'acido', label: 'Acid' },
  { value: 'disolvente', label: 'Solvent' },
  { value: 'aditivo', label: 'Additive' },
  { value: 'producto', label: 'Product' },
  { value: '', label: 'No role' },
]
const ROLE_LABEL = { limitante: 'Limiting', ...Object.fromEntries(ROLE_OPTIONS.filter(o => o.value).map(o => [o.value, o.label])) }

const UNITS = ['mg', 'g', 'mL', 'µL', 'mmol']

let rowIdCounter = 0
const newRowId = () => `row-${++rowIdCounter}-${Date.now()}`

function emptyRow() {
  return {
    id: newRowId(),
    name: '', cas: '', smiles: '', cid: '',
    mw: '', amount: '', unit: 'mg', density: '',
    obtained: '', obtainedUnit: 'mg',
    solventVol: '',
    isLimiting: false, role: '', extra: {}
  }
}

function ensureData(tab) {
  if (Array.isArray(tab.data?.runs) || tab.data?.entries) return tab.data
  const rows = tab.data?.rows || [emptyRow()]
  const extraCols = tab.data?.extraCols || []
  return {
    entries: [{
      id: `run-${tab.id}-1`,
      name: tr("Run 1"),
      rows,
      extraCols,
      collapsed: false,
      batchId: '',
      conditions: { temp: '', time: '', extras: [] }
    }]
  }
}

const TEMP_KEYS = ['temp', 'temp (°c)', 'temperatura', 'temperature', 'temp(°c)', 'temp.(°c)']
const TIME_KEYS = ['time', 'time (h)', 'tiempo', 'tiempo (h)', 'time(h)', 'tiempo(h)', 't (h)']

function migrateEntries(data) {
  const entries = data.entries.map(entry => {
    const extraCols = entry.extraCols || []
    const tempIdx = extraCols.findIndex(c => TEMP_KEYS.includes(c.toLowerCase().trim()))
    const timeIdx = extraCols.findIndex(c => TIME_KEYS.includes(c.toLowerCase().trim()))
    if (tempIdx === -1 && timeIdx === -1) return entry

    const conds = entry.conditions || {}
    const newConds = { temp: conds.temp || '', time: conds.time || '', extras: conds.extras || [] }
    const removeIndices = new Set()

    if (tempIdx !== -1) {
      removeIndices.add(tempIdx)
      if (!newConds.temp) {
        const col = extraCols[tempIdx]
        newConds.temp = entry.rows?.map(r => r.extra?.[col]).find(v => v && v.trim()) || ''
      }
    }
    if (timeIdx !== -1) {
      removeIndices.add(timeIdx)
      if (!newConds.time) {
        const col = extraCols[timeIdx]
        newConds.time = entry.rows?.map(r => r.extra?.[col]).find(v => v && v.trim()) || ''
      }
    }

    const removeCols = [...removeIndices].map(i => extraCols[i])
    return {
      ...entry,
      extraCols: extraCols.filter((_, i) => !removeIndices.has(i)),
      rows: (entry.rows || []).map(r => {
        if (!r.extra) return r
        const e = { ...r.extra }
        removeCols.forEach(c => delete e[c])
        return { ...r, extra: e }
      }),
      conditions: newConds
    }
  })
  return { ...data, entries }
}

const EXTRA_COND_OPTIONS = [
  { key: 'irradiation', label: 'Irradiation (hν, nm)' },
  { key: 'atmosphere', label: 'Atmosphere' },
  { key: 'pressure', label: 'Pressure' },
  { key: 'other', label: 'Other…' },
]

const CONDITION_CATEGORIES = [
  {
    key: 'batch',
    label: 'Batch',
    fields: [
      { key: 'atmosphere', label: 'Atmosphere', placeholder: 'N₂, Ar, air, vacuum' },
      { key: 'stirring',   label: 'Stirring',   placeholder: 'rpm' },
    ]
  },
  {
    key: 'flow',
    label: 'Flow',
    fields: [
      { key: 'flowRate',      label: 'Flow rate',      placeholder: 'mL/min' },
      { key: 'residenceTime', label: 'Residence time', placeholder: 'min' },
      { key: 'tubeDiameter',  label: 'Tube diameter',  placeholder: 'mm' },
      { key: 'tubeLength',    label: 'Tube length',    placeholder: 'm' },
      { key: 'tubeMaterial',  label: 'Tube material',  placeholder: 'PTFE, SS, glass' },
      { key: 'backPressure',  label: 'Back pressure',  placeholder: 'bar' },
      { key: 'reactorType',   label: 'Reactor type',   placeholder: 'coil, microreactor' },
    ]
  },
  {
    key: 'photo',
    label: 'Photo',
    fields: [
      { key: 'lightSource', label: 'Light source', placeholder: 'LED, lamp, solar' },
      { key: 'wavelength',  label: 'Wavelength',   placeholder: 'nm' },
      { key: 'power',       label: 'Power',        placeholder: 'W' },
      { key: 'distance',    label: 'Distance',     placeholder: 'cm' },
    ]
  },
  {
    key: 'electro',
    label: 'Electro',
    fields: [
      { key: 'current',           label: 'Current',   placeholder: 'mA' },
      { key: 'voltage',           label: 'Voltage',   placeholder: 'V' },
      { key: 'electrodeMaterial', label: 'Electrode', placeholder: 'Pt, C, SS' },
      { key: 'cellType',          label: 'Cell type', placeholder: 'divided, undivided' },
    ]
  },
]
// Nombre de los chips de tipo de reacción (como en la maqueta)
const MODE_LABEL = { batch: 'Batch', flow: 'Flow', photo: 'Photo', electro: 'Electro' }

const CONDITION_CATEGORY_FIELD_KEYS = CONDITION_CATEGORIES.flatMap(cat => cat.fields.map(f => f.key))

function EntryTable({ entry, autoImport, onUpdate, onExportCSV, baseline = null }) {
  const _ = useT()
  const { activeId, getCanvas, getReagentCatalog, addToReagentCatalog, labInventory, consumeFromInventory, pages, getBatchId, getTabsForFrag, openPage } = useApp()
  const rows = entry.rows
  const extraCols = entry.extraCols

  // «Repetir reacción»: lo que cambia respecto a la ejecución de origen se marca
  // (fondo #FFF4E0) con un tooltip «antes: X»
  const baseRowOf = (r) => (baseline ? (baseline.rows || []).find(b => b.id === r.srcRowId) || null : null)
  const showVal = (v) => (v === undefined || v === null || String(v).trim() === '' ? '—' : String(v))
  const changed = (before, now) => (baseline && String(before ?? '').trim() !== String(now ?? '').trim()
    ? { cls: ' rx-changed', title: trf('before: {value}', { value: showVal(before) }) } : { cls: '', title: undefined })
  const rowChanged = (r, field) => {
    if (!baseline) return changed('', '')
    const b = baseRowOf(r)
    if (!b) return { cls: ' rx-changed', title: tr("before: (was not there)") }
    if (field === 'amount') return changed(b.amount ? `${b.amount} ${b.unit || ''}` : '', r.amount ? `${r.amount} ${r.unit || ''}` : '')
    if (field === 'role') return changed(b.isLimiting ? 'limitante' : b.role, r.isLimiting ? 'limitante' : r.role)
    return changed(b[field], r[field])
  }
  const condChanged = (key) => changed(baseline?.conditions?.[key], entry.conditions?.[key])

  // Normalize conditions: migrate legacy format {temp,time,yield,irradiation} → {temp,time,extras:[],...categories}
  const conditions = (() => {
    const raw = entry.conditions || {}
    const extras = raw.extras ? [...raw.extras] : []
    if (raw.irradiation?.trim() && !extras.some(e => e.key === 'irradiation')) {
      extras.push({ id: `mig-irr-${entry.id}`, key: 'irradiation', label: 'Irradiation (hν, nm)', value: raw.irradiation })
    }
    const categoryFields = {}
    CONDITION_CATEGORY_FIELD_KEYS.forEach(k => { categoryFields[k] = raw[k] || '' })
    return { temp: raw.temp || '', time: raw.time || '', extras, ...categoryFields }
  })()

  const [casLoading, setCasLoading] = useState({})
  const [autoLoading, setAutoLoading] = useState(false)
  const didAutoImport = useRef(false)
  const [showCatalog, setShowCatalog] = useState(false)
  const [showCombinatorics, setShowCombinatorics] = useState(false)
  const [autocomplete, setAutocomplete] = useState({ rowId: null, suggestions: [] })
  const [ghsData, setGhsData] = useState({})
  const [safetyOpen, setSafetyOpen] = useState(false)
  const [mmolDrafts, setMmolDrafts] = useState({})
  const [eqDrafts, setEqDrafts] = useState({})
  const [pubchemBadge, setPubchemBadge] = useState({})
  const [condDropOpen, setCondDropOpen] = useState(false)
  const condDropRef = useRef(null)
  const [synthPopover, setSynthPopover] = useState(null)
  const synthPopoverRef = useRef(null)

  const mmols = useMemo(() => rows.map(computeMmol), [rows])
  const limIdx = rows.findIndex(r => r.isLimiting)
  const limMmol = limIdx >= 0 ? mmols[limIdx] : null

  // Solvent volume: backward compat with legacy solventVol, new way uses amount in mL/µL
  const totalSolventVol = useMemo(() => {
    let sum = 0, any = false
    rows.forEach(r => {
      if (r.role !== 'disolvente') return
      const legacy = parseFloat(r.solventVol)
      if (Number.isFinite(legacy) && legacy > 0) { sum += legacy; any = true; return }
      if (r.unit === 'mL') {
        const v = parseFloat(r.amount)
        if (Number.isFinite(v) && v > 0) { sum += v; any = true }
      } else if (r.unit === 'µL') {
        const v = parseFloat(r.amount)
        if (Number.isFinite(v) && v > 0) { sum += v / 1000; any = true }
      }
    })
    return any ? sum : null
  }, [rows])

  const concentration = (limMmol && totalSolventVol) ? limMmol / totalSolventVol : null
  const mlPerMmol = (limMmol && totalSolventVol) ? totalSolventVol / limMmol : null

  const { efactor, pmi } = useMemo(() => {
    const prodRow = rows.find(r => r.role === 'producto' && r.obtained)
    if (!prodRow) return { efactor: null, pmi: null }
    const prodMg = toMgProduct(prodRow)
    if (!prodMg) return { efactor: null, pmi: null }
    let inputTotal = 0, hasInput = false
    rows.forEach(r => {
      if (r.role === 'producto') return
      const mg = toMg(r)
      if (mg !== null) { inputTotal += mg; hasInput = true }
    })
    if (!hasInput) return { efactor: null, pmi: null }
    return { efactor: (inputTotal - prodMg) / prodMg, pmi: inputTotal / prodMg }
  }, [rows])

  // Calculated yield from product row
  const yieldPct = useMemo(() => {
    if (!limMmol) return null
    const prodRow = rows.find(r => r.role === 'producto')
    if (!prodRow || !prodRow.obtained) return null
    const mw = parseFloat(prodRow.mw)
    const amt = parseFloat(prodRow.obtained)
    if (!Number.isFinite(amt)) return null
    let obtMmol
    if (prodRow.obtainedUnit === 'mmol') obtMmol = amt
    else if (!Number.isFinite(mw) || mw <= 0) return null
    else if (prodRow.obtainedUnit === 'mg') obtMmol = amt / mw
    else if (prodRow.obtainedUnit === 'g') obtMmol = (amt * 1000) / mw
    else return null
    return (obtMmol / limMmol) * 100
  }, [rows, limMmol])

  // Map canonical SMILES of synthesis products → {pageId, pageTitle, label, mw, batchId, yieldPct}
  const synthMap = useMemo(() => {
    const map = new Map()
    const flatten = (nodes) => {
      for (const p of nodes) {
        if (p.id === activeId) { if (p.children?.length) flatten(p.children); continue }
        const molfile = getCanvas(p.id)
        if (molfile) {
          const { fragments, isReaction, nReactants = 0 } = parseCanvas(molfile)
          if (isReaction) {
            const rxnTabs = getTabsForFrag(p.id, -1) || []
            const tableTab = rxnTabs.find(t => t.type === 'reaction-data' || t.type === 'table')
            const allEntries = getRunEntries(tableTab?.data)

            fragments.forEach((f, i) => {
              if (i < nReactants || !f.smiles) return
              const cs = canonicalSmiles(f.smiles)
              if (!cs || map.has(cs)) return
              let bestYield = null
              for (const ent of allEntries) {
                const eRows = ent.rows || []
                const limRow = eRows.find(r => r.isLimiting)
                const limMmol = limRow ? computeMmol(limRow) : null
                const prodRow = eRows.find(r => r.role === 'producto' && canonicalSmiles(r.smiles) === cs)
                if (prodRow && limMmol) {
                  const mw = parseFloat(prodRow.mw), amt = parseFloat(prodRow.obtained)
                  if (Number.isFinite(amt)) {
                    let obtMmol = null
                    if (prodRow.obtainedUnit === 'mmol') obtMmol = amt
                    else if (Number.isFinite(mw) && mw > 0) {
                      if (prodRow.obtainedUnit === 'mg') obtMmol = amt / mw
                      if (prodRow.obtainedUnit === 'g') obtMmol = (amt * 1000) / mw
                    }
                    if (obtMmol !== null) {
                      const y = (obtMmol / limMmol) * 100
                      if (bestYield === null || y > bestYield) bestYield = y
                    }
                  }
                }
              }
              map.set(cs, {
                pageId: p.id,
                pageTitle: p.title || tr("Untitled"),
                label: f.label,
                mw: f.weight,
                batchId: getBatchId(p.id),
                yieldPct: bestYield,
              })
            })
          }
        }
        if (p.children?.length) flatten(p.children)
      }
    }
    flatten(pages)
    return map
  }, [pages]) // eslint-disable-line react-hooks/exhaustive-deps

  const update = (patch) => {
    const updated = { ...entry, ...patch }
    onUpdate(updated)
    if (patch.rows) {
      patch.rows.forEach(r => {
        if (r.cas && r.mw) addToReagentCatalog({ name: r.name, cas: r.cas, mw: r.mw, density: r.density, smiles: r.smiles })
      })
    }
  }

  const updateRow = (id, rowPatch) => {
    update({ rows: rows.map(r => r.id === id ? { ...r, ...rowPatch } : r) })
  }

  // Conversion factors relative to mg / mL (null = no auto-convert)
  const UNIT_TO_MG  = { mg: 1, g: 1000, kg: 1e6, µg: 0.001, mL: null, µL: null, mmol: null, mol: null }
  const UNIT_FROM_MG = { mg: 1, g: 1 / 1000, kg: 1 / 1e6, µg: 1000, mL: null, µL: null, mmol: null, mol: null }
  const VOL_TO_UL   = { mL: 1000, µL: 1 }
  const VOL_FROM_UL  = { mL: 1 / 1000, µL: 1 }
  const MOL_TO_MMOL = { mmol: 1, mol: 1000 }
  const MOL_FROM_MMOL = { mmol: 1, mol: 1 / 1000 }

  const handleUnitChange = (rowId, newUnit) => {
    const row = rows.find(r => r.id === rowId)
    if (!row) return
    const oldUnit = row.unit
    const oldAmount = parseFloat(row.amount)
    let newAmount = row.amount

    if (Number.isFinite(oldAmount)) {
      const inMg = UNIT_TO_MG[oldUnit], outMg = UNIT_FROM_MG[newUnit]
      const inUL = VOL_TO_UL[oldUnit],  outUL = VOL_FROM_UL[newUnit]
      const inMmol = MOL_TO_MMOL[oldUnit], outMmol = MOL_FROM_MMOL[newUnit]
      if (inMg != null && outMg != null) {
        newAmount = String(parseFloat((oldAmount * inMg * outMg).toFixed(6)))
      } else if (inUL != null && outUL != null) {
        newAmount = String(parseFloat((oldAmount * inUL * outUL).toFixed(6)))
      } else if (inMmol != null && outMmol != null) {
        newAmount = String(parseFloat((oldAmount * inMmol * outMmol).toFixed(6)))
      }
      // Cross-family (mg↔mmol, mL↔mg, etc.) → keep value unchanged
    }

    updateRow(rowId, { unit: newUnit, amount: newAmount })
  }

  const updateConditions = (patch) => {
    onUpdate({ ...entry, conditions: { ...conditions, ...patch } })
  }
  const setCondField = (key, value) => updateConditions({ [key]: value })
  const addCondExtra = (key, label) => {
    const extras = [...(conditions.extras || [])]
    extras.push({ id: `cond-${crypto.randomUUID()}`, key, label: key === 'other' ? '' : label, value: '' })
    updateConditions({ extras })
    setCondDropOpen(false)
  }
  const removeCondExtra = (id) => {
    updateConditions({ extras: (conditions.extras || []).filter(e => e.id !== id) })
  }
  const updateCondExtra = (id, field, value) => {
    updateConditions({ extras: (conditions.extras || []).map(e => e.id === id ? { ...e, [field]: value } : e) })
  }

  useEffect(() => {
    if (!condDropOpen) return
    const handler = (e) => {
      if (condDropRef.current && !condDropRef.current.contains(e.target)) setCondDropOpen(false)
    }
    setTimeout(() => document.addEventListener('mousedown', handler), 0)
    return () => document.removeEventListener('mousedown', handler)
  }, [condDropOpen])

  useEffect(() => {
    if (!synthPopover) return
    const handler = (e) => {
      if (synthPopoverRef.current && !synthPopoverRef.current.contains(e.target)) setSynthPopover(null)
    }
    setTimeout(() => document.addEventListener('mousedown', handler), 0)
    return () => document.removeEventListener('mousedown', handler)
  }, [synthPopover])

  const handleNameChange = (row, value) => {
    updateRow(row.id, { name: value })
    if (value.length >= 2) {
      const catalog = getReagentCatalog()
      const q = value.toLowerCase()
      const suggestions = catalog.filter(c =>
        c.name.toLowerCase().includes(q) || c.cas.toLowerCase().includes(q)
      ).slice(0, 6)
      setAutocomplete({ rowId: row.id, suggestions })
    } else {
      setAutocomplete({ rowId: null, suggestions: [] })
    }
  }

  const applyAutocomplete = (row, catalogEntry) => {
    const patch = { name: catalogEntry.name, cas: catalogEntry.cas, mw: catalogEntry.mw, density: catalogEntry.density, smiles: catalogEntry.smiles }
    // Auto-enrich from synthesis if we have a SMILES match
    if (catalogEntry.smiles) {
      const cs = canonicalSmiles(catalogEntry.smiles)
      const info = synthMap.get(cs)
      if (info) {
        if (!patch.name && info.label) patch.name = info.label
        if (!patch.mw && info.mw) patch.mw = info.mw.toFixed(2)
      }
    }
    updateRow(row.id, patch)
    setAutocomplete({ rowId: null, suggestions: [] })
  }

  const insertRowFromCatalog = (catalogEntry) => {
    const newRow = { ...emptyRow(), name: catalogEntry.name, cas: catalogEntry.cas, mw: catalogEntry.mw, density: catalogEntry.density, smiles: catalogEntry.smiles }
    update({ rows: [...rows, newRow] })
    setShowCatalog(false)
  }

  const getInventoryEntry = (row) => {
    if (!row.cas) return null
    return labInventory.find(it => it.cas && it.cas.trim() === row.cas.trim()) || null
  }

  const handleDeductInventory = async () => {
    const matches = rows.filter(r => r.cas && labInventory.some(it => it.cas?.trim() === r.cas.trim()))
    if (matches.length === 0) { notify(tr("No reagent of the table is in the lab inventory."), { type: 'warning' }); return }
    // Reactivos de los que no hay bastante: se consumirá lo que queda (nunca por debajo de 0)
    const short = matches.filter(r => {
      const it = labInventory.find(i => i.cas?.trim() === r.cas.trim())
      const curr = parseFloat(it?.currentAmount), need = parseFloat(r.amount)
      return Number.isFinite(curr) && Number.isFinite(need) && need > curr
    }).map(r => {
      const it = labInventory.find(i => i.cas?.trim() === r.cas.trim())
      return trf("{name}: you need {need} {unit}, {left} {unit2} left → what is left will be used", { name: r.name || r.cas, need: r.amount, unit: r.unit || '', left: it.currentAmount, unit2: it.unit })
    })
    const ok = await confirmDialog({
      title: tr("Deduct from inventory"),
      message: trf("Deduct {n} reagent(s) from the lab inventory?", { n: matches.length }),
      details: short.length ? short : null,
      confirmLabel: short.length ? tr("Deduct (and use what is left)") : tr('Deduct'),
    })
    if (!ok) return
    matches.forEach(r => consumeFromInventory(r.cas, r.amount, r.unit))
  }

  const handleGenerate = (varNames, combos) => {
    const newExtraCols = varNames.filter(n => !extraCols.includes(n))
    const nextCols = [...extraCols, ...newExtraCols]
    const newRows = combos.map(combo => {
      const extra = {}
      varNames.forEach((n, i) => { extra[n] = combo[i] })
      return { ...emptyRow(), extra }
    })
    update({ extraCols: nextCols, rows: [...rows, ...newRows] })
  }

  const handleCasLookup = async (row) => {
    const cas = (row.cas || '').trim()
    if (!cas) return
    setCasLoading(s => ({ ...s, [row.id]: true }))
    const result = await lookupByCAS(cas)
    setCasLoading(s => { const n = { ...s }; delete n[row.id]; return n })
    if (!result) { notify(trf("«{name}» was not found in PubChem.", { name: cas }), { type: 'warning' }); return }
    const patch = {
      name: row.name || result.name,
      mw: result.mw ? result.mw.toFixed(2) : row.mw,
      smiles: result.smiles || row.smiles,
      density: result.density ? String(result.density) : row.density,
      unit: result.density ? 'mL' : row.unit,
      cid: result.cid ? String(result.cid) : row.cid,
    }
    if (result.smiles) {
      const cs = canonicalSmiles(result.smiles)
      const info = synthMap.get(cs)
      if (info) {
        if (!patch.name) patch.name = info.label || patch.name
        if (!patch.mw && info.mw) patch.mw = info.mw.toFixed(2)
      }
    }
    updateRow(row.id, patch)
    if (result.cid) {
      const ghs = await getGHSData(result.cid)
      if (ghs) setGhsData(s => ({ ...s, [row.id]: ghs }))
    }
    setPubchemBadge(s => ({ ...s, [row.id]: true }))
  }

  // PubChem lookup triggered by name field blur (fills MW, CAS, SMILES if missing)
  const handleNameBlur = async (row) => {
    if (!row.name.trim() || row.mw) return
    setCasLoading(s => ({ ...s, [row.id]: true }))
    const result = await lookupByCAS(row.name.trim())
    setCasLoading(s => { const n = { ...s }; delete n[row.id]; return n })
    if (!result) return
    const patch = {
      cas: result.cas || row.cas,
      mw: result.mw ? result.mw.toFixed(2) : row.mw,
      smiles: result.smiles || row.smiles,
      density: result.density ? String(result.density) : row.density,
      cid: result.cid ? String(result.cid) : row.cid,
    }
    if (result.smiles) {
      const cs = canonicalSmiles(result.smiles)
      const info = synthMap.get(cs)
      if (info) {
        if (!patch.mw && info.mw) patch.mw = info.mw.toFixed(2)
      }
    }
    updateRow(row.id, patch)
    if (result.cid) {
      const ghs = await getGHSData(result.cid)
      if (ghs) setGhsData(s => ({ ...s, [row.id]: ghs }))
    }
    setPubchemBadge(s => ({ ...s, [row.id]: true }))
  }

  const autoImportFromCanvas = async () => {
    const molfile = getCanvas(activeId)
    const { fragments, isReaction, nReactants = 0 } = parseCanvas(molfile)
    if (fragments.length === 0) return
    setAutoLoading(true)
    const baseRows = fragments.map((f, i) => {
      const isProd = isReaction && i >= nReactants
      return { ...emptyRow(), name: f.label, smiles: f.smiles, mw: f.weight ? f.weight.toFixed(2) : '', role: isProd ? 'producto' : 'reactivo', isLimiting: !isProd && i === 0 }
    })
    update({ rows: baseRows })
    const enriched = await Promise.all(baseRows.map(async (row) => {
      if (!row.smiles) return row
      const info = await lookupBySMILES(row.smiles)
      if (!info) return row
      return { ...row, name: info.name || row.name, cas: info.cas || row.cas, mw: info.mw ? info.mw.toFixed(2) : row.mw, density: info.density ? String(info.density) : row.density, unit: info.density ? 'mL' : row.unit }
    }))
    update({ rows: enriched })
    setAutoLoading(false)
  }

  const importFromCanvas = () => {
    const molfile = getCanvas(activeId)
    const { fragments, isReaction, nReactants = 0 } = parseCanvas(molfile)
    if (fragments.length === 0) { notify(tr("There are no structures on the canvas."), { type: 'warning' }); return }
    const newRows = fragments.map((f, i) => {
      const isProd = isReaction && i >= nReactants
      return { ...emptyRow(), name: f.label, smiles: f.smiles, mw: f.weight ? f.weight.toFixed(2) : '', role: isProd ? 'producto' : 'reactivo', isLimiting: !isProd && i === 0 }
    })
    update({ rows: newRows })
  }

  useEffect(() => {
    if (autoImport && !didAutoImport.current && rows.length === 1 && !rows[0].name) {
      didAutoImport.current = true
      autoImportFromCanvas()
    }
  }, [autoImport]) // eslint-disable-line react-hooks/exhaustive-deps

  const addRow = () => update({ rows: [...rows, emptyRow()] })
  const removeRow = (id) => {
    if (rows.length <= 1) return
    update({ rows: rows.filter(r => r.id !== id) })
  }
  const toggleLimiting = (id) => {
    update({ rows: rows.map(r => ({ ...r, isLimiting: r.id === id ? !r.isLimiting : false })) })
  }
  const addExtraCol = async () => {
    const name = await promptDialog({ title: tr("New column"), label: tr("Column name"), defaultValue: tr('Notes'), confirmLabel: tr("Add") })
    if (!name) return
    update({ extraCols: [...extraCols, name] })
  }
  const removeExtraCol = (i) => {
    update({
      extraCols: extraCols.filter((_, idx) => idx !== i),
      rows: rows.map(r => {
        const e = { ...r.extra }
        delete e[extraCols[i]]
        return { ...r, extra: e }
      })
    })
  }
  const renameExtraCol = (i, newName) => {
    const oldName = extraCols[i]
    if (!newName || newName === oldName) return
    update({
      extraCols: extraCols.map((c, idx) => idx === i ? newName : c),
      rows: rows.map(r => {
        const e = { ...r.extra }
        if (oldName in e) { e[newName] = e[oldName]; delete e[oldName] }
        return { ...r, extra: e }
      })
    })
  }
  const updateExtra = (rowId, col, value) => {
    update({ rows: rows.map(r => r.id === rowId ? { ...r, extra: { ...r.extra, [col]: value } } : r) })
  }

  // Bidirectional mmol/amount calc: user edits mmol → back-calc amount in mg
  const commitMmol = (row, draftVal) => {
    setMmolDrafts(s => { const n = { ...s }; delete n[row.id]; return n })
    const v = parseFloat(draftVal)
    if (!Number.isFinite(v) || v <= 0) return
    const mwN = parseFloat(row.mw)
    if (!Number.isFinite(mwN) || mwN <= 0) return
    updateRow(row.id, { amount: String((v * mwN).toFixed(3)), unit: 'mg' })
  }

  // Bidirectional eq/amount calc: user edits eq → back-calc amount in mg
  const commitEq = (row, draftVal) => {
    setEqDrafts(s => { const n = { ...s }; delete n[row.id]; return n })
    const v = parseFloat(draftVal)
    if (!Number.isFinite(v) || v <= 0 || !limMmol) return
    const newMmol = v * limMmol
    const mwN = parseFloat(row.mw)
    if (!Number.isFinite(mwN) || mwN <= 0) return
    updateRow(row.id, { amount: String((newMmol * mwN).toFixed(3)), unit: 'mg' })
  }

  const hasSafetyData = rows.some(r => r.cas || ghsData[r.id])

  // GHS de las filas que ya tienen CID (guardadas de otras sesiones): se piden solas (con caché)
  const cidKey = rows.map(r => `${r.id}:${r.cid || ''}`).join('|')
  useEffect(() => {
    let alive = true
    rows.forEach(r => {
      if (!r.cid || ghsData[r.id]) return
      getGHSData(r.cid).then(g => { if (alive && g) setGhsData(s => ({ ...s, [r.id]: g })) }).catch(() => {})
    })
    return () => { alive = false }
  }, [cidKey]) // eslint-disable-line react-hooks/exhaustive-deps

  // Etiqueta de artículo (1a, 2a…) de cada fila: la de su molécula en el dibujo
  const articleBySmiles = useMemo(() => {
    const map = new Map()
    try {
      parseCanvas(getCanvas(activeId)).fragments.forEach((f, i) => {
        const c = f.smiles ? canonicalSmiles(f.smiles) : null
        if (c && !map.has(c)) map.set(c, `${i + 1}a`)
      })
    } catch { /* sin dibujo */ }
    return map
  }, [activeId, getCanvas])

  // Producto: obtenido y teórico (mg) para «Rendimiento aislado» y la columna Cantidad
  const prodRowMain = rows.find(r => r.role === 'producto')
  const obtainedMg = prodRowMain ? toMgProduct(prodRowMain) : null
  const prodMw = prodRowMain ? parseFloat(prodRowMain.mw) : NaN
  const theoreticalMg = (limMmol && Number.isFinite(prodMw) && prodMw > 0) ? limMmol * prodMw : null

  // Avisos: reactivos de la tabla con poco stock en el inventario del laboratorio
  const lowStockRows = rows.map(r => ({ r, inv: getInventoryEntry(r) })).filter(({ inv }) => inv && stockBadge(inv))

  // Menús: «Más» (cabecera de la tabla) y Rol de cada fila
  const [moreAnchor, setMoreAnchor] = useState(null)
  const [roleMenu, setRoleMenu] = useState(null)   // { el, rowId }

  const heaviestInput = (() => {
    let total = 0, best = null
    rows.forEach(r => {
      if (r.role === 'producto') return
      const m = toMg(r)
      if (m === null) return
      total += m
      if (!best || m > best.mg) best = { name: (r.name || r.cas || 'reactivo').toLowerCase(), mg: m }
    })
    return best && total > 0 ? { name: best.name, share: (best.mg / total) * 100 } : null
  })()

  const metric = (label, value, sub, bad = false, extra = null) => (
    <div className="rx-metric">
      <div className="rx-metric-label">{label}</div>
      <div className={`rx-metric-value${bad ? ' rx-bad' : ''}`}>{value}</div>
      {sub && <div className="rx-metric-sub">{sub}</div>}
      {extra}
    </div>
  )

  const mode = conditions.mode || CONDITION_CATEGORIES.find(c => c.fields.some(f => conditions[f.key]))?.key || 'batch'
  const modeCat = CONDITION_CATEGORIES.find(c => c.key === mode) || CONDITION_CATEGORIES[0]

  return (
    <div className="entry-table-inner">
      {autoLoading && (
        <div className="rxn-loading-bar"><Loader2 size={13} className="cas-spinner" /> {tr("Looking up data in PubChem…")}</div>
      )}

      {/* a) Métricas */}
      <div className="rx-metrics">
        {metric(tr('Isolated yield'),
          <span className="rx-yield">{yieldPct !== null ? `${fmtEs(yieldPct, 0)} %` : '—'}</span>,
          obtainedMg !== null ? `${fmtEs(obtainedMg, 0)} mg${theoreticalMg !== null ? ` ${tr('of')} ${fmtEs(theoreticalMg, 0)} mg` : ''}` : (theoreticalMg !== null ? trf("theoretical {mg} mg", { mg: fmtEs(theoreticalMg, 0) }) : null),
          yieldPct !== null && yieldPct < 20)}
        {metric(tr('Scale'),
          limMmol ? `${limMmol.toFixed(2).replace('.', decSep())} mmol` : '—',
          null, false,
          <button className="rx-metric-link" onClick={() => window.dispatchEvent(new Event('open-scale-calc'))}>{tr("Change scale →")}</button>)}
        {metric(tr("Concentration"), concentration !== null ? `${concentration.toFixed(2).replace('.', decSep())} M` : '—', limMmol ? tr('relative to the limiting reagent') : null)}
        {metric(tr("Solvent"), mlPerMmol !== null ? `${mlPerMmol.toFixed(1).replace('.', decSep())} mL/mmol` : '—', totalSolventVol !== null ? trf('{ml} mL in total', { ml: fmtEs(totalSolventVol, 2) }) : null)}
        {metric(tr("PMI (without work-up)"), pmi !== null ? pmi.toFixed(1).replace('.', decSep()) : '—', tr('kg input / kg product'), pmi !== null && pmi > 100)}
        {metric(tr("E-factor (without work-up)"), efactor !== null ? efactor.toFixed(1).replace('.', decSep()) : '—', heaviestInput ? trf("{name} weighs {pct} %", { name: heaviestInput.name, pct: Math.round(heaviestInput.share) }) : _('Ideally < 5 for fine chemicals'), efactor !== null && efactor > 50)}
      </div>

      {/* b) Condiciones */}
      <div className="rx-section">
        <div className="rx-cond-head">
          <span className="rx-cond-title">{tr("Conditions")}</span>
          <div className="rx-mode-chips" role="radiogroup" aria-label={tr("Reaction type")}>
            {CONDITION_CATEGORIES.map(cat => {
              const hasData = cat.fields.some(f => conditions[f.key])
              return (
                <button
                  key={cat.key}
                  role="radio"
                  aria-checked={mode === cat.key}
                  className={`rx-mode-chip${mode === cat.key ? ' active' : ''}`}
                  onClick={() => updateConditions({ mode: cat.key })}
                  title={hasData && mode !== cat.key ? tr('Has saved data') : undefined}
                >
                  {_(MODE_LABEL[cat.key] || cat.label)}{hasData && mode !== cat.key && <span className="rx-mode-dot" aria-hidden="true" />}
                </button>
              )
            })}
          </div>
        </div>

        <div className="rx-cond-grid">
          {(() => {
            const tempCard = (
              <div key="temp" className={`rx-cond-card${condChanged('temp').cls}`} title={condChanged('temp').title}>
                <label>{tr("Temperature (°C)")}</label>
                <input className="mono" value={conditions.temp} onChange={e => updateConditions({ temp: e.target.value })} placeholder="—" />
              </div>
            )
            const timeCard = (
              <div key="time" className={`rx-cond-card${condChanged('time').cls}`} title={condChanged('time').title}>
                <label>{tr("Time (h)")}</label>
                <input className="mono" value={conditions.time} onChange={e => updateConditions({ time: e.target.value })} placeholder="—" />
              </div>
            )
            const fieldCard = (f) => (
              <div key={f.key} className={`rx-cond-card${condChanged(f.key).cls}`} title={condChanged(f.key).title}>
                <label>{_(f.label)}</label>
                <input className={f.key === 'atmosphere' ? '' : 'mono'} value={conditions[f.key] || ''} placeholder={f.placeholder ? tr(f.placeholder) : undefined} onChange={e => setCondField(f.key, e.target.value)} />
              </div>
            )
            // Batch: Atmósfera, Temperatura, Tiempo, Agitación (orden de la maqueta)
            if (mode === 'batch') {
              const [first, ...rest] = modeCat.fields
              return [fieldCard(first), tempCard, timeCard, ...rest.map(fieldCard)]
            }
            return [tempCard, timeCard, ...modeCat.fields.map(fieldCard)]
          })()}
          {(conditions.extras || []).map(ex => {
            const before = baseline ? (baseline.conditions?.extras || []).find(b => b.id === ex.id) : null
            const exCh = baseline ? changed(before ? before.value : tr('(was not there)'), ex.value) : changed('', '')
            return (
            <div key={ex.id} className={`rx-cond-card${exCh.cls}`} title={exCh.title}>
              {ex.key === 'other'
                ? <input className="rx-cond-label-edit" value={ex.label} onChange={e => updateCondExtra(ex.id, 'label', e.target.value)} placeholder={_('Label')} />
                : <label>{_(ex.label)}</label>}
              <input className="mono" value={ex.value} onChange={e => updateCondExtra(ex.id, 'value', e.target.value)} placeholder="—" />
              <button className="rx-cond-remove" onClick={() => removeCondExtra(ex.id)} title={_('Remove')} aria-label={tr("Remove condition")}>×</button>
            </div>
            )
          })}
          <div className="rx-cond-add-wrap" ref={condDropRef}>
            <button className="rx-cond-add" onClick={() => setCondDropOpen(v => !v)}>
              <Plus size={14} /> {tr("Condition")}
            </button>
            {condDropOpen && (
              <div className="rxn-cond-dropdown">
                {EXTRA_COND_OPTIONS.filter(opt =>
                  opt.key === 'other' || !(conditions.extras || []).some(e => e.key === opt.key)
                ).map(opt => (
                  <button key={opt.key} className="rxn-cond-drop-item" onClick={() => addCondExtra(opt.key, opt.label)}>
                    {_(opt.label)}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* c) Estequiometría */}
      <div className="rx-stoich-head">
        <b className="rx-section-title">{tr("Stoichiometry")}</b>
        <span className="rx-section-sub">{tr("Imported from the drawing · MW, CAS and density from PubChem (cached)")}</span>
        <span className="rx-spacer" />
        <button className="rx-btn" onClick={addRow}>{tr("+ Reagent")}</button>
        {onExportCSV && <button className="rx-btn" onClick={onExportCSV}>CSV</button>}
        <button className="rx-btn" onClick={(e) => { const el = e.currentTarget; setMoreAnchor(a => a ? null : el) }} aria-haspopup="menu">
          {tr("⋯ More")}
        </button>
      </div>
      {moreAnchor && (
        <Popover anchorEl={moreAnchor} onClose={() => setMoreAnchor(null)} align="end" width={240} role="menu">
          <button className="ui-popover-item" onClick={() => { setMoreAnchor(null); importFromCanvas() }}><Download size={14} /> {tr("Import from the drawing")}</button>
          <button className="ui-popover-item" onClick={() => { setMoreAnchor(null); setShowCatalog(true) }}><BookOpen size={14} /> {tr("Reagent catalog")}</button>
          <button className="ui-popover-item" onClick={() => { setMoreAnchor(null); handleDeductInventory() }}>{tr("Deduct from inventory")}</button>
          <button className="ui-popover-item" onClick={() => { setMoreAnchor(null); setShowCombinatorics(true) }}>{tr("Generate combinations")}</button>
          <button className="ui-popover-item" onClick={() => { setMoreAnchor(null); addExtraCol() }}><Plus size={14} /> {tr("Add column")}</button>
        </Popover>
      )}

      {/* d) Tabla */}
      <div className="rx-table-box">
        <table className="rxn-data-table rx-table">
          <thead>
            <tr>
              <th className="rxn-col-role">{tr("Role")}</th>
              <th>{tr("Compound")}</th>
              <th className="num">MW</th>
              <th className="num">eq</th>
              <th className="num">mmol</th>
              <th>{tr("Amount")}</th>
              <th>{tr("Volume")}</th>
              <th>CAS</th>
              <th>{tr("Hazards")}</th>
              {extraCols.map((c, i) => (
                <th key={i}>
                  <input className="th-rename" value={c} onChange={(e) => renameExtraCol(i, e.target.value)} />
                  <button className="th-x" onClick={() => removeExtraCol(i)} title={_('Delete column')}><Trash2 size={10} /></button>
                </th>
              ))}
              <th style={{ width: 32 }} />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const mmol = mmols[i]
              const eq = (limMmol && mmol !== null) ? mmol / limMmol : null
              const cs = r.smiles ? canonicalSmiles(r.smiles) : null
              const synthInfo = cs ? synthMap.get(cs) : null
              const article = cs ? articleBySmiles.get(cs) : null
              const roleKey = r.isLimiting ? 'limitante' : (r.role || '')
              const isProduct = r.role === 'producto'
              const mg = toMg(r)
              const d = parseFloat(r.density)
              const volume = (r.unit === 'mL' || r.unit === 'µL')
                ? `${r.amount || '—'} ${r.unit}`
                : (mg !== null && Number.isFinite(d) && d > 0 ? `${fmtEs(mg / d / 1000, 3)} mL` : '—')
              return (
                <tr key={r.id} className={`${r.isLimiting ? 'limiting rx-row-limiting' : ''}${isProduct ? ' rx-row-product' : ''}`}>
                  <td className={`rxn-col-role${rowChanged(r, 'role').cls}`} title={rowChanged(r, 'role').title}>
                    <button
                      className={`rx-role rx-role--${roleKey || 'none'}`}
                      onClick={(e) => { const el = e.currentTarget; setRoleMenu(m => (m?.rowId === r.id ? null : { el, rowId: r.id })) }}
                      aria-haspopup="menu"
                      title={tr("Change role or mark as limiting")}
                    >
                      {ROLE_LABEL[roleKey] ? tr(ROLE_LABEL[roleKey]) : '—'}
                    </button>
                  </td>

                  <td className={`rxn-td-mol${rowChanged(r, 'name').cls}`} title={rowChanged(r, 'name').title}>
                    <div className="mol-cell-inner">
                      {article && <span className="rx-article">{article}</span>}
                      <input className="rxn-input" value={r.name}
                        onChange={(e) => handleNameChange(r, e.target.value)}
                        onBlur={() => {
                          setTimeout(() => setAutocomplete({ rowId: null, suggestions: [] }), 150)
                          handleNameBlur(r)
                        }}
                        placeholder={tr("Compound name")}
                        aria-label={tr("Compound name")} />
                      {r.role === 'disolvente' && concentration !== null && (
                        <span className="rx-conc">({concentration.toFixed(1).replace('.', decSep())} M)</span>
                      )}
                      {casLoading[r.id] && <Loader2 size={11} className="cas-spinner-inline" />}
                      {autocomplete.rowId === r.id && autocomplete.suggestions.length > 0 && (
                        <div className="rxn-autocomplete">
                          {autocomplete.suggestions.map((s, si) => (
                            <button key={si} className="rxn-ac-item" onMouseDown={() => applyAutocomplete(r, s)}>
                              <span className="rxn-ac-name">{s.name}</span>
                              {s.cas && <span className="rxn-ac-cas">{s.cas}</span>}
                            </button>
                          ))}
                        </div>
                      )}
                      <div className="mol-badges">
                        {synthInfo && (
                          <span
                            ref={synthPopover === r.id ? synthPopoverRef : null}
                            className="synth-badge synth-badge-clickable"
                            onClick={e => { e.stopPropagation(); setSynthPopover(p => p === r.id ? null : r.id) }}
                          >
                            {tr("Own")}
                            {synthPopover === r.id && (
                              <div className="synth-popover" onClick={e => e.stopPropagation()}>
                                <div className="synth-pop-title">{synthInfo.pageTitle}</div>
                                {synthInfo.batchId && (
                                  <div className="synth-pop-row">
                                    <span className="synth-pop-label">{_('Batch')}</span>
                                    <span className="synth-pop-batch">{synthInfo.batchId}</span>
                                  </div>
                                )}
                                {synthInfo.yieldPct != null && (
                                  <div className="synth-pop-row">
                                    <span className="synth-pop-label">{_('Best yield')}</span>
                                    <span className="synth-pop-yield">{synthInfo.yieldPct.toFixed(0)}%</span>
                                  </div>
                                )}
                                {synthInfo.mw && (
                                  <div className="synth-pop-row">
                                    <span className="synth-pop-label">MW</span>
                                    <span className="synth-pop-val">{Number(synthInfo.mw).toFixed(2)}</span>
                                  </div>
                                )}
                                <button className="synth-pop-goto" onClick={() => { setSynthPopover(null); openPage(synthInfo.pageId) }}>
                                  {tr("Go to the reaction →")}
                                </button>
                              </div>
                            )}
                          </span>
                        )}
                        {pubchemBadge[r.id] && <span className="pubchem-badge-sm">PubChem ✓</span>}
                        {(() => {
                          const inv = getInventoryEntry(r)
                          if (!inv) return null
                          const curr = parseFloat(inv.currentAmount)
                          return (
                            <span className="rxn-inv-badge" title={trf('Inventory: {amount} {unit} available', { amount: inv.currentAmount, unit: inv.unit })}>
                              {tr("In stock:")} {Number.isFinite(curr) ? `${curr} ${inv.unit}` : inv.currentAmount}
                            </span>
                          )
                        })()}
                      </div>
                    </div>
                  </td>

                  <td className={rowChanged(r, 'mw').cls.trim() || undefined} title={rowChanged(r, 'mw').title}><input className="rxn-input num mono" value={r.mw} onChange={(e) => updateRow(r.id, { mw: e.target.value })} placeholder="—" aria-label={tr('MW (g/mol)')} /></td>

                  {/* eq — editable, recalcula la cantidad al salir */}
                  <td>
                    <input
                      className="rxn-input num mono rxn-editable-calc"
                      value={eqDrafts[r.id] !== undefined ? eqDrafts[r.id] : (fmt(eq, 2) || '')}
                      onChange={e => setEqDrafts(s => ({ ...s, [r.id]: e.target.value }))}
                      onFocus={() => setEqDrafts(s => ({ ...s, [r.id]: fmt(eq, 2) || '' }))}
                      onBlur={() => commitEq(r, eqDrafts[r.id])}
                      placeholder="—"
                      aria-label={tr("Equivalents")}
                    />
                  </td>

                  {/* mmol — editable, recalcula la cantidad al salir */}
                  <td>
                    <input
                      className="rxn-input num mono rxn-editable-calc"
                      value={mmolDrafts[r.id] !== undefined ? mmolDrafts[r.id] : (fmt(mmol) || '')}
                      onChange={e => setMmolDrafts(s => ({ ...s, [r.id]: e.target.value }))}
                      onFocus={() => setMmolDrafts(s => ({ ...s, [r.id]: fmt(mmol) || '' }))}
                      onBlur={() => commitMmol(r, mmolDrafts[r.id])}
                      placeholder="—"
                      aria-label="mmol"
                    />
                  </td>

                  {/* Cantidad (producto: obtenido / teórico) */}
                  <td className={!isProduct ? (rowChanged(r, 'amount').cls.trim() || undefined) : undefined} title={!isProduct ? rowChanged(r, 'amount').title : undefined}>
                    {isProduct ? (
                      <div className="obtained-cell">
                        <input className="rxn-input num mono" value={r.obtained} onChange={(e) => updateRow(r.id, { obtained: e.target.value })} placeholder="—" aria-label={tr("Obtained")} />
                        <select className="rxn-select unit-mini" value={r.obtainedUnit} onChange={(e) => updateRow(r.id, { obtainedUnit: e.target.value })} aria-label={tr("Unit of the obtained amount")}>
                          <option value="mg">mg</option>
                          <option value="g">g</option>
                          <option value="mmol">mmol</option>
                        </select>
                        <span className="rx-theoretical mono">/ {theoreticalMg !== null ? fmtEs(theoreticalMg, 0) : '—'}</span>
                      </div>
                    ) : (
                      <div className="obtained-cell">
                        <input className="rxn-input num mono" value={r.amount} onChange={(e) => updateRow(r.id, { amount: e.target.value })} placeholder="—" aria-label={tr("Amount")} />
                        <select className="rxn-select unit-mini" value={r.unit} onChange={(e) => handleUnitChange(r.id, e.target.value)} aria-label={tr("Unit")}>
                          {UNITS.map(u => <option key={u} value={u}>{u}</option>)}
                        </select>
                      </div>
                    )}
                  </td>

                  {/* Volumen (calculado) + densidad editable */}
                  <td className={!isProduct ? (rowChanged(r, 'density').cls.trim() || undefined) : undefined} title={!isProduct ? rowChanged(r, 'density').title : undefined}>
                    <div className="rx-vol-cell">
                      <span className="mono">{isProduct ? '—' : volume}</span>
                      {!isProduct && (
                        <input className="rxn-input num mono rx-density" value={r.density} onChange={(e) => updateRow(r.id, { density: e.target.value })} placeholder="ρ" title={tr("Density (g/mL)")} aria-label={tr("Density (g/mL)")} />
                      )}
                    </div>
                  </td>

                  <td>
                    <div className="cas-cell">
                      <input className="rxn-input mono" value={r.cas}
                        onChange={(e) => updateRow(r.id, { cas: e.target.value })}
                        onBlur={() => handleCasLookup(r)}
                        placeholder="CAS" aria-label="CAS" />
                    </div>
                  </td>

                  <td>
                    <div className="rx-ghs">
                      {(ghsData[r.id]?.pictograms || []).length > 0 && (
                        <span className="rx-ghs-pill" title={(ghsData[r.id]?.hStatements || []).join('\n') || ghsData[r.id].pictograms.join(', ')}>
                          {ghsCompact(ghsData[r.id].pictograms)}
                        </span>
                      )}
                      {!(ghsData[r.id]?.pictograms?.length) && <span className="rxn-dim">—</span>}
                    </div>
                  </td>

                  {extraCols.map((c, idx) => (
                    <td key={idx}>
                      <input className="rxn-input" value={r.extra?.[c] || ''} onChange={(e) => updateExtra(r.id, c, e.target.value)} />
                    </td>
                  ))}
                  <td className="rxn-td-action">
                    <button className="row-del" onClick={() => removeRow(r.id)} title={_('Delete row')}><Trash2 size={12} /></button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {roleMenu && (
        <Popover anchorEl={roleMenu.el} onClose={() => setRoleMenu(null)} width={220} role="menu">
          {(() => {
            const row = rows.find(x => x.id === roleMenu.rowId)
            if (!row) return null
            return (
              <>
                <button className="ui-popover-item" onClick={() => { toggleLimiting(row.id); setRoleMenu(null) }}>
                  <Star size={14} /> {row.isLimiting ? tr('Unmark as limiting') : tr('Mark as limiting')}
                </button>
                <div className="ui-popover-title" style={{ marginTop: 4 }}>{tr("Role")}</div>
                {ROLE_OPTIONS.map(o => (
                  <button
                    key={o.value || 'none'}
                    className={`ui-popover-item${row.role === o.value ? ' active' : ''}`}
                    onClick={() => {
                      const patch = { role: o.value }
                      if (o.value === 'disolvente' && row.unit === 'mg') patch.unit = 'mL'
                      updateRow(row.id, patch)
                      setRoleMenu(null)
                    }}
                  >
                    <span className={`rx-role-dot rx-role--${o.value || 'none'}`} aria-hidden="true">●</span> {tr(o.label)}
                  </button>
                ))}
              </>
            )
          })()}
        </Popover>
      )}

      {/* e) Avisos */}
      {lowStockRows.length > 0 && (
        <div className="rx-warning" role="status">
          <AlertTriangle size={15} />
          <span>
            {tr("Low stock in the inventory:")} {lowStockRows.map(({ r, inv }) => `${r.name || r.cas} (${trf('{amount} {unit} left', { amount: inv.currentAmount, unit: inv.unit })})`).join(', ')}.
          </span>
          <button className="rx-warning-link" onClick={() => window.dispatchEvent(new Event('open-lab-inventory'))}>{tr("See inventory")}</button>
        </div>
      )}

      {/* f) Datos de seguridad */}
      {hasSafetyData && (
        <div className="rx-card">
          <button className="rxn-safety-toggle rx-card-toggle" onClick={() => setSafetyOpen(v => !v)} aria-expanded={safetyOpen}>
            {safetyOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            <Shield size={13} />
            <span>{tr("Safety data")}</span>
          </button>
          {safetyOpen && (
            <table className="rxn-safety-table">
              <thead>
                <tr>
                  <th>{tr("Compound")}</th>
                  <th>CAS</th>
                  <th>GHS</th>
                </tr>
              </thead>
              <tbody>
                {rows.filter(r => r.name || r.cas || ghsData[r.id]).map(r => (
                  <tr key={r.id}>
                    <td className="rxn-safety-name">{r.name || '—'}</td>
                    <td>
                      <div className="cas-cell">
                        <input className="rxn-input mono" value={r.cas}
                          onChange={(e) => updateRow(r.id, { cas: e.target.value })}
                          onBlur={() => handleCasLookup(r)}
                          placeholder="CAS" />
                        {casLoading[r.id] && <Loader2 size={12} className="cas-spinner" />}
                      </div>
                    </td>
                    <td className="ghs-cell">
                      {ghsData[r.id]?.pictograms?.map(code => (
                        <span key={code} className="ghs-dot" style={{ background: ghsColor(code) }}
                          title={`${code}\n${(ghsData[r.id]?.hStatements || []).join('\n') || ''}`} />
                      ))}
                      {(ghsData[r.id]?.hStatements || []).length > 0 && (
                        <span className="rx-hstatements">{ghsData[r.id].hStatements.join(' · ')}</span>
                      )}
                      {!ghsData[r.id] && r.cas && (
                        <span className="rxn-dim" style={{fontSize:10}}>{_('Fetch via CAS lookup')}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {showCatalog && <ReagentCatalogModal onClose={() => setShowCatalog(false)} onInsert={insertRowFromCatalog} />}
      {showCombinatorics && <CombinatoricsModal onClose={() => setShowCombinatorics(false)} onGenerate={handleGenerate} />}
    </div>
  )
}

export default function TableTab({ tab, onChange, autoImport = false, single = false }) {
  const _ = useT()
  const { activeId, getBatchId, takeRunBatch, applyRestoredPage, isGuest } = useApp()
  const pageBatchId = getBatchId(activeId)
  const base = ensureData(tab)
  const data = Array.isArray(base.runs)
    ? base
    : migrateToRuns(migrateEntries(base), { pageBatch: single ? '' : (pageBatchId || ''), fallbackId: `run-${tab.id}-1` })
  const allRuns = data.runs
  const runs = allRuns.filter(r => !r.deleted_at)
  const deletedRuns = allRuns.filter(r => r.deleted_at)
  const activeRun = runs.find(r => r.id === data.activeRunId) || runs[0]
  const activeIndex = runs.indexOf(activeRun)
  const bestRun = runs.length > 1 ? getBestRun(runs) : null

  // Datos más recientes (para «Deshacer», que llega más tarde)
  const dataRef = useRef(data)
  useEffect(() => { dataRef.current = data })

  // Guardado único de la migración entradas → ejecuciones (con legacy_backup).
  // Las ejecuciones sin batch (entradas 2, 3… antiguas sin número) reciben uno del contador.
  const migrationSavedRef = useRef(false)
  useEffect(() => {
    if (migrationSavedRef.current || single) return
    migrationSavedRef.current = true
    if (Array.isArray(tab.data?.runs)) return
    if (!tab.data || !(tab.data.entries || tab.data.rows)) return
    const used = data.runs.map(r => r.batch).filter(Boolean)
    ;(async () => {
      const runs = []
      for (const [i, r] of data.runs.entries()) {
        if (i === 0 || r.batch) { runs.push(r); continue }
        const b = await takeRunBatch(activeId, used)
        used.push(b)
        runs.push({ ...r, batch: b })
      }
      onChange({ ...data, runs })
    })()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const save = (patch) => onChange({ ...data, ...patch })
  const saveRuns = (newRuns, patch = {}) => save({ runs: newRuns, ...patch })

  const updateActiveFromEntry = (entry) => {
    if (activeRun?.cierre) return // cerrada y firmada: no se cambia (el servidor tampoco lo deja)
    saveRuns(allRuns.map(r => (r.id === activeRun.id ? applyEntryToRun(r, entry) : r)))
  }

  const selectRun = (id) => { if (id !== activeRun?.id) save({ activeRunId: id }) }

  // «+ Repetir reacción»: copia la ejecución que se está viendo, batch nuevo, fecha de hoy
  const repeatRun = async () => {
    if (!activeRun) return
    const batch = await takeRunBatch(activeId, allRuns.map(r => r.batch).filter(Boolean))
    const newRun = cloneRunForRepeat(activeRun, { batch, newRowId })
    saveRuns([...allRuns, newRun], { activeRunId: newRun.id })
    notify(trf("New run {batch} copied from {source}", { batch: batch || '', source: runLabel(activeRun, activeIndex) }).replace('  ', ' '))
  }

  const renameRun = async (run, index) => {
    if (run.cierre) { notify(_('This run is closed and signed. Reopen it to change it.'), { type: 'error' }); return }
    const name = await promptDialog({
      title: tr("Rename run"),
      label: trf('Name (empty = {fallback})', { fallback: run.batch || trf('Run {n}', { n: index + 1 }) }),
      defaultValue: run.nombre || run.batch || '',
      confirmLabel: tr("Rename"),
    })
    if (name === null || name === undefined) return
    const nombre = name.trim() === run.batch ? '' : name.trim()
    saveRuns(allRuns.map(r => (r.id === run.id ? { ...r, nombre } : r)))
  }

  const deleteRun = (run, index) => {
    if (run.cierre) { notify(_('This run is closed and signed. Reopen it to change it.'), { type: 'error' }); return }
    if (runs.length <= 1) { notify(tr("The only run cannot be deleted."), { type: 'error' }); return }
    const label = runLabel(run, index)
    const rest = runs.filter(r => r.id !== run.id)
    saveRuns(
      allRuns.map(r => (r.id === run.id ? { ...r, deleted_at: new Date().toISOString() } : r)),
      { activeRunId: activeRun?.id === run.id ? rest[0].id : activeRun?.id },
    )
    notify(trf("Run {name} moved to the trash", { name: label }), { undo: () => restoreRun(run.id) })
  }

  const restoreRun = (id) => {
    const cur = dataRef.current
    onChange({
      ...cur,
      runs: (cur.runs || []).map(r => {
        if (r.id !== id) return r
        const copy = { ...r }
        delete copy.deleted_at
        return copy
      }),
    })
  }

  // ── Cerrar y firmar / reabrir ──
  const canSign = !single && !isGuest
  const closeRun = async (run, index) => {
    const ok = await confirmDialog({
      title: fill(_('Close and sign {run}?'), { run: runLabel(run, index) }),
      message: _('Nobody will be able to change this run (table, conditions, results or notes). Your name, the date and a SHA-256 fingerprint of its content are saved. To change it later you will have to reopen it and write why.'),
      confirmLabel: _('Close and sign'),
      cancelLabel: _('Cancel'),
    })
    if (!ok) return
    const { data: page, error } = await closeRunOnServer(activeId, run.id)
    if (error) { notify(error.message, { type: 'error' }); return }
    applyRestoredPage(page)
    notify(fill(_('{run} closed and signed.'), { run: runLabel(run, index) }), { type: 'success' })
  }
  const reopenRun = async (run, index) => {
    const motivo = await promptDialog({
      title: fill(_('Reopen {run}'), { run: runLabel(run, index) }),
      label: _('Why does it need to be reopened? (it stays in the history)'),
      placeholder: _('e.g. the product was weighed wrong'),
      confirmLabel: _('Reopen'),
    })
    if (motivo === null || motivo === undefined) return
    if (motivo.trim().length < 3) { notify(_('Write the reason to reopen the run.'), { type: 'error' }); return }
    const { data: page, error } = await reopenRunOnServer(activeId, run.id, motivo.trim())
    if (error) { notify(error.message, { type: 'error' }); return }
    applyRestoredPage(page)
    notify(fill(_('{run} reopened.'), { run: runLabel(run, index) }), { type: 'success' })
  }

  const [runMenu, setRunMenu] = useState(null) // { el, run, index }
  const [showTrash, setShowTrash] = useState(false)

  const exportCSV = () => {
    const header = [tr("Compound"), 'CAS', tr('MW (g/mol)'), tr("Amount"), tr("Unit"), tr("Density (g/mL)"), 'mmol', 'eq', tr("Role"), tr("Obtained"), tr('Yield (%)'), tr('Temperature'), tr('Time'), tr("Irradiation")]
    const lines = []
    runs.map(runToEntry).forEach((entry, idx) => {
      lines.push(`"${runLabel(runs[idx], idx)}${runs[idx].fecha ? ' · ' + fmtFecha(runs[idx].fecha) : ''}"`)
      lines.push(header.join(','))
      const entryMmols = entry.rows.map(computeMmol)
      const lIdx = entry.rows.findIndex(r => r.isLimiting)
      const lMmol = lIdx >= 0 ? entryMmols[lIdx] : null
      entry.rows.forEach((r, i) => {
        const mmol = entryMmols[i]
        const eq = (lMmol && mmol !== null) ? mmol / lMmol : null
        const mw = parseFloat(r.mw)
        const amt = parseFloat(r.obtained)
        let obtMmol = null
        if (Number.isFinite(amt)) {
          if (r.obtainedUnit === 'mmol') obtMmol = amt
          else if (Number.isFinite(mw) && mw > 0) {
            if (r.obtainedUnit === 'mg') obtMmol = amt / mw
            else if (r.obtainedUnit === 'g') obtMmol = (amt * 1000) / mw
          }
        }
        const yieldPct = (r.role === 'producto' && lMmol && obtMmol !== null) ? (obtMmol / lMmol) * 100 : null
        const cond = entry.conditions || {}
        const cells = [
          r.name, r.cas, r.mw, r.amount, r.unit, r.density,
          fmt(mmol), fmt(eq, 2), r.role,
          r.obtained ? `${r.obtained} ${r.obtainedUnit}` : '',
          fmt(yieldPct, 1),
          cond.temp || '', cond.time || '', cond.irradiation || ''
        ].map(v => `"${String(v ?? '').replace(/"/g, '""')}"`)
        lines.push(cells.join(','))
      })
      lines.push('')
    })
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url; a.download = 'tabla.csv'; a.click()
    URL.revokeObjectURL(url)
  }

  if (!activeRun) return null

  // Ejecución de origen (para marcar lo que ha cambiado)
  const originRun = activeRun.origen ? allRuns.find(r => r.id === activeRun.origen) : null
  const baseline = originRun ? { rows: originRun.tabla?.rows || [], conditions: originRun.condiciones || {} } : null

  const pctLabel = (y) => (Number.isFinite(y) ? `${Math.round(y)} %` : '— %')

  // «Comparar ejecuciones»: cada fila se compara con su ejecución de origen (o con la anterior)
  const COMPARE_COLS = [
    { key: 'catalizador', label: tr("Catalyst") },
    { key: 'ligando', label: tr("Ligand") },
    { key: 'base', label: tr('Base') },
    { key: 'disolvente', label: tr("Solvent") },
    { key: 'temp', label: 'T (°C)', mono: true },
    { key: 'time', label: 't (h)', mono: true },
    { key: 'escala', label: tr("Scale (mmol)"), mono: true, num: 2 },
    { key: 'rendimiento', label: tr("Yield"), mono: true, pct: true },
  ]
  const compareRows = runs.map(r => ({ run: r, v: compareValues(r) }))
  const cellText = (col, val) => {
    if (col.pct) return Number.isFinite(val) ? `${fmtEs(val, 0)} %` : '—'
    if (col.num) return Number.isFinite(val) ? fmtEs(val, col.num) : '—'
    return val ? String(val) : '—'
  }

  return (
    <div className="rxn-table">
      {!single && (
        <div className="run-bar" role="tablist" aria-label={tr("Runs")}>
          {runs.map((r, i) => {
            const isActive = r.id === activeRun.id
            const isBest = bestRun && bestRun.id === r.id
            return (
              <span key={r.id} className={`run-chip${isActive ? ' active' : ''}`}>
                <button
                  className="run-chip-main"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => selectRun(r.id)}
                  onDoubleClick={() => renameRun(r, i)}
                  title={`${r.batch || ''}${r.fecha ? ` · ${fmtFecha(r.fecha)}` : ''}${r.nombre ? ` · ${r.nombre}` : ''}`}
                >
                  {r.cierre && <Lock size={11} className="run-chip-lock" aria-label={_('closed')} />}
                  {runLabel(r, i)} · {pctLabel(r.rendimiento)}{isBest ? ' ★' : ''}
                </button>
                {isActive && (
                  <button
                    className="run-chip-more"
                    aria-label={tr("Run options")}
                    aria-haspopup="menu"
                    onClick={(e) => { const el = e.currentTarget; setRunMenu(m => (m ? null : { el, run: r, index: i })) }}
                  >⋯</button>
                )}
              </span>
            )
          })}
          <button className="rx-btn run-repeat-btn" onClick={repeatRun} title={tr("Copies the run you are viewing with a new batch")}>
            {tr("+ Repeat reaction")}
          </button>
          {deletedRuns.length > 0 && (
            <button className="run-trash-link" onClick={() => setShowTrash(v => !v)}>
              Papelera ({deletedRuns.length})
            </button>
          )}
          {runMenu && (
            <RowMenu
              anchorEl={runMenu.el}
              onClose={() => setRunMenu(null)}
              items={[
                ...(!runMenu.run.cierre ? [{ label: tr('Rename…'), onClick: () => renameRun(runMenu.run, runMenu.index) }] : []),
                { label: tr("Repeat this run"), onClick: repeatRun },
                ...(canSign ? [runMenu.run.cierre
                  ? { label: _('Reopen…'), icon: LockOpen, onClick: () => reopenRun(runMenu.run, runMenu.index) }
                  : { label: _('Close and sign…'), icon: Lock, onClick: () => closeRun(runMenu.run, runMenu.index) }] : []),
                ...(!runMenu.run.cierre ? [{ sep: true }, { label: tr("Move to the trash"), icon: Trash2, danger: true, onClick: () => deleteRun(runMenu.run, runMenu.index) }] : []),
              ]}
            />
          )}
        </div>
      )}

      {!single && showTrash && deletedRuns.length > 0 && (
        <div className="run-trash rx-card">
          {deletedRuns.map(r => (
            <div key={r.id} className="run-trash-row">
              <span className="mono">{r.nombre || r.batch || tr("Run")}</span>
              <span className="run-trash-date">{tr("deleted on")} {fmtFecha((r.deleted_at || '').slice(0, 10))}</span>
              <button className="rx-btn" onClick={() => restoreRun(r.id)}>{tr("Restore")}</button>
            </div>
          ))}
        </div>
      )}

      {!single && originRun && (
        <div className="run-origin-note">
          {tr("Copied from")} <b className="mono">{runLabel(originRun, runs.indexOf(originRun))}</b>
          {activeRun.fecha ? ` · ${fmtFecha(activeRun.fecha)}` : ''} {tr("· what you change from it is marked in")} <span className="rx-changed-swatch">{tr("orange")}</span>
        </div>
      )}

      {activeRun.cierre && (
        <div className="run-closed-band" role="note">
          <Lock size={14} aria-hidden="true" />
          <span>{closedLabel(activeRun.cierre, _, fill)}</span>
          <span className="run-closed-hash mono" title={`SHA-256 ${activeRun.cierre.hash}`}>SHA-256 {String(activeRun.cierre.hash).slice(0, 12)}…</span>
          {canSign && (
            <button className="rx-btn run-closed-reopen" onClick={() => reopenRun(activeRun, activeIndex)}>
              <LockOpen size={13} aria-hidden="true" /> {_('Reopen…')}
            </button>
          )}
        </div>
      )}
      {/* Cerrada: todo lo de dentro queda desactivado (fieldset disabled) */}
      <fieldset className="run-fieldset" disabled={!!activeRun.cierre}>
        <EntryTable
          key={activeRun.id}
          entry={runToEntry(activeRun)}
          autoImport={autoImport && activeIndex === 0 && !activeRun.cierre}
          onUpdate={updateActiveFromEntry}
          onExportCSV={exportCSV}
          baseline={baseline}
        />
      </fieldset>

      {!single && runs.length >= 2 && (
        <div className="run-compare rx-card">
          <div className="run-compare-head">
            <b className="rx-section-title">{tr("Compare runs")}</b>
            <span className="rx-section-sub">{trf(runs.length === 1 ? '{n} run' : '{n} runs', { n: runs.length })}{bestRun ? ` · ${trf('best {pct}', { pct: pctLabel(bestRun.rendimiento) })}` : ''} {tr("· what changes from the source run, highlighted")}</span>
          </div>
          <div className="run-compare-scroll">
            <table className="run-compare-table">
              <thead>
                <tr>
                  <th>Batch</th>
                  <th>{tr('Date')}</th>
                  {COMPARE_COLS.map(c => <th key={c.key}>{c.label}</th>)}
                </tr>
              </thead>
              <tbody>
                {compareRows.map(({ run, v }, i) => {
                  const refRow = compareRows.find(x => x.run.id === run.origen) || (i > 0 ? compareRows[i - 1] : null)
                  return (
                    <tr
                      key={run.id}
                      className={`${run.id === activeRun.id ? 'active' : ''}${bestRun?.id === run.id ? ' best' : ''}`}
                      onClick={() => selectRun(run.id)}
                    >
                      <td className="mono">{runLabel(run, i)}{bestRun?.id === run.id ? ' ★' : ''}</td>
                      <td className="mono">{fmtFecha(run.fecha)}</td>
                      {COMPARE_COLS.map(c => {
                        const txt = cellText(c, v[c.key])
                        const before = refRow && c.key !== 'rendimiento' ? cellText(c, refRow.v[c.key]) : null
                        const diff = before !== null && before !== txt
                        return (
                          <td key={c.key} className={`${c.mono ? 'mono' : ''}${diff ? ' rx-changed' : ''}`} title={diff ? trf('before: {value}', { value: before }) : undefined}>
                            {txt}
                          </td>
                        )
                      })}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
