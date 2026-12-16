/**
 * Datos de RMN de una molécula.
 *
 * La forma actual es { manualNuclei, attachments: { '¹H': [archivos] }, nmrText: { '¹H': texto },
 * frequencies, solvents }. Hay datos con formas anteriores que la pestaña RMN no veía,
 * aunque la lista de Espectros sí los encontraba:
 *   - files: [archivos]      (un solo montón de archivos, sin núcleo)
 *   - nmrText: 'texto'       (un texto, sin núcleo)
 *   - text: 'texto'          (Scope antiguo)
 * Aquí se convierten a la forma actual sin perder nada. Los archivos sueltos van al núcleo
 * que dice su nombre (13C, 19F, 31P, 11B…); si no dice ninguno, a ¹H.
 */
export const FIXED_NUCLEI = ['¹H', '¹³C']


/** Núcleo que indica el nombre del archivo («13C_...jdx» → ¹³C); por defecto ¹H */
export function nucleusFromName(name) {
  const n = String(name || '')
  if (/(^|[^0-9])13\s*C|C\s*13|carbon/i.test(n)) return '¹³C'
  if (/(^|[^0-9])19\s*F|F\s*19|fluor/i.test(n)) return '¹⁹F'
  if (/(^|[^0-9])31\s*P|P\s*31|phosph/i.test(n)) return '³¹P'
  if (/(^|[^0-9])11\s*B|B\s*11/i.test(n)) return '¹¹B'
  return '¹H'
}

export function normalizeNmrData(raw) {
  const d = raw || {}
  const attachments = {}
  for (const [k, list] of Object.entries(d.attachments || {})) attachments[k] = [...(list || [])]
  const seen = new Set(Object.values(attachments).flat().map(f => f?.id || f?.name))
  for (const f of Array.isArray(d.files) ? d.files : []) {
    if (!f || seen.has(f.id || f.name)) continue
    const nuc = nucleusFromName(f.name)
    ;(attachments[nuc] ||= []).push(f)
  }
  let nmrText = {}
  if (d.nmrText && typeof d.nmrText === 'object') nmrText = { ...d.nmrText }
  else if (typeof d.nmrText === 'string' && d.nmrText.trim()) nmrText = { '¹H': d.nmrText }
  if (!nmrText['¹H'] && typeof d.text === 'string' && d.text.trim()) nmrText['¹H'] = d.text
  const manual = d.manualNuclei?.length ? [...d.manualNuclei] : [...FIXED_NUCLEI]
  // Que se vean los núcleos que tienen archivos o texto
  for (const nuc of [...Object.keys(attachments).filter(k => attachments[k].length), ...Object.keys(nmrText).filter(k => String(nmrText[k] || '').trim())]) {
    if (!manual.includes(nuc)) manual.push(nuc)
  }
  return {
    manualNuclei: manual,
    attachments,
    nmrText,
    frequencies: d.frequencies || {},
    solvents: d.solvents || {},
  }
}

export function nmrHasData(raw) {
  if (!raw) return false
  const n = normalizeNmrData(raw)
  return Object.values(n.attachments).some(l => l.length > 0) ||
    Object.values(n.nmrText).some(t => String(t || '').trim()) ||
    (raw.spectra && typeof raw.spectra === 'object' && Object.keys(raw.spectra).length > 0)
}

/** Núcleo en el que está un archivo (por id o nombre), o null */
export function nucleusOfFile(raw, fileKey) {
  if (!fileKey) return null
  const n = normalizeNmrData(raw)
  for (const [nuc, list] of Object.entries(n.attachments)) {
    if (list.some(f => f?.id === fileKey || f?.name === fileKey)) return nuc
  }
  return null
}

// La lista pide el archivo; la pestaña que lo tiene lo enseña (núcleo y archivo resaltado).
// Es un pequeño almacén con suscriptores (para useSyncExternalStore): funciona también
// si la pestaña ya estaba abierta.
let pending = null
const listeners = new Set()
const emit = () => listeners.forEach(l => l())
export function requestSpectrumFocus(tabId, fileKey) { pending = { tabId, fileKey }; emit() }
export function clearSpectrumFocus(tabId) {
  if (!pending || (tabId && pending.tabId !== tabId)) return
  pending = null
  emit()
}
export function subscribeSpectrumFocus(l) { listeners.add(l); return () => listeners.delete(l) }
/** Archivo pedido para la pestaña `tabId` (id o nombre), o null */
export const spectrumFocusFor = (tabId) => (pending && pending.tabId === tabId ? pending.fileKey : null)
