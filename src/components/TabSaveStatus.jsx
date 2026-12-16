import { useSyncExternalStore } from 'react'
import { subscribeSave, getSaveState } from '../lib/saveQueue'
import { IconCheck } from './MockIcons.jsx'
import { tr } from '../i18n.js'
import { useLang } from '../store/useT'

/** «✓ Guardado» / «Guardando…» / «Error al guardar» de UNA pestaña (claves tab:<id>:…). */
export default function TabSaveStatus({ tabId }) {
  const { busyKeys, failedKeys, permanentErrors } = useSyncExternalStore(subscribeSave, getSaveState)
  useLang()
  if (!tabId) return null
  const prefix = `tab:${tabId}:`
  const mine = (k) => String(k).startsWith(prefix)
  let text = tr('Saved'), cls = 'tab-save-ok'
  if (failedKeys.some(mine) || permanentErrors.some(e => mine(e.key))) { text = tr("Error saving"); cls = 'tab-save-error' }
  else if (busyKeys.some(mine)) { text = tr('Saving…'); cls = 'tab-save-busy' }
  return <span className={`tab-save ${cls}`} role="status" aria-live="polite">{cls === 'tab-save-ok' && <IconCheck size={14} />}{text}</span>
}
