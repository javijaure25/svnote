import { useEffect, useMemo } from 'react'
import OCL from 'openchemlib'
import { ionFormula, ionMass } from '../../lib/formula.js'
import { Plus, Trash2, ArrowUpRight, Calculator } from 'lucide-react'
import { findProductOccurrences } from '../../lib/productIndex'
import { useApp } from '../../store/AppContext.jsx'
import '../../styles/characterization.css'
import { useT } from '../../store/useT'
import { tr, fill } from '../../i18n.js'

let idc = 0
const newId = () => `char-${++idc}-${Date.now()}`

const FIXED = [
  { key: 'rf', label: 'Rf', placeholder: 'e.g. 0.35 (hexane/EtOAc 4:1)' },
]

// Ejemplo gris genérico de «Fórmula del ion»
const ION_FORMULA_HINT = '[M+H]⁺ → C₁₁H₁₆NO₂⁺'

const HRMS_TECHNIQUES  = ['HRMS', 'LRMS']
const HRMS_IONIZATIONS = ['ESI', 'APCI', 'EI', 'MALDI', 'FAB', 'DART', 'CI']

function formatHRMS({ hrms_technique, hrms_ionization, hrms_ion, hrms_formula, hrms_calc, hrms_found }) {
  let s = hrms_technique || 'HRMS'
  if (hrms_ionization) s += ` (${hrms_ionization})`
  if (hrms_ion) s += ` for ${hrms_ion}`
  if (hrms_formula) s += ` ${hrms_formula}`
  if (hrms_calc || hrms_found) {
    s += ' (m/z):'
    if (hrms_calc) s += ` calcd ${hrms_calc}`
    if (hrms_found) s += `; found ${hrms_found}`
  }
  return s
}

const OPTIONAL = [
  { key: 'mp',     label: 'Melting point (mp)',  placeholder: 'e.g. 122–124 °C' },
  { key: 'bp',     label: 'Boiling point (bp)',  placeholder: 'e.g. 80 °C / 15 mmHg' },
  { key: 'alphaD', label: '[α]D',                placeholder: 'e.g. +24.5 (c 1.0, CHCl₃)' },
  { key: 'ir',     label: 'IR (cm⁻¹)',           placeholder: 'e.g. 1715, 1605, 1248' },
  { key: 'ea',     label: 'Elemental analysis',  placeholder: 'calc. C 65.2 H 5.1; found C 65.0' },
  { key: 'appearance', label: 'Appearance',      placeholder: 'e.g. white solid' },
  { key: 'other',  label: 'Other',               placeholder: '' },
]

const OPT_BY_KEY = Object.fromEntries(OPTIONAL.map(o => [o.key, o]))

export default function CharacterizationTab({
  tab, onChange,
  productSmiles, pages, getCanvas, getTabsForFrag, onOpenReaction,
}) {
  const _ = useT()
  const { getCompoundData, setCompoundData } = useApp()
  const data = tab.data || {}
  const fields = data.fields || {}
  const extraFields = data.extraFields || []

  // Load compound data; merge with smart priority
  useEffect(() => {
    if (!productSmiles || !getCompoundData) {
      return
    }
    getCompoundData(productSmiles).then(cd => {
      if (!cd?.char_data || Object.keys(cd.char_data).length === 0) return
      const local = tab.data || {}
      const localHasData = (
        Object.keys(local.fields || {}).some(k => local.fields[k]) ||
        (local.extraFields || []).length > 0
      )
      if (!localHasData) {
        onChange(cd.char_data)
      } else {
        const mergedExtra = [
          ...(cd.char_data.extraFields || []),
          ...(local.extraFields || []).filter(lf =>
            !cd.char_data.extraFields?.some(cf => cf.optKey === lf.optKey)
          ),
        ]
        onChange({
          ...cd.char_data,
          ...local,
          fields: { ...(cd.char_data.fields || {}), ...(local.fields || {}) },
          extraFields: mergedExtra,
        })
      }
    })
  }, [productSmiles, tab.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const update = (patch) => {
    const newData = {
      fields: { ...(data.fields || {}), ...(patch.fields || {}) },
      extraFields: patch.extraFields ?? data.extraFields ?? [],
      ...patch,
    }
    onChange(newData)
    if (productSmiles && setCompoundData) setCompoundData(productSmiles, { char_data: newData })
  }
  const setFixed = (key, value) => update({ fields: { ...fields, [key]: value } })

  const addOptional = (opt) => {
    if (extraFields.some(f => f.optKey === opt.key) && opt.key !== 'other') return
    update({
      extraFields: [...extraFields, {
        id: newId(), optKey: opt.key, label: opt.label,
        placeholder: opt.placeholder, value: ''
      }]
    })
  }
  const setExtra = (id, value) =>
    update({ extraFields: extraFields.map(f => f.id === id ? { ...f, value } : f) })
  const setExtraLabel = (id, label) =>
    update({ extraFields: extraFields.map(f => f.id === id ? { ...f, label } : f) })
  const removeExtra = (id) =>
    update({ extraFields: extraFields.filter(f => f.id !== id) })

  // El ejemplo gris de «Fórmula del ion» es genérico (no parece un valor ya puesto);
  // «Calcular» la rellena con la de ESTA molécula para el ion elegido, y «Calc.» con su masa exacta.
  const neutralFormula = useMemo(() => {
    if (!productSmiles) return ''
    try { return OCL.Molecule.fromSmiles(productSmiles).getMolecularFormula().formula } catch { return '' }
  }, [productSmiles])
  const ionForCalc = fields.hrms_ion || '[M+H]⁺'
  const calcFormula = ionFormula(neutralFormula, ionForCalc)
  const fillIon = () => {
    if (!calcFormula) return
    update({ fields: { ...fields, hrms_ion: ionForCalc, hrms_formula: calcFormula, hrms_calc: ionMass(neutralFormula, ionForCalc) } })
  }

  // Un campo opcional que ya está no se ofrece otra vez («Otro» sí, puede haber varios)
  const usedOpt = new Set(extraFields.map(f => f.optKey).filter(k => k && k !== 'other'))

  // Reportado en
  const occurrences = (productSmiles && pages)
    ? findProductOccurrences({ targetSmiles: productSmiles, pages, getCanvas, getTabsForFrag })
    : []

  return (
    <div className="charz-split">
      {/* Arriba: tabla de caracterización (todo el ancho) */}
      <div className="charz-col">
        <div className="charz-col-title">{_('Characterization')}</div>
        <table className="charz-table">
          <tbody>
            {FIXED.map(f => (
              <tr key={f.key}>
                <td className="charz-td-label">{_(f.label)}</td>
                <td>
                  <input
                    className="charz-td-input"
                    value={fields[f.key] || ''}
                    placeholder={_(f.placeholder)}
                    onChange={(e) => setFixed(f.key, e.target.value)}
                  />
                </td>
                <td className="charz-td-action" />
              </tr>
            ))}
            {/* HRMS block */}
            <tr><td colSpan={3} className="charz-td-section">HRMS</td></tr>
            <tr>
              <td className="charz-td-label">{_('Technique')}</td>
              <td>
                <select className="charz-td-input charz-select"
                  value={fields.hrms_technique || 'HRMS'}
                  onChange={e => setFixed('hrms_technique', e.target.value)}>
                  {HRMS_TECHNIQUES.map(v => <option key={v}>{v}</option>)}
                </select>
              </td>
              <td className="charz-td-action" />
            </tr>
            <tr>
              <td className="charz-td-label">{_('Ionization')}</td>
              <td>
                <select className="charz-td-input charz-select"
                  value={fields.hrms_ionization || ''}
                  onChange={e => setFixed('hrms_ionization', e.target.value)}>
                  <option value="">—</option>
                  {HRMS_IONIZATIONS.map(v => <option key={v}>{v}</option>)}
                </select>
              </td>
              <td className="charz-td-action" />
            </tr>
            <tr>
              <td className="charz-td-label">{_('Ion')}</td>
              <td>
                <input className="charz-td-input" value={fields.hrms_ion || ''}
                  placeholder="[M+H]⁺, [M–H]⁻, [M+Na]⁺"
                  onChange={e => setFixed('hrms_ion', e.target.value)} />
              </td>
              <td className="charz-td-action" />
            </tr>
            <tr>
              <td className="charz-td-label">{_('Ion formula')}</td>
              <td>
                <div className="charz-with-btn">
                  <input className="charz-td-input" value={fields.hrms_formula || ''}
                    placeholder={`${_('e.g.')} ${ION_FORMULA_HINT}`}
                    onChange={e => setFixed('hrms_formula', e.target.value)} />
                  <button type="button" className="charz-calc-btn" onClick={fillIon} disabled={!calcFormula}
                    title={calcFormula ? fill(_('Fill in {formula} and its exact mass'), { formula: calcFormula }) : _('Draw the molecule and choose an ion first')}>
                    <Calculator size={11} /> {_('Calculate')}
                  </button>
                </div>
              </td>
              <td className="charz-td-action" />
            </tr>
            <tr>
              <td className="charz-td-label">{_('Calcd')}</td>
              <td>
                <input className="charz-td-input" value={fields.hrms_calc || ''}
                  placeholder="330.0193"
                  onChange={e => setFixed('hrms_calc', e.target.value)} />
              </td>
              <td className="charz-td-action" />
            </tr>
            <tr>
              <td className="charz-td-label">{_('Found')}</td>
              <td>
                <input className="charz-td-input" value={fields.hrms_found || ''}
                  placeholder="330.0192"
                  onChange={e => setFixed('hrms_found', e.target.value)} />
              </td>
              <td className="charz-td-action" />
            </tr>
            {(fields.hrms_calc || fields.hrms_found || fields.hrms_ion) && (
              <tr>
                <td colSpan={3} style={{ padding: '4px 0 6px' }}>
                  <div className="charz-hrms-preview">
                    {formatHRMS(fields)}
                  </div>
                </td>
              </tr>
            )}
            {extraFields.map(f => (
              <tr key={f.id}>
                <td className="charz-td-label">
                  {/* Los campos conocidos (p.f., aspecto…) llevan siempre su nombre, en el idioma de la app */}
                  {f.optKey && f.optKey !== 'other' && OPT_BY_KEY[f.optKey]
                    ? <span>{_(OPT_BY_KEY[f.optKey].label)}</span>
                    : <input
                        className="charz-td-label-edit"
                        value={f.label}
                        onChange={(e) => setExtraLabel(f.id, e.target.value)}
                      />}
                </td>
                <td>
                  <input
                    className="charz-td-input"
                    value={f.value || ''}
                    placeholder={f.optKey && OPT_BY_KEY[f.optKey] ? _(OPT_BY_KEY[f.optKey].placeholder) : (f.placeholder || '')}
                    onChange={(e) => setExtra(f.id, e.target.value)}
                  />
                </td>
                <td className="charz-td-action">
                  <button className="charz-x" onClick={() => removeExtra(f.id)} title={_('Remove')}>
                    <Trash2 size={11} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="charz-add-chips">
          {OPTIONAL.filter(opt => !usedOpt.has(opt.key)).map(opt => (
            <button key={opt.key} className="charz-chip" onClick={() => addOptional(opt)}>
              <Plus size={11} /> {_(opt.label)}
            </button>
          ))}
        </div>
      </div>

      {/* Debajo y a todo el ancho: «Aparece en» (igual en la página de reacción y en la ficha del Scope) */}
      <div className="charz-col">
        <div className="charz-col-title">{_('Reported in')}</div>
        {occurrences.length === 0 ? (
          <div className="charz-empty">
            {tr("This compound has not been reported in other reactions yet.")}
          </div>
        ) : (
          <table className="charz-table">
            <thead>
              <tr>
                <th>{_('Reaction')}</th>
                <th style={{ width: 70 }}>{_('Yield')}</th>
                <th style={{ width: 36 }} />
              </tr>
            </thead>
            <tbody>
              {occurrences.map((occ, i) => (
                <tr key={i}>
                  <td className="charz-rxn-name">{occ.pageTitle}</td>
                  <td className="charz-rxn-yield">
                    {occ.yieldPct !== null ? `${occ.yieldPct.toFixed(0)}%` : '—'}
                  </td>
                  <td className="charz-td-action">
                    <button
                      className="charz-open"
                      onClick={() => onOpenReaction(occ)}
                      title={_('Open this reaction')}
                    >
                      <ArrowUpRight size={13} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}