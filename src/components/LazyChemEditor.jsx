import { lazy, Suspense } from 'react'
import { createPortal } from 'react-dom'
import '../styles/ui.css'
import { tr } from '../i18n.js'

// Ketcher es muy pesado: se descarga solo la primera vez que se abre el editor.
const ChemEditor = lazy(() => import('./ChemEditor.jsx'))

function Loading() {
  return createPortal(
    <div className="ui-dialog-backdrop" role="status" aria-live="polite">
      <div className="ui-dialog" style={{ maxWidth: 280, alignItems: 'center' }}>
        {tr("Loading the structure editor…")}
      </div>
    </div>,
    document.body
  )
}

/** Igual que ChemEditor, pero cargado bajo demanda (React.lazy). */
export default function LazyChemEditor(props) {
  return (
    <Suspense fallback={<Loading />}>
      <ChemEditor {...props} />
    </Suspense>
  )
}
