import { useMemo } from 'react'
import { parseCanvas, fragmentToSVG } from '../lib/chemistry'
import { Pencil } from 'lucide-react'
import '../styles/chemviewer.css'
import { tr } from '../i18n.js'

/**
 * Esquema de la reacción en una tarjeta, como la maqueta:
 * cabecera «REACCIÓN» + «Ver datos de la reacción completa», moléculas con su
 * etiqueta (1a) y nombre, «+» entre ellas y flecha fina con el catalizador/ligando
 * encima y base, disolvente, T y t debajo.
 *
 * names:  [{ label, name, full }] (useFragmentNames)
 * arrow:  { above: string, below: string }
 * productYield: número (%) o null
 */
export default function ChemViewer({ molfile, selectedIndex, onSelectFragment, onEdit, names = [], arrow = null, productYield = null }) {
  const { isReaction, fragments, nReactants = 0 } = useMemo(
    () => parseCanvas(molfile),
    [molfile]
  )

  if (!molfile || fragments.length === 0) {
    return (
      <div className="cv-scheme-card cv-scheme-empty">
        <p>{tr("No structure drawn yet.")}</p>
        {onEdit && (
          <button className="btn-primary" onClick={onEdit}>
            <Pencil size={14} /> {tr("Start drawing")}
          </button>
        )}
      </div>
    )
  }

  const item = (frag, isProduct) => {
    const n = names[frag.idx] || {}
    const label = n.label || `${frag.idx + 1}a`
    const caption = isProduct && productYield !== null
      ? `${label} · ${Math.round(productYield)} %`
      : label
    const sub = isProduct && productYield !== null ? tr('Product') : (n.name || frag.formula || '')
    return (
      <button
        key={frag.idx}
        className={`cv-mol${selectedIndex === frag.idx ? ' selected' : ''}`}
        onClick={() => onSelectFragment(frag.idx)}
        aria-label={[label, n.name].filter(Boolean).join(', ')}
        aria-pressed={selectedIndex === frag.idx}
        title={n.full || label}
      >
        <span className="cv-mol-svg" dangerouslySetInnerHTML={{ __html: fragmentToSVG(frag, 120, 110) }} />
        <b className="cv-mol-label">{caption}</b>
        {sub && <span className="cv-mol-name">{sub}</span>}
      </button>
    )
  }

  const withPlus = (list, isProduct) => list.flatMap((f, i) => (
    i < list.length - 1
      ? [item(f, isProduct), <span key={`p${f.idx}`} className="cv-plus" aria-hidden="true">+</span>]
      : [item(f, isProduct)]
  ))

  const reactants = isReaction ? fragments.slice(0, nReactants) : fragments
  const products = isReaction ? fragments.slice(nReactants) : []

  return (
    <div className="cv-scheme-card">
      {isReaction && (
        <div className="cv-scheme-head">
          <span className="cv-scheme-title">{tr("REACTION")}</span>
          <button
            className={`cv-rxn-btn${selectedIndex === -1 ? ' active' : ''}`}
            onClick={() => onSelectFragment(-1)}
          >
            {tr("See the data of the whole reaction")}
          </button>
        </div>
      )}
      <div className="cv-scheme-row" onClick={(e) => { if (e.target === e.currentTarget) onSelectFragment(null) }}>
        {withPlus(reactants, false)}
        {isReaction && (
          <button className="cv-arrow" onClick={() => onSelectFragment(-1)} title={tr("See the data of the whole reaction")}>
            <span className="cv-arrow-text">{arrow?.above || ' '}</span>
            <svg width="210" height="14" viewBox="0 0 210 14" aria-hidden="true">
              <path d="M2 7h202M196 2l8 5-8 5" style={{ fill: 'none', stroke: '#1F1E1B', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' }} />
            </svg>
            <span className="cv-arrow-text">{arrow?.below || ' '}</span>
          </button>
        )}
        {withPlus(products, true)}
      </div>
      <p className="cv-hint">{tr("Click a molecule to see its data in the tabs below.")}</p>
    </div>
  )
}
