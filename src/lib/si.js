/**
 * Generador de la SI (Supporting Information).
 * Módulo PURO (sin React ni navegador): recibe los productos ya reunidos y devuelve el HTML.
 * Lo usa la vista previa (components/si/) y lo prueba scripts/test-si.mjs.
 *
 * Producto normalizado (ver normalizeProduct):
 *   { id, label, name, smiles, hasF, appearance, rf, mp,
 *     nmr: { '1H': { text, freq }, '13C': {…}, '19F': {…} },
 *     hrms: { technique, ionization, ion, formula, calc, found },
 *     ir: 'línea pegada de IR', hrmsText: 'línea pegada de EM/HRMS',
 *     amounts: { limName, limMg, limMmol, obtMg, yieldPct },
 *     spectra: ['1H.pdf', …] }
 */
import { normalizeNmrData } from './nmrData.js'

// ── Textos por idioma (estilo de las revistas) ──
export const SI_TEXT = {
  en: {
    title: 'Supporting Information',
    general: 'General Procedure A',
    following: 'Following General Procedure A',
    afforded: 'afforded',
    as: 'as',
    a: 'a',
    obtained: 'was obtained',
    missing: 'MISSING',
    mp: 'mp',
    calcd: 'calcd for',
    found: 'found',
    nmr: (nuc) => `${nuc} NMR`,
    spectra: 'Spectra',
    summary: (n) => `Missing data in ${n} product${n === 1 ? '' : 's'}`,
    fields: {
      name: 'name', structure: 'structure', amounts: 'amounts', yield: 'yield', appearance: 'appearance',
      rf: 'Rf', mp: 'mp', '1H': '¹H NMR', '13C': '¹³C NMR', '19F': '¹⁹F NMR', '31P': '³¹P NMR', '11B': '¹¹B NMR', hrms: 'HRMS', procedure: 'general procedure',
      frequency: 'frequency', solvent: 'solvent', eluent: 'eluent',
      ionization: 'HRMS ionization', adduct: 'HRMS adduct', formula: 'HRMS formula', calc: 'HRMS calcd', found: 'HRMS found',
    },
  },
  es: {
    title: 'Información suplementaria',
    general: 'Procedimiento general A',
    following: 'Siguiendo el procedimiento general A',
    afforded: 'dio',
    as: 'como',
    a: '',
    obtained: 'se obtuvo',
    missing: 'FALTA',
    mp: 'p.f.',
    calcd: 'calculado para',
    found: 'encontrado',
    nmr: (nuc) => `RMN de ${nuc}`,
    spectra: 'Espectros',
    summary: (n) => `Faltan datos en ${n} producto${n === 1 ? '' : 's'}`,
    fields: {
      name: 'nombre', structure: 'estructura', amounts: 'cantidades', yield: 'rendimiento', appearance: 'aspecto',
      rf: 'Rf', mp: 'p.f.', '1H': 'RMN de ¹H', '13C': 'RMN de ¹³C', '19F': 'RMN de ¹⁹F', '31P': 'RMN de ³¹P', '11B': 'RMN de ¹¹B', hrms: 'EMAR', procedure: 'procedimiento general',
      frequency: 'frecuencia', solvent: 'disolvente', eluent: 'eluyente',
      ionization: 'ionización EMAR', adduct: 'aducto EMAR', formula: 'fórmula EMAR', calc: 'EMAR calculado', found: 'EMAR encontrado',
    },
  },
}

const NUC_LABEL = { '1H': '¹H', '13C': '¹³C', '19F': '¹⁹F', '31P': '³¹P', '11B': '¹¹B' }

// Aspecto: traducciones habituales (en ↔ es)
const APPEARANCE = [
  ['white solid', 'sólido blanco'], ['off-white solid', 'sólido blanquecino'], ['yellow solid', 'sólido amarillo'],
  ['pale yellow solid', 'sólido amarillo pálido'], ['brown solid', 'sólido marrón'], ['orange solid', 'sólido naranja'],
  ['colorless oil', 'aceite incoloro'], ['colourless oil', 'aceite incoloro'], ['yellow oil', 'aceite amarillo'],
  ['pale yellow oil', 'aceite amarillo pálido'], ['brown oil', 'aceite marrón'], ['colorless liquid', 'líquido incoloro'],
  ['white powder', 'polvo blanco'], ['red solid', 'sólido rojo'], ['green solid', 'sólido verde'],
]
export function translateAppearance(text, lang) {
  const t = String(text || '').trim()
  if (!t) return ''
  const low = t.toLowerCase()
  for (const [en, es] of APPEARANCE) {
    if (lang === 'es' && low === en) return es
    if (lang === 'en' && low === es) return en
  }
  return t
}

export const escapeHtml = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

/** Número con 1–2 decimales; coma en castellano */
export function fmtNumber(n, dec, lang, fixed = false) {
  const x = Number(n)
  if (!Number.isFinite(x)) return ''
  const s = fixed ? x.toFixed(dec) : String(Math.round(x * 10 ** dec) / 10 ** dec)
  return lang === 'es' ? s.replace('.', ',') : s
}
/** En castellano, coma decimal también en los datos escritos a mano (δ 7.25 → 7,25) */
const decimals = (text, lang) => (lang === 'es' ? String(text).replace(/(\d)\.(\d)/g, '$1,$2') : String(text))

// ── Normalización: de lo que guarda SVNote a un producto de la SI ──
const pickExtra = (charData, key) => (charData?.extraFields || []).find(f => f.optKey === key && String(f.value || '').trim())?.value || ''
const firstFilled = (...vals) => vals.find(v => String(v ?? '').trim()) ?? ''

/**
 * Línea pegada desde el programa del equipo, lista para la SI:
 * «1H NMR» → «¹H NMR», «13C{1H}» → «¹³C{¹H}», fórmulas con subíndices (C11H16NO2 → C₁₁H₁₆NO₂,
 * CDCl3 → CDCl₃, OCH3 → OCH₃) y DMSO-d6 → DMSO-d₆. Lo demás, tal cual.
 */
export function prettyPasted(text) {
  const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹', SUB = '₀₁₂₃₄₅₆₇₈₉'
  const sup = (d) => [...d].map(c => SUP[+c]).join('')
  const sub = (d) => [...d].map(c => SUB[+c]).join('')
  return String(text || '')
    // isótopos delante de un elemento: «1H NMR», «13C{1H} NMR», «{1H}»
    .replace(/(^|[\s(;,{])(\d{1,3})([A-Z][a-z]?)(?=\s*(?:\{[^}]*\}\s*)?NMR\b|\s*\})/g, (m, a, d, el) => a + sup(d) + el)
    // fórmulas: letras de elemento con algún número (sin tocar «2H», «J = 8.4 Hz»…)
    .replace(/\b(?:[A-Z][a-z]?\d*){2,}\b|\b[A-Z][a-z]?\d+\b/g, (f) => (/\d/.test(f) && /^(?:[A-Z][a-z]?\d*)+$/.test(f) ? f.replace(/\d+/g, sub) : f))
    // disolventes deuterados: «-d6», «-d4»
    .replace(/-d(\d+)\b/g, (m, d) => `-d${sub(d)}`)
}

function nmrFrom(raw) {
  const out = {}
  if (!raw) return out
  const data = { ...raw, ...normalizeNmrData(raw) } // también las formas antiguas (nmrText: 'texto', files)
  const texts = data.nmrText || {}
  const freqs = data.frequencies || {}
  const solv = data.solvents || {}
  const map = { '¹H': '1H', '1H': '1H', '¹³C': '13C', '13C': '13C', '¹⁹F': '19F', '19F': '19F', '³¹P': '31P', '31P': '31P', '¹¹B': '11B', '11B': '11B' }
  for (const [k, v] of Object.entries(texts)) {
    const nuc = map[k]
    if (nuc && String(v || '').trim()) out[nuc] = { text: String(v).trim(), freq: String(freqs[k] || '').trim(), solvent: String(solv[k] || '').trim() }
  }
  if (!out['1H'] && typeof data.text === 'string' && data.text.trim()) out['1H'] = { text: data.text.trim(), freq: String(freqs['¹H'] || '').trim(), solvent: String(solv['¹H'] || '').trim() }
  return out
}

function spectraFrom(data) {
  const names = []
  const add = (f) => { if (f?.name && !names.includes(f.name)) names.push(f.name) }
  if (!data) return names
  Object.values(data.attachments || {}).forEach(list => (list || []).forEach(add))
  ;(data.files || []).forEach(add)
  return names
}

/**
 * HRMS: si el aducto o la fórmula se escribieron junto al valor
 * («194.1176 [M+H]⁺ (C₁₁H₁₆NO₂)»), se separan, para no marcarlos como que faltan.
 */
export function splitHrms(fields = {}) {
  const out = {
    technique: fields.hrms_technique || 'HRMS', ionization: fields.hrms_ionization || '', ion: fields.hrms_ion || '',
    formula: fields.hrms_formula || '', calc: fields.hrms_calc || '', found: fields.hrms_found || '',
  }
  for (const k of ['calc', 'found']) {
    const t = String(out[k] || '')
    const ion = /\[[^\]]+\][⁺⁻+-]?·?/.exec(t)
    const formula = /\(([A-Z][A-Za-z0-9₀-₉⁺⁻+-]*)\)/.exec(t)
    const tech = /\b(ESI|APCI|EI|MALDI|FAB|DART|CI)\b/.exec(t)
    if (ion && !out.ion) out.ion = ion[0]
    if (formula && !out.formula) out.formula = formula[1]
    if (tech && !out.ionization) out.ionization = tech[1]
    const num = /[\d]+(?:[.,]\d+)?/.exec(t)
    if ((ion || formula) && num) out[k] = num[0]
  }
  return out
}

/**
 * entry: entrada del Scope · compound: { char_data, nmr_data } del compuesto (por SMILES)
 * amounts: { limName, limMg, limMmol, obtMg, yieldPct } (de la tabla del producto o de la ejecución)
 */
export function normalizeProduct({ entry, compound = null, amounts = null, name = '' }) {
  const cEntry = entry.charData || {}
  const cComp = compound?.char_data || {}
  const fields = { ...(cComp.fields || {}), ...Object.fromEntries(Object.entries(cEntry.fields || {}).filter(([, v]) => String(v ?? '').trim())) }
  const nmr = { ...nmrFrom(compound?.nmr_data), ...nmrFrom(entry.nmrData) }
  const yieldPct = firstFilled(entry.yield, amounts?.yieldPct)
  return {
    id: entry.id,
    label: entry.label || '',
    name: firstFilled(entry.name, name),
    smiles: entry.smiles || '',
    // ¿Lleva F, P o B? → entonces hacen falta ¹⁹F, ³¹P o ¹¹B NMR
    // (F que no sea Fe/Fl/Fr/Fm; P que no sea Pb/Pd/Pm/Po/Pr/Pt/Pu; B que no sea Ba/Be/Bh/Bi/Bk/Br)
    hasF: /F(?![elrm])/.test(String(entry.smiles || '')),
    hasP: /P(?![bdmortu])/.test(String(entry.smiles || '')),
    hasB: /B(?![aehikr])/.test(String(entry.smiles || '')),
    appearance: firstFilled(pickExtra(cEntry, 'appearance'), pickExtra(cComp, 'appearance')),
    rf: firstFilled(fields.rf),
    mp: firstFilled(pickExtra(cEntry, 'mp'), pickExtra(cComp, 'mp')),
    nmr,
    hrms: splitHrms(fields),
    // Lo pegado en las pestañas IR y EM/HRMS (gana a los campos de Caracterización)
    ir: firstFilled(entry.irData?.irText, compound?.ir_data?.irText, pickExtra(cEntry, 'ir'), pickExtra(cComp, 'ir')),
    hrmsText: firstFilled(entry.msData?.msText, compound?.ms_data?.msText),
    amounts: { ...(amounts || {}), yieldPct: yieldPct === '' ? null : Number(String(yieldPct).replace(',', '.')) },
    spectra: [...new Set([...spectraFrom(compound?.nmr_data), ...spectraFrom(entry.nmrData)])],
  }
}

// ── HTML ──
function missingTag(item, T, missingList, label = null) {
  const text = label || T.fields[item] || item
  missingList.push(text)
  return `<span class="si-missing">[${T.missing}: ${escapeHtml(text)}]</span>`
}

/** Disolvente con subíndices: CDCl3 → CDCl₃, DMSO-d6 → DMSO-d₆ */
export function fmtSolvent(s) {
  const SUB = '₀₁₂₃₄₅₆₇₈₉'
  return String(s || '').trim().replace(/([A-Za-z])(\d+)/g, (m, a, d) => a + [...d].map(c => SUB[+c]).join(''))
}

// El texto ya trae su cabecera: «¹H NMR …», «1H NMR …», «13C NMR …», «RMN de …» o empieza por δ
const HAS_HEAD = /^\s*(?:[¹²³⁴⁵⁶⁷⁸⁹⁰]+|\d+)\s*[A-Z][a-z]?\s*(?:\{[^}]*\}\s*)?NMR\b|^\s*RMN\b|^\s*δ/i

const isSolid = (appearance) => /solid|sólido|powder|polvo|crystal|cristal/i.test(appearance || '')

function nmrLine(nuc, data, T, lang, M) {
  const text = String(data.text).trim().replace(/[.;]\s*$/, '')
  // Si el texto ya trae cabecera (o empieza por δ), se deja tal cual
  if (HAS_HEAD.test(text)) return escapeHtml(decimals(prettyPasted(text), lang))
  // Si no: «¹H NMR (400 MHz, CDCl₃) δ …» con la frecuencia y el disolvente del espectro
  const nucLabel = NUC_LABEL[nuc]
  const freq = data.freq ? `${escapeHtml(decimals(data.freq, lang))} MHz` : M('frequency', `${T.fields.frequency} ${nucLabel}`)
  const solvent = data.solvent ? escapeHtml(fmtSolvent(data.solvent)) : M('solvent', `${T.fields.solvent} ${nucLabel}`)
  return `${escapeHtml(T.nmr(nucLabel))} (${freq}, ${solvent}) δ ${escapeHtml(decimals(prettyPasted(text), lang))}`
}

/** IR pegado: tal cual, con «IR» delante si no lo lleva y «cm⁻¹» si falta */
function irLine(text, lang) {
  let t = prettyPasted(String(text).trim().replace(/[.;]\s*$/, ''))
  if (!/^\s*(?:FT-?)?IR\b|^\s*ATR\b/i.test(t)) t = `IR ${t}`
  if (!/cm\s*(?:-1|⁻¹|\^-1)/i.test(t)) t = `${t} cm⁻¹`
  return escapeHtml(decimals(t, lang).replace(/cm\s*(?:-1|\^-1)/g, 'cm⁻¹'))
}

/** EM/HRMS pegado: tal cual, con «HRMS» (o «EMAR») delante si no lleva cabecera */
function hrmsTextLine(text, lang) {
  let t = prettyPasted(String(text).trim().replace(/[.;]\s*$/, ''))
  if (!/^\s*(?:HR-?MS|EMAR|HRMS|MS|LRMS|EM)\b/i.test(t)) t = `${lang === 'es' ? 'EMAR' : 'HRMS'} ${t}`
  t = t.replace(/\[M([^\]]*)\]\s*([+-])(?![\d\w])/g, (m, inner, sign) => fmtAdduct(`[M${inner}]${sign}`))
  return escapeHtml(decimals(t, lang))
}

/** Aducto con formato de revista: [M+H]+ → [M + H]⁺, [M+Na]+ → [M + Na]⁺, M+· → M⁺· */
export function fmtAdduct(ion) {
  let t = String(ion || '').trim()
  if (!t) return ''
  t = t.replace(/\s+/g, '')
  t = t.replace(/([A-Za-z0-9\]])([+-])([A-Za-z0-9])/g, '$1 $2 $3')
  t = t.replace(/(\]|M)(\d*)([+-])(·?)$/, (m, a, n, sign, dot) => a + (n ? n.replace(/\d/g, d => '⁰¹²³⁴⁵⁶⁷⁸⁹'[+d]) : '') + (sign === '+' ? '⁺' : '⁻') + dot)
  return t
}

/** HRMS en formato ACS: «HRMS (ESI) m/z: [M + H]⁺ calcd for C11H16NO2 194.1176; found 194.1179» */
function hrmsLine(h, T, lang, M) {
  if (!h.calc && !h.found) return ''
  const tech = lang === 'es' ? (h.technique === 'HRMS' ? 'EMAR' : h.technique) : (h.technique || 'HRMS')
  const ion = h.ionization ? `(${escapeHtml(h.ionization)})` : `(${M('ionization')})`
  const adduct = h.ion ? escapeHtml(fmtAdduct(h.ion)) : M('adduct')
  const formula = h.formula ? escapeHtml(prettyPasted(h.formula)) : M('formula')
  const calc = h.calc ? escapeHtml(decimals(h.calc, lang)) : M('calc')
  const found = h.found ? escapeHtml(decimals(h.found, lang)) : M('found')
  return `${escapeHtml(tech)} ${ion} m/z: ${adduct} ${escapeHtml(T.calcd)} ${formula} ${calc}; ${escapeHtml(T.found)} ${found}`
}

/** Rf con el eluyente entre paréntesis: «0.35 (hexane/EtOAc 4:1)»; si no lo lleva, se marca */
function rfLine(rf, T, lang, M) {
  const t = String(rf || '').trim()
  const head = '<i>R</i><sub>f</sub> = '
  if (/\(.+\)/.test(t)) return head + escapeHtml(decimals(t, lang))
  return `${head}${escapeHtml(decimals(t, lang))} (${M('eluent')})`
}

/**
 * Devuelve { html, missing: [{ id, label, items: [...] }] }.
 * images: { [productId]: dataURL PNG } (opcional)
 */
export function buildSI({ reactionName = '', procedureText = '', products = [], lang = 'en', options = {}, images = {} }) {
  const T = SI_TEXT[lang] || SI_TEXT.en
  const opts = { structures: true, procedure: true, spectraList: true, ...options }
  const missing = []
  const parts = []

  parts.push(`<h1 class="si-title">${escapeHtml(T.title)}</h1>`)
  if (reactionName) parts.push(`<p class="si-subtitle">${escapeHtml(reactionName)}</p>`)

  if (opts.procedure) {
    const proc = String(procedureText || '').trim()
    parts.push(`<h2 class="si-h2">${escapeHtml(T.general)}</h2>`)
    if (proc) parts.push(proc.split(/\n{2,}/).map(p => `<p class="si-p">${escapeHtml(decimals(p, lang)).replace(/\n/g, '<br>')}</p>`).join(''))
    else {
      const list = []
      parts.push(`<p class="si-p">${missingTag('procedure', T, list)}</p>`)
      missing.push({ id: '__procedure__', label: T.general, items: list })
    }
  }

  products.forEach((p) => {
    const list = []
    const M = (item, label) => missingTag(item, T, list, label)
    const label = escapeHtml(p.label || '?')
    const html = []

    // Etiqueta y nombre
    html.push(`<h3 class="si-h3"><b>${label}</b>${p.name ? ` · ${escapeHtml(p.name)}` : ` · ${M('name')}`}</h3>`)

    // Estructura
    if (opts.structures) {
      if (images[p.id]) html.push(`<div class="si-structure"><img src="${images[p.id]}" alt="${label}" width="220"></div>`)
      else html.push(`<div class="si-structure">${M('structure')}</div>`)
    }

    // Frase de procedimiento
    const a = p.amounts || {}
    const appearance = translateAppearance(p.appearance, lang)
    const haveLim = a.limName && Number.isFinite(Number(a.limMg)) && Number.isFinite(Number(a.limMmol))
    const limTxt = haveLim
      ? `${escapeHtml(a.limName)} (${fmtNumber(a.limMg, 1, lang, true)} mg, ${fmtNumber(a.limMmol, 2, lang, true)} mmol)`
      : M('amounts')
    const obtTxt = Number.isFinite(Number(a.obtMg)) && a.obtMg !== null && a.obtMg !== '' ? `${fmtNumber(a.obtMg, 1, lang, true)} mg, ` : ''
    const yTxt = Number.isFinite(a.yieldPct) ? `${fmtNumber(a.yieldPct, 0, lang)}${lang === 'es' ? ' %' : '%'}` : M('yield')
    const appTxt = appearance ? `${T.a ? `${T.a} ` : ''}${escapeHtml(appearance)}` : M('appearance')
    html.push(`<p class="si-p">${escapeHtml(T.following)}, ${limTxt} ${T.afforded} <b>${label}</b> (${obtTxt}${yTxt}) ${T.as} ${appTxt}.</p>`)

    // Caracterización (formato ACS, en un párrafo)
    const items = []
    items.push(p.rf ? rfLine(p.rf, T, lang, M) : M('rf'))
    if (p.mp) items.push(`${T.mp} ${escapeHtml(decimals(p.mp, lang))}`)
    else if (isSolid(p.appearance)) items.push(M('mp'))
    ;['1H', '13C'].forEach(nuc => items.push(p.nmr?.[nuc] ? nmrLine(nuc, p.nmr[nuc], T, lang, M) : M(nuc)))
    // Heteronúcleos: si hay datos se ponen; si la molécula lleva ese átomo y no hay, se piden
    ;[['19F', p.hasF], ['31P', p.hasP], ['11B', p.hasB]].forEach(([nuc, needed]) => {
      if (p.nmr?.[nuc]) items.push(nmrLine(nuc, p.nmr[nuc], T, lang, M))
      else if (needed) items.push(M(nuc))
    })
    if (p.ir) items.push(irLine(p.ir, lang))
    const hr = p.hrmsText ? hrmsTextLine(p.hrmsText, lang) : hrmsLine(p.hrms || {}, T, lang, M)
    items.push(hr || M('hrms'))
    html.push(`<p class="si-p si-char">${items.join('; ')}.</p>`)

    // Espectros adjuntos
    if (opts.spectraList && p.spectra?.length) {
      html.push(`<p class="si-p si-spectra"><i>${escapeHtml(T.spectra)}:</i> ${p.spectra.map(escapeHtml).join(', ')}</p>`)
    }

    parts.push(`<section class="si-product" id="si-${escapeHtml(p.id)}">${html.join('\n')}</section>`)
    if (list.length) missing.push({ id: p.id, label: p.label, items: list })
  })

  return { html: parts.join('\n'), missing, summary: missing.filter(m => m.id !== '__procedure__').length ? T.summary(missing.filter(m => m.id !== '__procedure__').length) : '' }
}

/** Documento completo. mode: 'preview' (marcas en rojo) | 'print' (A4) | 'word' (.doc de Word) */
export function wrapSI(bodyHtml, { mode = 'preview', title = 'SI' } = {}) {
  const css = `
    @page { size: A4; margin: 2cm; }
    body { font-family: 'Times New Roman', Times, serif; font-size: 11pt; line-height: 1.45; color: #111; margin: 0; }
    .si-title { font-size: 18pt; text-align: center; margin: 0 0 4pt; }
    .si-subtitle { text-align: center; color: #444; margin: 0 0 16pt; }
    .si-h2 { font-size: 13pt; margin: 16pt 0 6pt; }
    .si-h3 { font-size: 11.5pt; margin: 14pt 0 4pt; font-weight: normal; }
    .si-p { margin: 0 0 6pt; text-align: justify; }
    .si-structure { margin: 4pt 0 6pt; }
    .si-structure img { width: 220px; height: auto; }
    .si-product { page-break-inside: avoid; break-inside: avoid; padding-bottom: 6pt; border-bottom: 0.5pt solid #ddd; }
    .si-missing { color: ${mode === 'preview' ? '#B42318' : '#B42318'}; font-weight: bold; font-family: Arial, sans-serif; font-size: 9.5pt; }
    ${mode === 'preview' ? 'body { padding: 2cm; max-width: 17cm; margin: 0 auto; background: #fff; }' : ''}`
  const wordHead = mode === 'word'
    ? `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">`
    : '<!doctype html><html>'
  return `${wordHead}<head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
${mode === 'word' ? '<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom></w:WordDocument></xml><![endif]-->' : ''}
<style>${css}</style></head><body>${bodyHtml}</body></html>`
}
