import { useEffect, useRef, useState } from 'react'
import { Upload, FolderUp, Download, Trash2, Eye } from 'lucide-react'
import { iconForType } from '../../lib/fileIcons'
import { useApp } from '../../store/AppContext.jsx'
import { storeFile, MAX_ATTACHMENT_SIZE, downloadAttachment } from '../../lib/attachments'
import { detectFileType, typeOfFile, groupOf, FILE_TYPES, zipEntryNamesOfFile, filesFromDrop, makeStoredZip } from '../../lib/instrumentFiles'
import OpenWithButton from '../OpenWith.jsx'
import { useOpenedWatcher } from '../useOpenWith'
import '../../styles/fileattach.css'
import { notify } from '../../lib/ui'
import { useT } from '../../store/useT'
import { fill, tr, trf, fmtNum, localeOf } from '../../i18n.js'

const MAX_SIZE = MAX_ATTACHMENT_SIZE // 200 MB (archivo en disco)

/** Para la vista previa (imagen o PDF dentro de la app) */
function fileKind(name) {
  const ext = name.split('.').pop().toLowerCase()
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(ext)) return 'image'
  if (ext === 'pdf') return 'pdf'
  if (['mnova', 'mnpub'].includes(ext)) return 'mnova'
  return 'other'
}

const newFileId = () => `file-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

function formatSize(bytes) {
  if (!Number.isFinite(bytes)) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${fmtNum(bytes / 1024, { decimals: 1 })} KB`
  return `${fmtNum(bytes / (1024 * 1024), { decimals: 1 })} MB`
}

/** Carpeta elegida con el botón (webkitdirectory) → un .zip por carpeta, todo tal cual */
async function folderInputToZips(fileList) {
  const groups = {}
  for (const f of fileList) {
    const rel = f.webkitRelativePath || f.name
    const top = rel.split('/')[0]
    ;(groups[top] ||= []).push({ rel, f })
  }
  const out = []
  for (const [top, list] of Object.entries(groups)) {
    const files = []
    for (const { rel, f } of list) files.push({ name: rel, data: new Uint8Array(await f.arrayBuffer()), date: new Date(f.lastModified || Date.now()) })
    out.push(new window.File([makeStoredZip(files)], `${top}.zip`, { type: 'application/zip' }))
  }
  return out
}

/**
 * Adjuntos de una pestaña: se guarda SIEMPRE el original tal cual (también
 * un .zip o una carpeta, que se guarda como .zip). El tipo se detecta solo para el icono y
 * para proponer el programa. Cada archivo es una tarjeta con «Abrir con…» y «Descargar».
 * tabType: 'rmn' | 'ir' | 'ms' | … (los JCAMP y .txt toman de ahí su grupo)
 */
export default function FileAttachTab({ tab, onChange, accept, label: rawLabel = 'files', highlightId = null, tabType = null, folders = false }) {
  const _ = useT()
  const label = _(rawLabel)
  const fileInputRef = useRef(null)
  const folderInputRef = useRef(null)
  const [preview, setPreview] = useState(null)
  const [dragOver, setDragOver] = useState(false)

  const files = tab.data?.files || []
  const update = (newFiles) => onChange({ ...tab.data, files: newFiles })
  // Lo más reciente, para lo que llega más tarde (la versión nueva de un archivo abierto)
  const latest = useRef({ files, update })
  useEffect(() => { latest.current = { files, update } })

  const { activeId } = useApp()
  // El archivo pedido desde la lista de Espectros: a la vista
  const listRef = useRef(null)
  useEffect(() => {
    if (!highlightId || !listRef.current) return
    const row = listRef.current.querySelector('.file-row--focus')
    if (row?.scrollIntoView) row.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [highlightId])

  // Si un archivo abierto cambia fuera y se guarda la versión nueva, se añade como adjunto
  const watchOpened = useOpenedWatcher((info) => {
    const { files: cur, update: up } = latest.current
    const t = detectFileType(info.name, { tab: tabType })
    up([...cur, { id: newFileId(), name: info.name, size: info.size, kind: fileKind(info.name), ftype: t, dataUrl: info.dataUrl, path: info.path, uploadedAt: new Date().toISOString() }])
  })

  // Local: el archivo va a datos/adjuntos/<idPágina>/ y aquí solo queda su ruta
  const readFile = async (file) => {
    let entries = null
    if (/\.zip$/i.test(file.name)) { try { entries = await zipEntryNamesOfFile(file) } catch { entries = null } }
    const ftype = detectFileType(file.name, { entries, tab: tabType })
    const stored = await storeFile(file, activeId)
    return {
      id: newFileId(),
      name: file.name,
      size: file.size,
      kind: fileKind(file.name),
      ftype,
      ...stored,
      uploadedAt: new Date().toISOString(),
    }
  }

  const handleFiles = async (fileList) => {
    const arr = Array.from(fileList || [])
    if (arr.length === 0) return
    const tooBig = arr.filter(f => f.size > MAX_SIZE)
    const ok = arr.filter(f => f.size <= MAX_SIZE)
    if (tooBig.length > 0) {
      notify(
        trf("Over the limit of {limit}: ", { limit: formatSize(MAX_SIZE) }) +
        tooBig.map(f => `${f.name} (${formatSize(f.size)})`).join(', '),
        { type: 'error' }
      )
    }
    if (ok.length === 0) return
    try {
      const read = await Promise.all(ok.map(readFile))
      update([...latest.current.files, ...read])
    } catch (e) {
      console.error('[FileAttachTab] Error leyendo archivos:', e)
      notify(tr("A file could not be read."), { type: 'error' })
    }
  }

  const handleDrop = async (e) => {
    e.preventDefault()
    setDragOver(false)
    try { handleFiles(await filesFromDrop(e.dataTransfer)) } catch (err) {
      console.error('[FileAttachTab] No se pudo leer lo soltado:', err)
      notify(tr("A file could not be read."), { type: 'error' })
    }
  }

  const handleDelete = (id) => update(files.filter(f => f.id !== id))
  const fmtDate = (iso) => { try { return iso ? new Date(iso).toLocaleString(localeOf(), { dateStyle: 'short', timeStyle: 'short' }) : '' } catch { return '' } }

  return (
    <div
      className={`file-attach ${dragOver ? 'drag-over' : ''}`}
      onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
      onDragLeave={(e) => {
        e.preventDefault()
        if (e.currentTarget.contains(e.relatedTarget)) return
        setDragOver(false)
      }}
      onDrop={handleDrop}
    >
      <div className="file-attach-toolbar">
        <button className="fa-btn" onClick={() => fileInputRef.current?.click()}>
          <Upload size={13} /> {fill(_('Upload {label}'), { label })}
        </button>
        {folders && (
          <button className="fa-btn" onClick={() => folderInputRef.current?.click()} title={_('A whole folder (e.g. a Bruker experiment) is saved as a .zip, unchanged')}>
            <FolderUp size={13} /> {_('Upload folder')}
          </button>
        )}
        <span className="fa-limit-note">{fill(_('Max. {size} per file'), { size: formatSize(MAX_SIZE) })}</span>
        <input ref={fileInputRef} type="file" multiple accept={accept} style={{ display: 'none' }}
          onChange={(e) => { handleFiles(e.target.files); e.target.value = '' }} />
        {folders && (
          <input ref={folderInputRef} type="file" webkitdirectory="" directory="" multiple style={{ display: 'none' }}
            onChange={async (e) => { const l = e.target.files; e.target.value = ''; handleFiles(await folderInputToZips(l)) }} />
        )}
      </div>

      {files.length === 0 ? (
        <div className="file-attach-empty">
          <Upload size={28} />
          <p>{fill(_(folders ? 'Drag your {label} here (files, a .zip or a whole folder), or use the buttons above.' : 'Drag your {label} here, or use the button above.'), { label })}</p>
        </div>
      ) : (
        <div className="file-list" ref={listRef}>
          {files.map(file => {
            const type = typeOfFile(file, tabType)
            const Icon = iconForType(type)
            const focus = highlightId && (file.id === highlightId || file.name === highlightId)
            return (
              <div key={file.id} className={`file-row file-card${focus ? ' file-row--focus' : ''}`} data-ftype={type}>
                <Icon size={18} className="file-icon" />
                <div className="file-info">
                  <div className="file-name">{file.name}</div>
                  <div className="file-meta">
                    <span className="file-type">{_(FILE_TYPES[type]?.name || 'Other')}</span>
                    {file.uploadedAt && <span> · {fmtDate(file.uploadedAt)}</span>}
                    {Number.isFinite(file.size) && <span> · {formatSize(file.size)}</span>}
                  </div>
                </div>
                <div className="file-actions">
                  {(file.kind === 'image' || file.kind === 'pdf') && file.dataUrl && (
                    <button className="fa-icon-btn" title={_('Preview')} onClick={() => setPreview(file)}>
                      <Eye size={14} />
                    </button>
                  )}
                  {file.path && <OpenWithButton file={file} group={groupOf(type, tabType)} onOpened={watchOpened} />}
                  <button className="fa-icon-btn" title={tr("Download")} aria-label={trf("Download {name}", { name: file.name })}
                    onClick={() => downloadAttachment(file)}>
                    <Download size={14} />
                  </button>
                  <button className="fa-icon-btn danger" title={_('Delete')} onClick={() => handleDelete(file.id)}>
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {dragOver && (
        <div className="fa-drop-overlay">
          <div className="fa-drop-message">
            <Upload size={32} />
            <span>{_('Drop to attach')}</span>
          </div>
        </div>
      )}

      {preview && (
        <div className="fa-preview-overlay" onClick={() => setPreview(null)}>
          <div className="fa-preview-box" onClick={(e) => e.stopPropagation()}>
            <div className="fa-preview-header">
              <span>{preview.name}</span>
              <button className="fa-icon-btn" onClick={() => setPreview(null)}>✕</button>
            </div>
            <div className="fa-preview-content">
              {preview.kind === 'image' ? (
                <img src={preview.dataUrl} alt={preview.name} />
              ) : (
                <iframe src={preview.dataUrl} title={preview.name} />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
