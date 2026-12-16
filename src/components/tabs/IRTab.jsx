import { useRef } from 'react'
import { useAutoGrow } from '../useAutoGrow'
import FileAttachTab from './FileAttachTab.jsx'
import { PASTE_HINTS } from '../../lib/instrumentFiles'
import { useT } from '../../store/useT'

/**
 * IR: la línea se PEGA desde el programa del equipo (Spectra Manager, Origin…);
 * SVNote no lee los archivos. La SI usa este texto tal cual (con la cabecera «IR» si falta).
 */
export default function IRTab({ tab, onChange }) {
  const _ = useT()
  const irRef = useRef(null)
  useAutoGrow(irRef, tab.data?.irText || '')
  return (
    <div className="rmn-wrapper">
      <div className="file-paste-label">{_('Paste the line from your program')}</div>
      <textarea
        ref={irRef}
        className="rmn-text doc-textarea file-paste"
        placeholder={PASTE_HINTS.ir}
        value={tab.data?.irText || ''}
        onChange={e => onChange({ ...tab.data, irText: e.target.value })}
        rows={5}
      />
      <FileAttachTab tab={tab} onChange={(d) => onChange({ ...tab.data, ...d })} label="IR spectra" tabType="ir" folders />
    </div>
  )
}
