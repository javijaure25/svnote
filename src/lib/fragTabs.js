/**
 * Datos de cada molécula del esquema.
 *
 * Las pestañas de una molécula (caracterización, RMN, HPLC…) se guardan con su
 * posición en el dibujo (frag_idx) y, además, con el SMILES canónico de la
 * molécula (frag_smiles). Si el dibujo cambia de orden (se mueve, se añade o se
 * quita una molécula), los datos siguen a SU molécula, no a la posición.
 *
 * Se usa en la app (estado en memoria) y en el servidor (lo que se guarda).
 */
import OCL from 'openchemlib'
import { parseCanvas } from './chemistry.js'

/** SMILES canónico (OpenChemLib); '' si no se puede leer */
export function canonicalKey(smiles) {
  if (!smiles) return ''
  try { return OCL.Molecule.fromSmiles(smiles).toSmiles() } catch { return '' }
}

/** SMILES canónico de cada molécula del dibujo, en su orden */
export function fragmentKeys(molfile) {
  try { return parseCanvas(molfile).fragments.map(f => canonicalKey(f.smiles)) } catch { return [] }
}

/**
 * Posición nueva de cada molécula al pasar del dibujo `oldKeys` al `newKeys`.
 * Devuelve { [posAntigua]: posNueva } solo con las que cambian. Si una molécula
 * sale dos veces, se emparejan en orden (la 1.ª con la 1.ª…). Las que ya no
 * están en el dibujo nuevo no se mueven (no se pierde nada).
 */
export function remapFragIndexes(oldKeys, newKeys) {
  const free = new Map() // clave → posiciones nuevas aún sin pareja
  newKeys.forEach((k, j) => { if (k) (free.get(k) || free.set(k, []).get(k)).push(j) })
  const moves = {}
  oldKeys.forEach((k, i) => {
    const list = k && free.get(k)
    if (!list?.length) return
    const j = list.shift()
    if (j !== i) moves[i] = j
  })
  return moves
}

export const hasMoves = (moves) => Object.keys(moves).length > 0

/**
 * Aplica el cambio a una lista de pestañas guardadas ({ frag_idx, frag_smiles… }).
 * Devuelve las pestañas que cambian (el mismo objeto, ya modificado).
 * También rellena frag_smiles en las que no lo tenían.
 */
export function realignStoredTabs(tabs, oldMolfile, newMolfile) {
  const oldKeys = fragmentKeys(oldMolfile)
  const newKeys = fragmentKeys(newMolfile)
  const moves = remapFragIndexes(oldKeys, newKeys)
  const changed = []
  for (const t of tabs || []) {
    if (!(t.frag_idx >= 0)) continue
    let to = moves[t.frag_idx]
    // Dibujo anterior vacío (se borró y se vuelve a dibujar): vale el SMILES guardado
    if (!oldKeys.length && t.frag_smiles) {
      const j = newKeys.indexOf(t.frag_smiles)
      if (j >= 0 && j !== t.frag_idx) to = j
    }
    const idx = to === undefined ? t.frag_idx : to
    const key = newKeys[idx] || t.frag_smiles || oldKeys[t.frag_idx] || ''
    if (to === undefined && t.frag_smiles === key) continue
    if (to !== undefined) t.frag_idx = to
    if (key) t.frag_smiles = key
    changed.push(t)
  }
  return changed
}

/**
 * Lo mismo para el estado de la app, que guarda las pestañas por «página::posición».
 * `byFrag` = { 'pageId::0': [...], … }. Devuelve un objeto nuevo (o el mismo si no cambia).
 */
export function remapFragKeyed(byFrag, pageId, moves) {
  if (!hasMoves(moves)) return byFrag
  const pre = `${pageId}::`
  const out = {}
  const groups = {} // posición nueva → [{ moved, val }]
  for (const [key, val] of Object.entries(byFrag)) {
    if (!key.startsWith(pre)) { out[key] = val; continue }
    const i = Number(key.slice(pre.length))
    const moved = moves[i] !== undefined
    ;(groups[moved ? moves[i] : i] ||= []).push({ moved, val })
  }
  for (const [j, list] of Object.entries(groups)) {
    // Si dos acaban en el mismo sitio (una molécula que ya no está y otra que llega),
    // las listas de pestañas se juntan: no se pierde ninguna
    out[pre + j] = list.length === 1 ? list[0].val
      : list.every(x => Array.isArray(x.val)) ? list.flatMap(x => x.val)
        : list.find(x => x.moved).val
  }
  return out
}
