import { useState } from 'react'
import { AlertTriangle, X } from 'lucide-react'
import { useApp } from '../store/AppContext.jsx'
import { useLang } from '../store/useT'
import { tr, trf } from '../i18n.js'
import '../styles/danadas.css'

/**
 * Páginas dañadas: su archivo existe pero no se pudo leer al arrancar. SVNote no lo toca ni lo
 * escribe; aquí se explica cuál es, qué copia buena hay y cómo recuperarla.
 */

/** Título que se enseña (si no se pudo sacar del archivo, el nombre del archivo) */
const tituloDanada = (d) => d.title || d.nombreArchivo || d.id

/** Archivo, motivo, copia buena y pasos para recuperar una página dañada */
export function DamagedPageInfo({ page, paginasDir }) {
  const { user, personName } = useApp()
  const deOtro = page.user_id && page.user_id !== user?.id
  return (
    <div className="danada-info">
      {deOtro && <div><b>{tr('Owner:')}</b> {personName(page.user_id) || '—'}</div>}
      {!page.user_id && <div><b>{tr('Owner:')}</b> {tr('(unknown owner)')}</div>}
      <div><b>{tr('File:')}</b> <code>{page.archivo}</code></div>
      <div><b>{tr('Reason:')}</b> {page.motivo}</div>
      {page.copia
        ? <div><b>{tr('Good copy in the backups:')}</b> <code>{page.copia}</code></div>
        : <div className="danada-sin-copia">{tr('No backup has a readable copy of it. Restore it from your copy on another disk.')}</div>}
      {page.copia && (
        <ol className="danada-pasos" aria-label={tr('How to recover it:')}>
          <li>{tr('Close SVNote (user menu → Close SVNote).')}</li>
          <li>{tr('Rename the damaged file (for example, add .estropeado at the end).')}</li>
          <li>{trf('Copy the good copy into the folder {folder}', { folder: paginasDir || '' })}</li>
          <li>{tr('Open SVNote again.')}</li>
        </ol>
      )}
    </div>
  )
}

/** Aviso al entrar: cuántas hay y cuáles. Se cierra con la ×; vuelve a salir la próxima vez. */
export function DamagedPagesBanner() {
  const { danadas } = useApp()
  useLang()
  const [cerrado, setCerrado] = useState(false)
  const [abierto, setAbierto] = useState(false)
  const lista = danadas?.paginas || []
  if (cerrado || !lista.length) return null
  const n = lista.length
  return (
    <div className="danadas-banner" role="alert">
      <div className="danadas-banner-fila">
        <AlertTriangle size={16} />
        <span>
          <b>{trf(n === 1 ? '{n} page could not be read' : '{n} pages could not be read', { n })}:</b>{' '}
          {lista.map(tituloDanada).map(t => `«${t}»`).join(', ')}.{' '}
          {tr('They have not been touched and can be recovered from the backups folder.')}
        </span>
        <button className="danadas-banner-btn" onClick={() => setAbierto(a => !a)} aria-expanded={abierto}>
          {abierto ? tr('Hide details') : tr('Details')}
        </button>
        <button className="danadas-banner-cerrar" onClick={() => setCerrado(true)} title={tr('Close')} aria-label={tr('Close')}>
          <X size={14} />
        </button>
      </div>
      {abierto && (
        <div className="danadas-banner-detalle">
          {lista.map(p => (
            <div key={p.id} className="danadas-banner-pagina">
              <div className="danadas-banner-titulo">{tituloDanada(p)}</div>
              <DamagedPageInfo page={p} paginasDir={danadas.paginasDir} />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/** Lo que se ve al abrir una página dañada (en lugar del editor): nada se puede cambiar */
export function DamagedPageView({ pageId }) {
  const { danadas } = useApp()
  useLang()
  const page = (danadas?.paginas || []).find(p => p.id === pageId)
  if (!page) return null
  return (
    <div className="danada-vista">
      <h2><AlertTriangle size={20} /> {tr('Damaged page')}: {tituloDanada(page)}</h2>
      <p>{tr('This page could not be read, so it cannot be opened or edited. SVNote has not touched its file and will not write over it.')}</p>
      <DamagedPageInfo page={page} paginasDir={danadas.paginasDir} />
    </div>
  )
}
