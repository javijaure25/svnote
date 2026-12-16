import { useState } from 'react'
import { ExternalLink, ChevronDown, Download, FolderOpen, Monitor } from 'lucide-react'
import Popover from './ui/Popover.jsx'
import { useT } from '../store/useT'
import { fill } from '../i18n.js'
import { notify, promptDialog } from '../lib/ui'
import { downloadAttachment } from '../lib/attachments'
import { GROUP_LABELS, EXE_HINT } from '../lib/instrumentFiles'
import { canOpenHere, programsFor, addProgram, setPreference } from '../lib/openWith'
import { useOpenState, openWithProgram } from './useOpenWith'
import '../styles/openwith.css'

/**
 * Botón «Abrir» de un adjunto. Con un programa preferido para ese tipo (en este ordenador),
 * un clic lo abre directamente; clic derecho o «▾» enseñan «Abrir con…».
 * Si la app no se usa en el ordenador del servidor (o está desactivado), solo «Descargar».
 * onOpened(id): la copia abierta, para preguntar si se guarda cuando cambie.
 */
export default function OpenWithButton({ file, group, onOpened }) {
  const _ = useT()
  const st = useOpenState()
  const [menuAnchor, setMenuAnchor] = useState(null)
  const [remember, setRemember] = useState(false)
  const groupName = _(GROUP_LABELS[group] || 'Other files')

  if (!file?.path || !canOpenHere(st)) {
    return (
      <button className="fa-icon-btn" title={_('Download')} aria-label={fill(_('Download {name}'), { name: file?.name || '' })}
        onClick={() => downloadAttachment(file)}>
        <Download size={14} />
      </button>
    )
  }

  const pref = st.preferencias?.[group]
  const programs = programsFor(st, group)
  const prefName = pref === 'predeterminado' ? _('Windows default program') : programs.find(p => p.id === pref)?.nombre

  const open = async (program) => {
    setMenuAnchor(null)
    if (remember) {
      try { await setPreference(group, program) } catch (e) { notify(e.message, { type: 'error' }) }
    }
    const id = await openWithProgram(file, program, _)
    if (id) onOpened?.(id)
  }
  const chooseOther = async () => {
    setMenuAnchor(null)
    const ruta = await promptDialog({
      title: _('Choose another program'),
      label: _('Full path to the program (.exe)'),
      placeholder: EXE_HINT,
      confirmLabel: _('Add'),
    })
    if (!ruta) return
    try {
      const p = await addProgram(ruta)
      await open(p.id)
    } catch (e) { notify(e.message, { type: 'error' }) }
  }

  const showMenu = (e) => { e.preventDefault(); e.stopPropagation(); setMenuAnchor(e.currentTarget) }

  return (
    <>
      <span className="ow-split" onContextMenu={showMenu}>
        <button className="fa-icon-btn ow-main"
          title={prefName ? fill(_('Open with {name}'), { name: prefName }) : _('Open with…')}
          aria-label={fill(_('Open {name}'), { name: file.name })}
          onClick={(e) => (pref && (pref === 'predeterminado' || programs.some(p => p.id === pref)) ? open(pref) : showMenu(e))}>
          <ExternalLink size={14} />
        </button>
        <button className="fa-icon-btn ow-more" title={_('Open with…')} aria-label={_('Open with…')} onClick={showMenu}>
          <ChevronDown size={12} />
        </button>
      </span>
      {menuAnchor && (
        <Popover anchorEl={menuAnchor} onClose={() => setMenuAnchor(null)} align="end" width={280} className="row-menu-pop ow-menu" role="menu">
          <div className="ow-title">{_('Open with')}</div>
          {programs.map(p => (
            <div key={p.id} role="menuitem" tabIndex={-1} className="row-menu-item" onClick={() => open(p.id)} title={p.ruta}>
              <ExternalLink size={14} /><span style={{ flex: 1 }}>{p.nombre}</span>
              {pref === p.id && <span className="ow-pref">✓</span>}
            </div>
          ))}
          {programs.length === 0 && <div className="ow-empty">{fill(_('No programs found for {type} files on this computer.'), { type: groupName })}</div>}
          <div className="row-menu-sep" />
          <div role="menuitem" tabIndex={-1} className="row-menu-item" onClick={() => open('predeterminado')}>
            <Monitor size={14} /><span style={{ flex: 1 }}>{_('Windows default program')}</span>
            {pref === 'predeterminado' && <span className="ow-pref">✓</span>}
          </div>
          <div role="menuitem" tabIndex={-1} className="row-menu-item" onClick={chooseOther}>
            <FolderOpen size={14} /><span>{_('Choose another program…')}</span>
          </div>
          <div role="menuitem" tabIndex={-1} className="row-menu-item" onClick={() => { setMenuAnchor(null); downloadAttachment(file) }}>
            <Download size={14} /><span>{_('Download')}</span>
          </div>
          <div className="row-menu-sep" />
          <label className="ow-remember">
            <input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} />
            {fill(_('Always use this program for {type} files'), { type: groupName })}
          </label>
        </Popover>
      )}
    </>
  )
}
