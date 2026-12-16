import { useEffect, useRef, useState } from 'react'
import { useApp } from '../store/AppContext.jsx'
import { getCommonName, getIUPACName } from '../lib/pubchem'
import { getActiveRun, getRuns } from '../lib/runs'
import { matchTableNames, displayName } from '../lib/compoundNames'

const SUB = { 0: '₀', 1: '₁', 2: '₂', 3: '₃', 4: '₄', 5: '₅', 6: '₆', 7: '₇', 8: '₈', 9: '₉' }
/** C11H15NO2 → C₁₁H₁₅NO₂ */
export const subscriptFormula = (f) => String(f || '').replace(/\d/g, d => SUB[d])

/** Etiqueta de artículo: 1a, 2a, 3a… (reactivos primero, luego productos) */
export const articleLabel = (i) => `${i + 1}a`

const MAX_CHARS = 22
const shorten = (s) => (s.length > MAX_CHARS ? `${s.slice(0, MAX_CHARS - 1).trimEnd()}…` : s)

/**
 * Nombres de las moléculas para los chips «Datos de:» y para el esquema (el MISMO en los dos).
 * Devuelve [{ label: '1a', name, short, full }]:
 *   name  = el que puso el usuario en la tabla «Datos de reacción» (emparejado por SMILES, por
 *           peso molecular o por posición entre los reactivos o los productos); si no, el nombre
 *           común de PubChem; si no, la fórmula.
 *   short = «1a · nombre» recortado a ~22 caracteres; full = para el tooltip.
 * Los nombres de PubChem (común e IUPAC) se guardan en los datos del compuesto (`names`), para
 * no volver a pedirlos y para que el Buscador los encuentre sin conexión.
 */
export function useFragmentNames(pageId, fragments) {
  const { getTabsForFrag, getCompoundData, setCompoundData } = useApp()
  const [pubchemNames, setPubchemNames] = useState({}) // smiles → nombre | null
  const fnRef = useRef({ getCompoundData, setCompoundData })
  useEffect(() => { fnRef.current = { getCompoundData, setCompoundData } })

  // Nombres escritos en la tabla (pestaña de la reacción, frag -1): la ejecución activa primero
  let tableNames = fragments.map(() => '')
  if (pageId) {
    const rxnTab = (getTabsForFrag(pageId, -1) || []).find(t => t.type === 'reaction-data')
    if (rxnTab?.data) {
      const active = getActiveRun(rxnTab.data)
      const runs = [active, ...getRuns(rxnTab.data).filter(r => r !== active)].filter(Boolean)
      tableNames = matchTableNames({ fragments, rowsList: runs.map(r => r?.tabla?.rows || []) })
    }
  }

  // PubChem: nombre común (y IUPAC, para el Buscador) de cada molécula, una vez
  const lookupKey = fragments
    .filter(f => f.smiles && !(f.smiles in pubchemNames))
    .map(f => f.smiles)
    .slice(0, 8)
    .join('|')

  useEffect(() => {
    if (!lookupKey) return
    let alive = true
    const done = (smiles, name) => { if (alive) setPubchemNames(s => ({ ...s, [smiles]: name || null })) }
    lookupKey.split('|').forEach(async smiles => {
      const { getCompoundData: getCD, setCompoundData: setCD } = fnRef.current
      const saved = await Promise.resolve(getCD ? getCD(smiles) : null).catch(() => null)
      if (saved?.names?.pubchem) return done(smiles, saved.names.pubchem)
      const [common, iupac] = await Promise.all([
        getCommonName(smiles).catch(() => null),
        getIUPACName(smiles).catch(() => null),
      ])
      done(smiles, common)
      if ((common || iupac) && setCD) setCD(smiles, { names: { pubchem: common || '', iupac: iupac || '' } })
    })
    return () => { alive = false }
  }, [lookupKey])

  return fragments.map((f, i) => {
    const label = articleLabel(i)
    const name = displayName({ table: tableNames[i], pubchem: f.smiles && pubchemNames[f.smiles] }) || subscriptFormula(f.formula) || f.smiles || '?'
    const full = `${label} · ${name}${f.formula ? ` (${subscriptFormula(f.formula)})` : ''}`
    return { label, name, short: shorten(`${label} · ${name}`), full }
  })
}
