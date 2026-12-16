import { useState, useRef } from 'react'
import { Upload, Trash2, X } from 'lucide-react'
import '../../styles/images.css'
import { notify } from '../../lib/ui'
import { useT } from '../../store/useT'
import { useApp } from '../../store/AppContext.jsx'
import { storeFile } from '../../lib/attachments'
import { tr, trf } from '../../i18n.js'

let idc = 0
const newId = () => `img-${++idc}-${Date.now()}`

export default function ImagesTab({ tab, onChange }) {
  const _ = useT()
  const [preview, setPreview] = useState(null)
  const fileRef = useRef(null)
  const images = tab.data?.images || []
  const { activeId } = useApp()

  const update = (next) => onChange({ ...tab.data, images: next })

  // Todas las imágenes de golpe (antes, al soltar varias, solo se guardaba la última).
  // Van a datos/adjuntos/<idPágina>/
  const handleFiles = async (files) => {
    const added = []
    for (const file of Array.from(files)) {
      if (file.size > 5 * 1024 * 1024) { notify(trf("«{name}» is over 5 MB.", { name: file.name }), { type: 'error' }); continue }
      if (!/\.(jpe?g|png|webp|gif)$/i.test(file.name)) continue
      try {
        const stored = await storeFile(file, activeId)
        added.push({ id: newId(), ...stored, name: file.name, caption: '', uploadedAt: new Date().toISOString() })
      } catch (e) {
        notify(trf("Could not save «{name}»: {error}", { name: file.name, error: e.message }), { type: 'error' })
      }
    }
    if (added.length) update([...images, ...added])
  }

  const handleDrop = (e) => {
    e.preventDefault()
    handleFiles(e.dataTransfer.files)
  }

  const setCaption = (id, caption) => update(images.map(img => img.id === id ? { ...img, caption } : img))
  const removeImage = (id) => update(images.filter(img => img.id !== id))

  return (
    <div className="imgs">
      <div
        className="imgs-dropzone"
        onDrop={handleDrop}
        onDragOver={e => e.preventDefault()}
        onClick={() => fileRef.current?.click()}
      >
        <Upload size={18} />
        <span>{tr("Drag images here or click to upload")}</span>
        <span className="imgs-hint">{tr(".jpg, .png, .webp · Max. 5 MB per image")}</span>
        <input ref={fileRef} type="file" multiple accept=".jpg,.jpeg,.png,.webp,.gif"
          style={{ display: 'none' }} onChange={e => { handleFiles(e.target.files); e.target.value = '' }} />
      </div>

      {images.length > 0 && (
        <div className="imgs-grid">
          {images.map(img => (
            <div key={img.id} className="imgs-card">
              <div className="imgs-thumb" onClick={() => setPreview(img)}>
                <img src={img.dataUrl} alt={img.caption} />
                <button className="imgs-del" onClick={e => { e.stopPropagation(); removeImage(img.id) }}>
                  <Trash2 size={12} />
                </button>
              </div>
              <input
                className="imgs-caption"
                value={img.caption}
                onChange={e => setCaption(img.id, e.target.value)}
                placeholder={_('Add caption…')}
              />
            </div>
          ))}
        </div>
      )}

      {preview && (
        <div className="imgs-modal" onClick={() => setPreview(null)}>
          <button className="imgs-modal-close" onClick={() => setPreview(null)}><X size={18} /></button>
          <img src={preview.dataUrl} alt={preview.caption} onClick={e => e.stopPropagation()} />
          {preview.caption && <div className="imgs-modal-caption">{preview.caption}</div>}
        </div>
      )}
    </div>
  )
}
