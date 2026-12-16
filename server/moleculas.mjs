/**
 * Datos de cada molécula.
 *
 * migrarDatosMoleculas(): al arrancar,
 *   1. Apunta en cada pestaña de molécula el SMILES canónico de SU molécula
 *      (frag_smiles). Así, si el dibujo cambia de orden, los datos la siguen.
 *   2. Busca datos mal colocados: una caracterización cuya masa de HRMS no es la
 *      de su molécula, pero sí la de OTRA del mismo dibujo (p. ej. el HRMS del
 *      producto 3a guardado en el reactivo 1a). Entonces mueve las pestañas de esa
 *      molécula (caracterización, RMN, HPLC…) a la buena, si allí no hay ya
 *      pestañas del mismo tipo.
 * Antes de mover nada copia la página tal como estaba en
 * <copias>/antes-de-migrar-moleculas-<fecha>/<id>.json, y cada pestaña movida
 * guarda su posición anterior en `frag_idx_antes`. Todo queda apuntado en
 * laboratorio.json → migraciones_moleculas. Si no hay nada que hacer, no hace nada.
 */
import fs from 'node:fs'
import path from 'node:path'
import OCL from 'openchemlib'
import { parseCanvas } from '../src/lib/chemistry.js'
import { canonicalKey } from '../src/lib/fragTabs.js'

const ADUCTOS = [0, 1.007276, 22.989218, 38.963158, -1.007276] // M, [M+H]+, [M+Na]+, [M+K]+, [M−H]−
const TOLERANCIA = 0.01

/** Primera masa con decimales de un texto como «194.1176 [M+H]⁺ (C₁₁H₁₆NO₂)» */
export function masaDe(texto) {
  const m = String(texto || '').replace(',', '.').match(/\d{2,4}\.\d{2,}/)
  return m ? parseFloat(m[0]) : null
}

function masaExacta(smiles) {
  try { return OCL.Molecule.fromSmiles(smiles).getMolecularFormula().absoluteWeight } catch { return null }
}

/** Posiciones del dibujo cuya masa encaja con la del HRMS */
export function moleculasConMasa(masa, masas) {
  const out = []
  masas.forEach((M, i) => {
    if (M && ADUCTOS.some(a => Math.abs(M + a - masa) < TOLERANCIA)) out.push(i)
  })
  return out
}

function masaHRMS(tabs) {
  for (const t of tabs) {
    if (t.tab_type !== 'characterization') continue
    const f = t.data?.fields || {}
    const m = masaDe(f.hrms_calc) ?? masaDe(f.hrms_found)
    if (m) return m
  }
  return null
}

export async function migrarDatosMoleculas(almacen, { copiasDir } = {}) {
  const { state, save } = almacen
  const movidas = []
  const dudosas = []
  let anotadas = 0
  let carpetaCopia = null
  // Las dudosas se apuntan una sola vez (no en cada arranque)
  const yaApuntadas = new Set((state.laboratorio?.migraciones_moleculas || []).flatMap(n => (n.dudosas || []).map(d => `${d.pagina}|${d.de}|${d.a}`)))
  const copiar = (p) => {
    if (!copiasDir) return
    if (!carpetaCopia) {
      const stamp = new Date().toISOString().replace(/:/g, '-').replace(/\..+$/, '')
      carpetaCopia = path.join(copiasDir, `antes-de-migrar-moleculas-${stamp}`)
      fs.mkdirSync(carpetaCopia, { recursive: true })
      fs.writeFileSync(path.join(carpetaCopia, '_copia.json'), JSON.stringify({ fecha: new Date().toISOString(), motivo: 'Ronda 13: datos de molécula movidos a su molécula' }, null, 2))
    }
    fs.writeFileSync(path.join(carpetaCopia, `${p.id}.json`), JSON.stringify(p, null, 2))
  }

  for (const p of state.pages.values()) {
    const molfile = p.canvas?.molfile
    const tabs = (p.tabs || []).filter(t => t.frag_idx >= 0)
    if (!molfile || !tabs.length) continue
    let frags
    try { frags = parseCanvas(molfile).fragments } catch { continue }
    if (!frags.length) continue
    const keys = frags.map(f => canonicalKey(f.smiles))
    let cambia = false

    const masas = frags.map(f => masaExacta(f.smiles))
    const porFrag = new Map()
    for (const t of tabs) (porFrag.get(t.frag_idx) || porFrag.set(t.frag_idx, []).get(t.frag_idx)).push(t)
    const plan = []
    for (const [i, lista] of porFrag) {
      const masa = masaHRMS(lista.filter(t => !t.deleted_at))
      if (!masa) continue
      const encajan = moleculasConMasa(masa, masas)
      if (encajan.includes(i) || encajan.length !== 1) continue
      const j = encajan[0]
      const tiposAlli = new Set((porFrag.get(j) || []).filter(t => !t.deleted_at).map(t => t.tab_type))
      const choca = lista.some(t => !t.deleted_at && tiposAlli.has(t.tab_type))
      if (choca) {
        if (yaApuntadas.has(`${p.id}|${i}|${j}`)) continue
        dudosas.push({ pagina: p.id, titulo: p.title || '', de: i, a: j, motivo: 'la molécula buena ya tiene pestañas del mismo tipo' })
        continue
      }
      plan.push({ i, j, lista })
    }
    if (plan.length) {
      copiar(p)
      for (const { i, j, lista } of plan) {
        for (const t of lista) { t.frag_idx_antes = i; t.frag_idx = j }
        movidas.push({ pagina: p.id, titulo: p.title || '', de: i, a: j, pestanas: lista.map(t => t.tab_type) })
      }
      cambia = true
    }

    for (const t of tabs) {
      const key = keys[t.frag_idx]
      if (key && t.frag_smiles !== key) { t.frag_smiles = key; anotadas++; cambia = true }
    }
    if (cambia) save.page(p, { keepDate: true })
  }

  if (!movidas.length && !dudosas.length) return anotadas ? { anotadas, movidas, dudosas } : null
  const nota = { fecha: new Date().toISOString(), copia: carpetaCopia, movidas, dudosas }
  const lab = state.laboratorio
  lab.migraciones_moleculas = [...(lab.migraciones_moleculas || []), nota]
  await save.laboratorio()
  return { anotadas, ...nota }
}
