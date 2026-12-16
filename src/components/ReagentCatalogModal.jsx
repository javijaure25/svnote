import { useState } from 'react'
import OCL from 'openchemlib'
import { Trash2 } from 'lucide-react'
import { useApp } from '../store/AppContext.jsx'
import '../styles/reagentcatalog.css'
import { tr } from '../i18n.js'

const svgCache = new Map()
function smilesToSVG(smiles) {
  const s = smiles?.trim()
  if (!s) return ''
  if (!svgCache.has(s)) {
    let svg
    try { svg = OCL.Molecule.fromSmiles(s).toSVG(70, 50) } catch { svg = '' }
    svgCache.set(s, svg)
  }
  return svgCache.get(s)
}

export default function ReagentCatalogModal({ onClose, onInsert }) {
  const { getReagentCatalog, removeFromReagentCatalog } = useApp()
  const [search, setSearch] = useState('')

  const catalog = getReagentCatalog()
  const q = search.toLowerCase()
  const filtered = q
    ? catalog.filter(r => r.name.toLowerCase().includes(q) || r.cas.toLowerCase().includes(q))
    : catalog

  return (
    <div className="rcm-modal">
      <div className="rcm-overlay" onClick={onClose} />
      <div className="rcm-box">
        <div className="rcm-header">
          <span className="rcm-title">{tr("Reagent catalog")}</span>
          <input
            className="rcm-search"
            placeholder={tr("Search by name or CAS...")}
            value={search}
            onChange={e => setSearch(e.target.value)}
            autoFocus
          />
          <button className="rcm-close" onClick={onClose}>×</button>
        </div>

        <div className="rcm-body">
          {filtered.length === 0 ? (
            <div className="rcm-empty">
              {catalog.length === 0
                ? tr("The catalog is empty. Reagents are added automatically when you fill in CAS and MW in the tables.")
                : tr("No results.")}
            </div>
          ) : (
            <table className="rcm-table">
              <thead>
                <tr>
                  <th style={{ width: 80 }}>{tr("Structure")}</th>
                  <th>{tr("Name")}</th>
                  <th>CAS</th>
                  <th>PM<br /><span className="th-unit">g/mol</span></th>
                  <th>{tr("Density")}<br /><span className="th-unit">g/mL</span></th>
                  <th>{tr("Uses")}</th>
                  <th style={{ width: 60 }} />
                </tr>
              </thead>
              <tbody>
                {filtered.map((r, i) => {
                  const svg = smilesToSVG(r.smiles)
                  return (
                    <tr key={i} className="rcm-row" onClick={() => onInsert && onInsert(r)} title={tr("Insert as a new row")}>
                      <td className="rcm-svg-cell">
                        {svg
                          ? <div dangerouslySetInnerHTML={{ __html: svg }} />
                          : <span className="rcm-no-struct">—</span>}
                      </td>
                      <td className="rcm-name">{r.name}</td>
                      <td className="rcm-mono">{r.cas}</td>
                      <td className="rcm-mono">{r.mw}</td>
                      <td className="rcm-mono">{r.density}</td>
                      <td className="rcm-uses">{r.uses}</td>
                      <td>
                        <button
                          className="rcm-del"
                          onClick={(e) => { e.stopPropagation(); removeFromReagentCatalog(r.cas || null, r.name) }}
                          title={tr("Remove from the catalog")}
                        >
                          <Trash2 size={12} />
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  )
}
