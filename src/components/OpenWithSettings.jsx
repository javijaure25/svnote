import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { useT } from '../store/useT'
import { fill } from '../i18n.js'
import { notify, promptDialog, confirmDialog } from '../lib/ui'
import { GROUP_LABELS, EXE_HINT } from '../lib/instrumentFiles'
import { canOpenHere, programsFor, addProgram, removeProgram, setPreference, searchPrograms } from '../lib/openWith'
import { useOpenState } from './useOpenWith'
import '../styles/openwith.css'
import '../styles/fileattach.css'

const GROUPS = ['nmr', 'ir', 'ms', 'pdf', 'image', 'other']

/**
 * Ajustes → «Programas para abrir archivos». Todo es de ESTE ordenador:
 * con qué se abre cada tipo de archivo y qué programas hay en la lista.
 */
export default function OpenWithSettings() {
  const _ = useT()
  const st = useOpenState()
  const [busy, setBusy] = useState(false)

  if (!st) return <p className="sett-desc">{_('Loading…')}</p>
  if (!st.activo) return <p className="sett-desc">{_('Opening files with programs is turned off on this computer ("abrirProgramas": false in config.json).')}</p>
  if (!canOpenHere(st)) return <p className="sett-desc">{_('Only available on the computer where the SVNote server runs. From other computers, files are downloaded.')}</p>

  const run = async (fn) => { setBusy(true); try { await fn() } catch (e) { notify(e.message, { type: 'error' }) } finally { setBusy(false) } }
  const add = () => run(async () => {
    const ruta = await promptDialog({ title: _('Choose another program'), label: _('Full path to the program (.exe)'), placeholder: EXE_HINT, confirmLabel: _('Add') })
    if (ruta) await addProgram(ruta)
  })
  const remove = (p) => run(async () => {
    if (await confirmDialog({ message: fill(_('Remove {name} from the list of this computer?'), { name: p.nombre }), danger: true, confirmLabel: _('Remove') })) await removeProgram(p.id)
  })

  return (
    <>
      <p className="sett-desc">{fill(_('Preferences of this computer ({name}). Each computer keeps its own.'), { name: st.ordenador || '' })}</p>
      <div className="sett-section-title" style={{ marginTop: 12 }}>{_('Open each type of file with')}</div>
      {GROUPS.map(g => {
        const progs = programsFor(st, g)
        const value = st.preferencias?.[g] || ''
        return (
          <div key={g} className="ows-row">
            <span>{_(GROUP_LABELS[g])}</span>
            <select className="sett-select" value={value} disabled={busy} aria-label={fill(_('Program for {type} files'), { type: _(GROUP_LABELS[g]) })}
              onChange={e => run(() => setPreference(g, e.target.value || null))}>
              <option value="">{_('Ask every time')}</option>
              <option value="predeterminado">{_('Windows default program')}</option>
              {progs.map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}
            </select>
          </div>
        )
      })}
      <div className="sett-section-title" style={{ marginTop: 16 }}>{_('Programs on this computer')}</div>
      {(st.programas || []).length === 0 && <p className="sett-desc">{_('No programs found yet.')}</p>}
      {(st.programas || []).map(p => (
        <div key={p.id} className="ows-prog">
          <b>{p.nombre}</b>
          <span className="ows-path" title={p.ruta}>{p.ruta}</span>
          <button className="fa-icon-btn danger" title={_('Remove')} aria-label={fill(_('Remove {name}'), { name: p.nombre })} onClick={() => remove(p)}>
            <Trash2 size={14} />
          </button>
        </div>
      ))}
      <div className="ows-actions">
        <button className="sett-btn-secondary" disabled={busy} onClick={add}>{_('Choose another program…')}</button>
        <button className="sett-btn-secondary" disabled={busy} onClick={() => run(searchPrograms)}>{_('Search for programs again')}</button>
      </div>
    </>
  )
}
