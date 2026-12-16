import { useState, useMemo } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import '../styles/combinatorics.css'
import { tr } from '../i18n.js'

function cartesian(arrays) {
  if (arrays.length === 0) return [[]]
  return arrays.reduce((acc, arr) => {
    const result = []
    for (const a of acc) for (const v of arr) result.push([...a, v])
    return result
  }, [[]])
}

let varIdCounter = 0
const newVarId = () => `var-${++varIdCounter}`

function emptyVar() {
  return { id: newVarId(), name: '', values: '' }
}

export default function CombinatoricsModal({ onClose, onGenerate }) {
  const [vars, setVars] = useState([emptyVar()])

  const parsed = useMemo(() => vars.map(v => ({
    name: v.name.trim(),
    values: v.values.split(',').map(s => s.trim()).filter(Boolean),
  })), [vars])

  const valid = parsed.filter(v => v.name && v.values.length > 0)
  const total = valid.length > 0 ? valid.reduce((acc, v) => acc * v.values.length, 1) : 0

  const addVar = () => {
    if (vars.length >= 4) return
    setVars(v => [...v, emptyVar()])
  }

  const removeVar = (id) => setVars(v => v.filter(x => x.id !== id))

  const updateVar = (id, patch) => setVars(v => v.map(x => x.id === id ? { ...x, ...patch } : x))

  const generate = () => {
    if (valid.length === 0) return
    const combos = cartesian(valid.map(v => v.values))
    onGenerate(valid.map(v => v.name), combos)
    onClose()
  }

  return (
    <div className="combo-modal">
      <div className="combo-overlay" onClick={onClose} />
      <div className="combo-box">
        <div className="combo-header">
          <span className="combo-title">{tr("Generate combinations")}</span>
          <button className="combo-close" onClick={onClose}>×</button>
        </div>

        <div className="combo-body">
          <p className="combo-desc">
            {tr("Define up to 4 variables with their values separated by commas. All the Cartesian combinations will be generated as rows in the table.")}
          </p>

          <div className="combo-vars">
            {vars.map((v, i) => (
              <div key={v.id} className="combo-var-row">
                <span className="combo-var-idx">{i + 1}</span>
                <input
                  className="combo-input combo-input-name"
                  placeholder={tr("Variable (e.g. Solvent)")}
                  value={v.name}
                  onChange={e => updateVar(v.id, { name: e.target.value })}
                />
                <input
                  className="combo-input combo-input-values"
                  placeholder={tr("Values separated by commas (e.g. THF, DCM, MeOH)")}
                  value={v.values}
                  onChange={e => updateVar(v.id, { values: e.target.value })}
                />
                {vars.length > 1 && (
                  <button className="combo-del" onClick={() => removeVar(v.id)} title={tr("Delete variable")}>
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            ))}
          </div>

          {vars.length < 4 && (
            <button className="combo-add-var" onClick={addVar}>
              <Plus size={13} /> {tr("Add variable")}
            </button>
          )}

          <div className="combo-preview">
            {valid.length > 0 ? (
              <>
                <span className="combo-preview-count">{tr("Will generate")} <strong>{total}</strong> {tr("entries")}</span>
                <div className="combo-preview-detail">
                  {valid.map((v, i) => (
                    <span key={i} className="combo-preview-chip">
                      {v.name}: {v.values.join(', ')}
                    </span>
                  ))}
                </div>
              </>
            ) : (
              <span className="combo-preview-empty">{tr("Define at least one variable with values to see the preview.")}</span>
            )}
          </div>
        </div>

        <div className="combo-footer">
          <button className="combo-btn-cancel" onClick={onClose}>{tr("Cancel")}</button>
          <button
            className="combo-btn-generate"
            onClick={generate}
            disabled={total === 0}
          >
            {tr("Generate")} {total > 0 ? `${total} filas` : ''}
          </button>
        </div>
      </div>
    </div>
  )
}
