/**
 * Revisión de idioma de lo que se VE en el navegador. Lo usan las pruebas
 * test-app-idioma.mjs y test-admin-idioma.mjs.
 *
 * Se recorre la app dos veces con los mismos datos, una en castellano y otra en inglés, y se
 * comparan los textos de cada pantalla (texto, title, placeholder, aria-label, opciones):
 *   en castellano  → falla si es una frase del diccionario en inglés, si lleva palabras que solo
 *                    existen en inglés, o si sale IGUAL en inglés (no se ha traducido);
 *   en inglés      → falla si lleva tildes/ñ/¿¡, palabras que solo existen en castellano, o es
 *                    una traducción al castellano del diccionario.
 * Antes se quitan los DATOS (títulos, notas, nombres… leídos de la carpeta de datos de la
 * prueba) y lo que se escribe igual en los dos idiomas (unidades, fórmulas, CAS, SMILES…).
 */
import fs from 'node:fs'
import path from 'node:path'

export function cargarDiccionario(ROOT) {
  const src = fs.readFileSync(path.join(ROOT, 'src/i18n.js'), 'utf8').replace(/\r\n/g, '\n')
  const i = src.indexOf('const es = {')
  const es = new Function(`return (${src.slice(i + 11, src.indexOf('\n}\n', i) + 2)})`)()
  // Los estados tienen su propio diccionario (STATUS_TEXT)
  const j = src.indexOf('export const STATUS_TEXT = {')
  const st = new Function(`return (${src.slice(j + 26, src.indexOf('\n}\n', j) + 2)})`)()
  for (const k of Object.keys(st.en)) if (!(st.en[k] in es)) es[st.en[k]] = st.es[k]
  return es
}

const palabras = (s) => (String(s).toLowerCase().match(/[a-záéíóúñü]{4,}/g) || [])

export function crearRevisor(es, { iguales = [], ignorar = [] } = {}) {
  const enW = new Set(Object.keys(es).flatMap(palabras))
  const esW = new Set(Object.values(es).flatMap(palabras))
  const soloEs = new Set([...esW].filter(w => !enW.has(w)))
  const soloEn = new Set([...enW].filter(w => !esW.has(w)))
  // Palabras «solo inglés» que también son castellano o neutras (para no dar falsos avisos)
  for (const w of ['total', 'scope', 'batch', 'host', 'json', 'smiles', 'inchi', 'jcamp', 'chiralpak', 'pubchem', 'ketcher', 'svnote', 'supabase', 'excel', 'word']) { soloEn.delete(w); soloEs.delete(w) }
  const valoresEs = new Map(Object.entries(es).filter(([k, v]) => k !== v).map(([k, v]) => [v, k]))

  // Lo que se escribe igual en los dos idiomas: unidades, siglas, fórmulas, CAS, SMILES, números…
  const NEUTRO_PALABRA = /^(?:MW|PM|mmol|mol|µmol|mg|µg|g|kg|mL|µL|L|M|mM|eq|equiv|Rf|CAS|SMILES|InChI|InChIKey|HRMS|ESI|APCI|MALDI|EI|NMR|RMN|IR|UV|Vis|UV-Vis|HPLC|GC|GC-MS|GPC|SEC|TLC|DSC|TGA|CV|MS|XRD|DRX|ee|er|dr|rr|pH|ppm|Hz|MHz|nm|cm|mm|min|h|s|K|°C|ºC|SV|ID|URL|SVNote|SHA-256|SHA|GHS|PDF|Word|Excel|ZIP|CSV|JSON|SVG|PNG|JPG|Ketcher|PubChem|SI|OK|Ctrl|Enter|Esc|Shift|Alt|Tab|Mol|MOL|SDF|RXN|DOI|ORCID|Rt|tR|Mn|Mw|Đ|PDI|Tg|Tm|Td|λ|λmax|ε|Φ|Ag\/AgCl|vs|Fc\/Fc\+|δ|J|m\/z|calc|found|CDCl3|CDCl₃|DMSO-d6|D2O|THF|DMF|DMSO|DCM|MeOH|EtOH|MeCN|Et2O|EtOAc|AcOEt|N₂|Ar|PMI|E-factor|STY|TON|TOF|LED|PTFE|SS|JCAMP-DX|JCAMP|jdx|dx|cif|CIF|xlsx|docx|svn|mp|bp|Pd|Ni|Cu|Rh|Ir|Ru|Fe|Co|Pt|Au|Zn|Mg|Li|Na|Cs|Br|Cl|I|F|B|P|S|N|O|C|H|Si|Sn|Ph|Me|Et|Bu|iPr|tBu|Bn|Ac|Ts|Boc|Cbz|Ox|Red|Epa|Epc|ipa|ipc|E½|Mp|Admin|Castellano|English|Español|★|·|×|✓|↗|↺|⋯|—|–|-|\+|%|±|°|→|←|↑|↓|•)$/
  const neutro = (t) => {
    const resto = t.split(/[\s,;:()[\]{}/|"'«»<>=+]+/).filter(Boolean).filter(w => !NEUTRO_PALABRA.test(w) && !/^[-+−]?[\d.,]+(?:[eE][-+]?\d+)?%?$/.test(w) && !/^\d/.test(w))
    return !resto.some(w => /[A-Za-zÀ-ÿ]{3,}/.test(w))
  }
  const quitar = (t, datos) => {
    let s = t
    for (const d of datos) if (d.length >= 3 && s.includes(d)) s = s.split(d).join(' ')
    // también en minúsculas (etiquetas automáticas: «tolueno» sale de «Tolueno»)
    const low = s.toLowerCase()
    for (const d of datos) if (d.length >= 4 && low.includes(d.toLowerCase()) && !s.includes(d)) s = s.replace(new RegExp(d.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), ' ')
    // Fórmulas, CAS, SMILES, correos, batch, rutas y fechas
    s = s.replace(/\b\d{2,7}-\d{2}-\d\b/g, ' ')                       // CAS
      .replace(/\S+@\S+/g, ' ')                                        // correo
      .replace(/https?:\/\/\S+/g, ' ')
      .replace(/\b[A-Z]{1,4}-\d{3,}[a-z]?\b/g, ' ')                     // batch
      .replace(/\b(?:[A-Z][a-z]?[\d₀-₉]*){2,}\b/g, m => (/[a-z]{3}/.test(m) ? m : ' '))  // fórmulas (C11H15NO2)
      .replace(/[A-Za-z0-9@+\-[\]()=#\\/%.]*[=#()[\]@][A-Za-z0-9@+\-[\]()=#\\/%.]*/g, m => (m.length > 4 && !/\s/.test(m) ? ' ' : m)) // SMILES
    return s.replace(/\s+/g, ' ').replace(/^[\s·,;:–—-]+|[\s·,;:–—-]+$/g, '').trim()
  }
  const esIgual = (t) => iguales.some(([re]) => re.test(t))

  /** Revisa una pantalla. textos = { es: [...], en: [...] }. Devuelve la lista de fallos. */
  function revisar(pantalla, textos, datos) {
    const fallos = []
    const limpio = (lang) => (textos[lang] || []).filter(t => !ignorar.some(([re]) => re.test(t)) && !esIgual(t)).map(t => [t, quitar(t, datos)]).filter(([, q]) => q && !neutro(q) && !esIgual(q))
    const enLimpios = new Set(limpio('en').map(([, q]) => q))
    for (const [t, q] of limpio('es')) {
      const en1 = palabras(q).filter(w => soloEn.has(w))
      if (es[q] !== undefined && es[q] !== q) fallos.push(`[${pantalla}] en castellano sale en inglés: «${t}» (→ «${es[q]}»)`)
      else if (en1.length) fallos.push(`[${pantalla}] en castellano lleva inglés (${en1.join(', ')}): «${t}»`)
      else if (enLimpios.has(q)) fallos.push(`[${pantalla}] sale igual en los dos idiomas: «${t}»`)
    }
    for (const [t, q] of limpio('en')) {
      const es1 = palabras(q).filter(w => soloEs.has(w))
      if (/[áéíóúñÁÉÍÓÚÑ¿¡]/.test(q)) fallos.push(`[${pantalla}] en inglés lleva castellano: «${t}»`)
      else if (es1.length) fallos.push(`[${pantalla}] en inglés lleva castellano (${es1.join(', ')}): «${t}»`)
      else if (valoresEs.has(q) && es[q] === undefined) fallos.push(`[${pantalla}] en inglés sale la traducción: «${t}»`)
    }
    return fallos
  }

  /** Números con decimales en el idioma equivocado (91.1 en castellano / 91,1 en inglés) */
  function revisarNumeros(pantalla, lang, textos, datos) {
    const fallos = []
    for (const t of textos) {
      if (ignorar.some(([re]) => re.test(t))) continue
      const q = quitar(t, datos).replace(/\b\d{1,2}[/.]\d{1,2}[/.]\d{2,4}\b/g, ' ').replace(/\bv?\d+\.\d+\.\d+\b/g, ' ').replace(/\b\d+\.\d+\.\d+\.\d+\b/g, ' ').replace(/SHA-256 \S+/g, ' ')
      if (lang === 'es' && /(^|[^\w.])\d+\.\d+(?![\w.])/.test(q)) fallos.push(`[${pantalla}] número con punto en castellano: «${t}»`)
      if (lang === 'en' && /(^|[^\w,])\d+,\d+(?![\w,])/.test(q)) fallos.push(`[${pantalla}] número con coma en inglés: «${t}»`)
    }
    return fallos
  }

  return { revisar, revisarNumeros, soloEs, soloEn }
}

/** Todos los textos de los datos de la prueba (títulos, notas, nombres…), para no confundirlos con la app */
export function leerDatos(carpetaDatos) {
  const out = new Set()
  const walk = (v, k) => {
    if (typeof v === 'string') {
      if (k === 'dataUrl' || k === 'molfile' || k === 'ketcher_svg' || k === 'esquemaSvg' || v.length > 20000) return
      const s = v.trim()
      // identificadores internos en minúsculas (roles, códigos) no son datos visibles
      if (s.length >= 3 && (!/^[a-z0-9_-]+$/.test(s) || k === 'tags')) out.add(s)   // las etiquetas son datos aunque vayan en minúsculas
      return
    }
    if (Array.isArray(v)) return v.forEach(x => walk(x, k))
    // los nombres que pone el usuario a sus columnas también son datos («Asignación»)
    if (v && typeof v === 'object') for (const [kk, x] of Object.entries(v)) { if (/[A-ZÁÉÍÓÚ]/.test(kk[0] || '') && kk.length >= 3) out.add(kk); walk(x, kk) }
  }
  const leer = (d) => {
    for (const f of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, f.name)
      if (f.isDirectory()) { if (!/adjuntos|historial|copias/.test(f.name)) leer(p) } else if (/\.json$/.test(f.name)) {
        try { walk(JSON.parse(fs.readFileSync(p, 'utf8'))) } catch { /* no es JSON */ }
      }
    }
  }
  leer(carpetaDatos)
  return [...out].sort((a, b) => b.length - a.length)
}
