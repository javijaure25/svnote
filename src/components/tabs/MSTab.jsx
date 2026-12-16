import { useRef } from 'react'
import { useAutoGrow } from '../useAutoGrow'
import FileAttachTab from './FileAttachTab.jsx'
import { PASTE_HINTS } from '../../lib/instrumentFiles'
import { useT } from '../../store/useT'

/**
 * EM/HRMS: la línea se PEGA desde el programa del equipo (FreeStyle, Qual
 * Browser, Mnova…); SVNote no lee los archivos. La SI usa este texto tal cual (con
 * subíndices y la cabecera «HRMS» si falta); si está vacío, usa los campos de Caracterización.
 */
export default function MSTab({ tab, onChange }) {
  const _ = useT()
  const msRef = useRef(null)
  useAutoGrow(msRef, tab.data?.msText || '')
  return (
    <div className="rmn-wrapper">
      <div className="file-paste-label">{_('Paste the line from your program')}</div>
      <textarea
        ref={msRef}
        className="rmn-text doc-textarea file-paste"
        placeholder={PASTE_HINTS.ms}
        value={tab.data?.msText || ''}
        onChange={e => onChange({ ...tab.data, msText: e.target.value })}
        rows={5}
      />
      <FileAttachTab tab={tab} onChange={(d) => onChange({ ...tab.data, ...d })} label="MS spectra" tabType="ms" folders />
    </div>
  )
}
