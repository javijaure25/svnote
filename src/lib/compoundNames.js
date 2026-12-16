/**
 * Nombres de los compuestos. Módulo PURO: lo usan los chips, el esquema,
 * el Buscador y las pruebas, para que el nombre sea el MISMO en todas partes:
 *   el de la tabla de reactivos si existe; si no, el de PubChem; si no, la fórmula.
 */
import { canonicalKey } from './fragTabs.js'

// «Reactivo 1», «Producto 1»… son etiquetas automáticas, no nombres
export const AUTO_NAME = /^(Reactivo|Producto|Molécula|Reactant|Product|Molecule)\s*\d+$/i

/** Para comparar nombres: sin mayúsculas, sin tildes y sin espacios de más («Morfolina» = «morfolína ») */
export function normalizeName(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
}

const isReactantRow = (r) => r.role === 'reactivo' || r.role === 'reactant'
const isProductRow = (r) => r.role === 'producto' || r.role === 'product'
const num = (v) => { const n = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : null }

/**
 * Empareja cada molécula del dibujo con su fila de la tabla y devuelve su nombre ('' si no hay).
 *   fragments: [{ smiles, weight, kind }] en el orden del dibujo (kind: 'Reactivo', 'Producto' u otro)
 *   rowsList: filas de cada ejecución, la activa primero (la primera que dé nombre gana)
 * Por orden de preferencia: mismo SMILES; mismo peso molecular (±0,1) y mismo papel; misma
 * posición entre los reactivos o entre los productos; misma posición si hay tantas filas como moléculas.
 */
export function matchTableNames({ fragments = [], rowsList = [] }) {
  const out = fragments.map(() => '')
  // Papel y posición de cada molécula entre las de su papel
  const cuenta = {}
  const rol = fragments.map(f => {
    const k = f.kind === 'Reactivo' ? 'r' : f.kind === 'Producto' ? 'p' : null
    const pos = k ? (cuenta[k] = (cuenta[k] ?? -1) + 1) : -1
    return { k, pos }
  })
  for (const rows0 of rowsList) {
    const rows = (rows0 || []).map(r => {
      const raw = String(r?.name || '').trim()
      return { ...r, name: AUTO_NAME.test(raw) ? '' : raw, cs: canonicalKey(r?.smiles), mwN: num(r?.mw) }
    })
    const reactants = rows.filter(isReactantRow), products = rows.filter(isProductRow)
    const used = new Set()
    fragments.forEach((f, i) => {
      if (out[i]) return
      const { k, pos } = rol[i]
      const sameRole = (r) => !k || (k === 'r' ? isReactantRow(r) : isProductRow(r))
      const cs = canonicalKey(f.smiles)
      let row = cs && rows.find(r => r.name && r.cs && r.cs === cs)
      if (!row && f.weight) row = rows.find(r => r.name && !r.cs && r.mwN != null && Math.abs(r.mwN - f.weight) <= 0.1 && sameRole(r) && !used.has(r))
      if (!row && k) {
        const cand = (k === 'r' ? reactants : products)[pos]
        if (cand?.name && !cand.cs && (cand.mwN == null || !f.weight || Math.abs(cand.mwN - f.weight) <= 1)) row = cand
      }
      if (!row && rows.length === fragments.length && rows[i]?.name && !rows[i].cs) row = rows[i]
      if (row) { out[i] = row.name; used.add(row) }
    })
  }
  return out
}

/** Nombre que se enseña: el de la tabla; si no, el de PubChem; si no, '' */
export function displayName({ table, pubchem }) {
  return table || pubchem || ''
}
