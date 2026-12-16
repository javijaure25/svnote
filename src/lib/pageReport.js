/**
 * «Informe» de una página: convierte el JSON completo de una página
 * (el de datos/paginas/<id>.svnote.json: cabecera + canvas + tabs) en una estructura
 * fácil de pintar. La usan la vista de solo lectura de las páginas ajenas y las
 * exportaciones (PDF, Word, Excel). Sin React y sin dependencias del navegador.
 */
import { getRuns, runProcedure } from './runs.js'
import { computeMmol, fmt } from './reactionStats.js'
import { tabTypeLabel } from './tabTypes.js'

const DOC_TYPES = ['notes', 'procedure']

/** Etiquetas de los campos fijos de Caracterización (claves en inglés para i18n) */
export const CHAR_LABELS = {
  rf: 'Rf', rf_eluent: 'Eluent', mp: 'Melting point (mp)', bp: 'Boiling point (bp)', alphaD: '[α]D',
  ir: 'IR (cm⁻¹)', ea: 'Elemental analysis', appearance: 'Appearance', other: 'Other',
  hrms_technique: 'Technique', hrms_ionization: 'Ionization', hrms_ion: 'Ion', hrms_formula: 'Formula',
  hrms_calc: 'Calcd', hrms_found: 'Found',
}

/** Papel de un reactivo en la tabla: se guarda el código; esta es su etiqueta (clave en inglés) */
export const ROLE_LABELS = {
  limitante: 'Limiting', reactivo: 'Reagent', catalizador: 'Catalyst', ligando: 'Ligand', base: 'Base', acido: 'Acid',
  disolvente: 'Solvent', aditivo: 'Additive', producto: 'Product',
}

/** Imagen SVG guardada por Ketcher, como <img> (así nunca se ejecuta nada de dentro) */
export const svgToDataUrl = (svg) => (svg ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` : '')

const isText = (v) => typeof v === 'string' || typeof v === 'number'

/** Adjuntos que haya en cualquier sitio del JSON de una pestaña: objetos con nombre y dataUrl/path */
export function findAttachments(data, acc = [], seen = new Set()) {
  if (!data || typeof data !== 'object' || seen.has(data)) return acc
  seen.add(data)
  if (Array.isArray(data)) { data.forEach(x => findAttachments(x, acc, seen)); return acc }
  if ((data.dataUrl || data.path) && (data.name || data.fileName)) {
    acc.push({ name: data.name || data.fileName, size: data.size ?? null, type: data.type || '', path: data.path || '', dataUrl: data.dataUrl || '' })
    return acc
  }
  for (const v of Object.values(data)) findAttachments(v, acc, seen)
  return acc
}

/**
 * Nombre legible (clave en inglés para i18n) de las claves internas de las pestañas. Las claves
 * que no están aquí son nombres que ha puesto el usuario (columnas propias…) y se dejan tal cual.
 */
export const FIELD_LABELS = {
  ...CHAR_LABELS,
  entries: 'Entry', label: 'Name', yield: 'Yield', conditions: 'Conditions', smiles: 'SMILES', notes: 'Notes',
  charData: '', fields: '', extra: '', nmrData: 'NMR', notesData: 'Notes', text: '', value: '',
  nmrText: 'NMR', analyses: 'Analysis', name: 'Name', column: 'Column', mobilePhase: 'Mobile phase', flow: 'Flow',
  wavelength: 'Wavelength', temp: 'Temperature', peaks: 'Peak', tr: 'tR', area: 'Area', areaPct: 'Area %',
  refs: 'Reference', doi: 'DOI', title: 'Title', authors: 'Authors', journal: 'Journal', year: 'Year',
  volume: 'Volume', pages: 'Pages', tasks: 'Task', done: 'Done', due: 'Due date', solvent: 'Solvent',
  instrument: 'Instrument', frequency: 'Frequency', time: 'Time', atmosphere: 'Atmosphere', rate: 'Ramp (°C/min)',
}
// Claves internas que no se enseñan (identificadores, estructuras, ajustes de la vista)
const HIDDEN_KEYS = ['id', 'dataUrl', 'path', 'svg', 'files', 'deleted_at', 'activeRunId', 'legacy_backup', 'molfile', 'mol',
  'optKey', 'extraPeakCols', 'extraCols', 'view', 'sort', 'filter', 'order', 'collapsed', 'ketcher_svg', 'color', 'width', 'height']

/**
 * Valores sueltos de una pestaña «genérica» (para que todo se vea): [{label, parts, value}].
 * parts = [{ text, known, n }]: known = clave del diccionario (se traduce al pintarla), n = n.º de la lista.
 * Los pares { label, value } (campos extra) se enseñan como «label: value».
 */
function genericFields(data, prefix = [], acc = [], depth = 0) {
  if (!data || typeof data !== 'object' || depth > 4) return acc
  const add = (parts, value) => acc.push({ parts, label: parts.map(p => `${p.text}${p.n ? ` ${p.n}` : ''}`).filter(Boolean).join(' · '), value })
  const part = (k, n) => (k in FIELD_LABELS ? { text: FIELD_LABELS[k], known: true, n } : { text: k, known: false, n })
  const clean = (parts) => parts.filter(p => p.text || p.n)
  // Par «nombre / valor» de un campo extra: el nombre lo ha puesto el usuario
  if (!Array.isArray(data) && typeof data.label === 'string' && 'value' in data && isText(data.value)) {
    if (String(data.value).trim()) add(clean([...prefix, { text: data.label, known: false }]), String(data.value))
    return acc
  }
  for (const [k, v] of Object.entries(data)) {
    if (HIDDEN_KEYS.includes(k)) continue
    if (isText(v)) {
      const s = String(v)
      if (s && s.length < 4000 && !s.startsWith('data:') && !/^\s*\n?\s*(?:Actelion|-?OEChem|\$RXN)/.test(s)) add(clean([...prefix, part(k)]), s)
    } else if (Array.isArray(v) && v.length && v.every(isText)) {
      const s = v.map(String).filter(Boolean).join(', ')   // autores, columnas… en una línea
      if (s) add(clean([...prefix, part(k)]), s)
    } else if (Array.isArray(v)) {
      v.slice(0, 50).forEach((x, i) => {
        const pi = part(k, v.length > 1 ? i + 1 : null)
        if (isText(x)) { if (String(x)) add(clean([...prefix, pi]), String(x)) }
        else genericFields(x, [...prefix, pi], acc, depth + 1)
      })
    } else if (v && typeof v === 'object') genericFields(v, [...prefix, part(k)], acc, depth + 1)
  }
  return acc
}

export function runReport(run, index) {
  const rows = run.tabla?.rows || []
  const mmols = rows.map(computeMmol)
  const lim = rows.findIndex(r => r.isLimiting)
  const limMmol = lim >= 0 ? mmols[lim] : null
  const c = run.condiciones || {}
  const conds = []
  if (c.temp) conds.push({ key: 'temp', label: 'Temperature', value: `${c.temp} °C` })
  if (c.time) conds.push({ key: 'time', label: 'Time', value: `${c.time} h` })
  for (const e of c.extras || []) if (e?.value) conds.push({ key: e.key || e.id, label: e.label || e.key || '', value: String(e.value) })
  for (const [k, v] of Object.entries(c)) {
    if (['temp', 'time', 'extras', 'mode'].includes(k) || !isText(v) || !String(v)) continue
    conds.push({ key: k, label: k, value: String(v) })
  }
  return {
    id: run.id,
    label: run.nombre || run.batch || `#${index + 1}`,
    batch: run.batch || '',
    fecha: run.fecha || '',
    rendimiento: Number.isFinite(run.rendimiento) ? run.rendimiento : null,
    obtenido: Number.isFinite(run.obtenido) ? run.obtenido : null,
    notas: run.notas || '',
    cierre: run.cierre || null,
    condiciones: conds,
    filas: rows.map((r, i) => ({
      nombre: r.name || '',
      rol: r.isLimiting ? 'limitante' : (r.role || ''),
      mw: r.mw ? String(r.mw) : '',
      cantidad: r.amount ? `${r.amount} ${r.unit || ''}`.trim() : '',
      mmol: fmt(mmols[i]),
      eq: limMmol && mmols[i] !== null ? fmt(mmols[i] / limMmol, 2) : '',
      obtenido: r.obtained ? `${r.obtained} ${r.obtainedUnit || ''}`.trim() : '',
      cas: r.cas || '',
      smiles: r.smiles || '',
    })),
  }
}

/**
 * @param page  JSON completo de la página
 * @param opts.personName (id) → nombre
 * @param opts.fragmentLabel (fragIdx) → nombre de la molécula del esquema (opcional)
 */
export function buildPageReport(page, { personName = () => '', fragmentLabel = (i) => `#${i + 1}` } = {}) {
  const tabs = (page.tabs || []).filter(t => !t.deleted_at).sort((a, b) => (a.frag_idx - b.frag_idx) || ((a.tab_order ?? 0) - (b.tab_order ?? 0)))
  const report = {
    id: page.id,
    title: page.title || '',
    batch: page.batch_id || '',
    status: page.status || '',
    tags: page.tags || [],
    autor: page.autor || page.user_id || null,
    autorNombre: personName(page.autor || page.user_id),
    created_at: page.created_at || null,
    updated_at: page.updated_at || null,
    esquemaSvg: page.canvas?.ketcher_svg || '',
    molfile: page.canvas?.molfile || '',
    ejecuciones: [],
    caracterizacion: [],
    procedimiento: '',
    notas: '',
    adjuntos: [],
    otras: [],
  }

  for (const t of tabs) {
    const data = t.data || {}
    const donde = t.frag_idx >= 0 ? fragmentLabel(t.frag_idx) : ''
    const tipo = tabTypeLabel(t.tab_type)
    findAttachments(data).forEach(a => report.adjuntos.push({ ...a, pestana: tipo, donde }))

    if ((t.tab_type === 'reaction-data' || (t.tab_type === 'table' && (data.runs || data.entries))) && t.frag_idx === -1) {
      const proc = tabs.find(x => x.tab_type === 'procedure' && x.frag_idx === -1)?.data
      for (const r of getRuns(data)) {
        const rr = runReport(r, report.ejecuciones.length)
        rr.notas = runProcedure(proc, r)
        report.ejecuciones.push(rr)
      }
    } else if (t.tab_type === 'characterization') {
      const campos = []
      for (const [k, v] of Object.entries(data.fields || {})) if (isText(v) && String(v).trim()) campos.push({ key: k, label: CHAR_LABELS[k] || k, value: String(v) })
      for (const f of data.extraFields || []) if (f?.value) campos.push({ key: f.optKey || f.id, label: (f.optKey !== 'other' && CHAR_LABELS[f.optKey]) || f.label || '', value: String(f.value) })
      if (campos.length) report.caracterizacion.push({ donde, campos })
    } else if (DOC_TYPES.includes(t.tab_type)) {
      const txt = String(data.text || '').trim()
      if (!txt) continue
      const key = t.tab_type === 'procedure' ? 'procedimiento' : 'notas'
      report[key] = report[key] ? `${report[key]}\n\n${txt}` : txt
    } else {
      const campos = genericFields(data)
      if (campos.length || findAttachments(data).length) report.otras.push({ tipo, tab_type: t.tab_type, donde, campos })
    }
  }
  return report
}

/** Mejor rendimiento de un informe (o null) */
export const bestYield = (report) => report.ejecuciones.reduce((m, r) => (r.rendimiento !== null && (m === null || r.rendimiento > m) ? r.rendimiento : m), null)
