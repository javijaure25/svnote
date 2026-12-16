import { useSyncExternalStore } from 'react'
import { AlertTriangle, WifiOff } from 'lucide-react'
import { subscribeSave, getSaveState, retryFailed } from '../lib/saveQueue'
import '../styles/save.css'
import { tr, trf } from '../i18n.js'
import { useLang } from '../store/useT'

/** Aviso rojo flotante bajo la TopBar: solo cuando un cambio agotó los 3 reintentos. */
export default function SaveErrorBanner() {
  const { status, failed } = useSyncExternalStore(subscribeSave, getSaveState)
  useLang()   // vuelve a pintarse al cambiar de idioma
  if (status !== 'error' && status !== 'offline') return null
  if (failed === 0) return null
  // Textos y colores de la maqueta (franjas «error» y «sin conexión»)
  if (status === 'offline') {
    return (
      <div className="save-banner save-banner--offline" role="status">
        <WifiOff size={16} />
        <span><b>{tr("No connection with the local server")}</b> {tr("(is the window of")} <code>npm start</code> {tr("open?).")} {trf(failed === 1 ? '{n} change is saved on this computer; it will be sent when the connection is back.' : '{n} changes are saved on this computer; they will be sent when the connection is back.', { n: failed })}</span>
        <button className="save-banner-btn" onClick={retryFailed}>{tr("Reconnect")}</button>
      </div>
    )
  }
  return (
    <div className="save-banner save-banner--error" role="alert">
      <AlertTriangle size={16} />
      <span><b>{trf(failed === 1 ? '{n} change could not be saved.' : '{n} changes could not be saved.', { n: failed })}</b> {tr('Your changes are still in this tab; do not close the app until they are saved.')}</span>
      <button className="save-banner-btn" onClick={retryFailed}>{tr("Retry")}</button>
    </div>
  )
}
