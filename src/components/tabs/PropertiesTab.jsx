import { useMemo } from 'react'
import OCL from 'openchemlib'
import '../../styles/properties.css'
import { useT } from '../../store/useT'
import { tr, trf, fmtNum } from '../../i18n.js'

function calcProperties(smiles) {
  if (!smiles) return null
  try {
    const mol = OCL.Molecule.fromSmiles(smiles)
    const mf = mol.getMolecularFormula()
    const formula = mf.formula || ''
    const mw = mf.relativeWeight ? fmtNum(mf.relativeWeight, { decimals: 2 }) : ''

    let logP = '', psa = '', rotors = '', hbd = '', hba = ''
    try { logP = mol.getOCLIDCode ? '' : '' } catch (e) { console.error('[Propiedades] Error calculando logP:', e) }
    try {
      const props = new OCL.MoleculeProperties(mol)
      logP = props.logP != null ? fmtNum(props.logP, { decimals: 2 }) : ''
      psa = props.polarSurfaceArea != null ? fmtNum(props.polarSurfaceArea, { decimals: 1 }) : ''
      rotors = props.rotatableBondCount != null ? String(props.rotatableBondCount) : ''
      hbd = props.donorCount != null ? String(props.donorCount) : ''
      hba = props.acceptorCount != null ? String(props.acceptorCount) : ''
    } catch (e) { console.error('[Propiedades] Error calculando propiedades moleculares:', e) }

    const lipinski = (() => {
      const mwOk = mf.relativeWeight <= 500
      const logPOk = !(Number(logP.replace(',', '.')) > 5)
      const hbdOk = parseInt(hbd) <= 5
      const hbaOk = parseInt(hba) <= 10
      const violations = [mwOk, logPOk, hbdOk, hbaOk].filter(v => !v).length
      return violations   // n.º de reglas que no cumple (el texto se pone al pintarlo)
    })()

    return { formula, mw, logP, psa, rotors, hbd, hba, lipinski }
  } catch {
    return null
  }
}

export default function PropertiesTab({ productSmiles }) {
  const _ = useT()
  const props = useMemo(() => calcProperties(productSmiles), [productSmiles])

  if (!productSmiles) {
    return <div className="props-empty">{_('No structure available. Draw a molecule in the canvas and select the product.')}</div>
  }
  if (!props) {
    return <div className="props-empty">{tr("Could not calculate the properties for this SMILES.")}</div>
  }

  const lipinskiOk = props.lipinski === 0

  return (
    <div className="props-wrapper">
      <div className="props-note">{tr("Calculated from SMILES with OpenChemLib · Read only")}</div>
      <table className="props-table">
        <tbody>
          <Row label={tr("Molecular formula")} value={props.formula} />
          <Row label={tr("MW (g/mol)")} value={props.mw} />
          <Row label="logP" value={props.logP} />
          <Row label="PSA (Å²)" value={props.psa} />
          <Row label={tr("Rotatable bonds")} value={props.rotors} />
          <Row label={tr("H-bond donors")} value={props.hbd} />
          <Row label={tr("H-bond acceptors")} value={props.hba} />
          <tr>
            <td className="props-label">{tr("Lipinski's rule")}</td>
            <td>
              <span className={`props-badge ${lipinskiOk ? 'good' : 'bad'}`}>
                {lipinskiOk ? tr('meets it') : trf(props.lipinski === 1 ? '{n} violation' : '{n} violations', { n: props.lipinski })}
              </span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}

function Row({ label, value }) {
  return (
    <tr>
      <td className="props-label">{label}</td>
      <td className="props-value">{value || '—'}</td>
    </tr>
  )
}
