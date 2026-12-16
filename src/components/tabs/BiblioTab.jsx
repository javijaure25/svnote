import { useState } from 'react'
import { Trash2, Plus, Download, Loader2 } from 'lucide-react'
import '../../styles/hplc.css'
import '../../styles/biblio.css'
import { notify } from '../../lib/ui'
import { memoizeAsync } from '../../lib/memo'
import AutoTextarea from '../AutoTextarea.jsx'
import { useT } from '../../store/useT'
import { tr, trf } from '../../i18n.js'

let idc = 0
const newId = () => `ref-${++idc}-${Date.now()}`

function emptyRef() {
  return { id: newId(), doi: '', title: '', authors: [], journal: '', year: '', volume: '', pages: '', notes: '' }
}

// Caché en memoria: el mismo DOI no se vuelve a pedir a CrossRef en la sesión
const fetchDOI = memoizeAsync(fetchDOIRaw, { key: (doi) => doi.trim().toLowerCase() })

async function fetchDOIRaw(doi) {
  const res = await fetch(`https://api.crossref.org/works/${encodeURIComponent(doi.trim())}`)
  if (!res.ok) throw new Error('not found')
  const { message: m } = await res.json()
  const authors = (m.author || []).map(a => {
    const initials = a.given ? a.given.split(/\s+/).map(n => n[0] + '.').join(' ') : ''
    return initials ? `${a.family}, ${initials}` : a.family
  })
  return {
    title: m.title?.[0] || '',
    authors,
    journal: m['container-title']?.[0] || '',
    year: String(m.published?.['date-parts']?.[0]?.[0] || ''),
    volume: m.volume || '',
    pages: m.page || '',
  }
}

function formatACS(ref) {
  const authors = (ref.authors || []).join('; ')
  const locator = [ref.year, ref.volume, ref.pages].filter(Boolean).join(', ')
  const venue = ref.journal
    ? `${ref.journal}${locator ? ` ${locator}` : ''}`
    : locator
  const parts = [authors, ref.title, venue, ref.doi ? `DOI: ${ref.doi}` : ''].filter(Boolean)
  return parts.join('. ') + (parts.length ? '.' : '')
}

export default function BiblioTab({ tab, onChange }) {
  const _ = useT()
  const refs = tab.data?.refs || []
  const [loading, setLoading] = useState({})

  const save = (newRefs) => onChange({ ...tab.data, refs: newRefs })

  const updateRef = (id, patch) => save(refs.map(r => r.id === id ? { ...r, ...patch } : r))

  const handleDOIBlur = async (ref) => {
    if (!ref.doi?.trim()) return
    setLoading(s => ({ ...s, [ref.id]: true }))
    try {
      const fields = await fetchDOI(ref.doi)
      updateRef(ref.id, fields)
    } catch {
      notify(trf("No information found for the DOI: {doi}", { doi: ref.doi }), { type: 'error' })
    } finally {
      setLoading(s => ({ ...s, [ref.id]: false }))
    }
  }

  const addRef = () => save([...refs, emptyRef()])

  const removeRef = (id) => save(refs.filter(r => r.id !== id))

  const exportACS = () => {
    const text = refs.map(formatACS).join('\n\n')
    const blob = new Blob([text], { type: 'text/plain' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'references_acs.txt'
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <div className="biblio">
      <div className="biblio-toolbar">
        <button className="hplc-add" onClick={addRef}>
          <Plus size={13} /> {tr("Add reference")}
        </button>
        {refs.length > 0 && (
          <button className="hplc-mini-btn" onClick={exportACS}>
            <Download size={12} /> {tr("Export ACS")}
          </button>
        )}
      </div>

      {refs.length === 0 && (
        <div className="hplc-empty">{_('No references. Click "Add reference" to get started.')}</div>
      )}

      {refs.map((ref, i) => (
        <div key={ref.id} className="hplc-card">
          <div className="hplc-card-header">
            <span className="biblio-num">{i + 1}</span>
            <div className="biblio-doi-wrap">
              <input
                className="biblio-doi-input"
                placeholder={tr("DOI — e.g. 10.1021/jacs.0c00000")}
                value={ref.doi}
                onChange={e => updateRef(ref.id, { doi: e.target.value })}
                onBlur={() => handleDOIBlur(ref)}
              />
              {loading[ref.id] && <Loader2 size={14} className="biblio-spinner" />}
            </div>
            <button className="hplc-del" onClick={() => removeRef(ref.id)}>
              <Trash2 size={14} />
            </button>
          </div>

          <div className="hplc-card-body">
            {(ref.title || ref.authors?.length > 0 || ref.journal)
              ? <div className="biblio-citation">{formatACS(ref)}</div>
              : <div className="biblio-hint">{tr("Enter a DOI and leave the field to fill in automatically, or fill in the fields by hand.")}</div>
            }

            <div className="hplc-conditions">
              <div className="hplc-field" style={{ gridColumn: '1 / -1' }}>
                <label>{tr("Title")}</label>
                <input value={ref.title} onChange={e => updateRef(ref.id, { title: e.target.value })} />
              </div>
              <div className="hplc-field" style={{ gridColumn: '1 / -1' }}>
                <label>{tr("Authors (separated by ;)")}</label>
                <input
                  value={(ref.authors || []).join('; ')}
                  onChange={e => updateRef(ref.id, { authors: e.target.value.split(';').map(a => a.trim()).filter(Boolean) })}
                />
              </div>
              <div className="hplc-field">
                <label>{tr("Journal")}</label>
                <input value={ref.journal} onChange={e => updateRef(ref.id, { journal: e.target.value })} />
              </div>
              <div className="hplc-field">
                <label>{tr("Year")}</label>
                <input value={ref.year} onChange={e => updateRef(ref.id, { year: e.target.value })} />
              </div>
              <div className="hplc-field">
                <label>{tr("Volume")}</label>
                <input value={ref.volume} onChange={e => updateRef(ref.id, { volume: e.target.value })} />
              </div>
              <div className="hplc-field">
                <label>{tr("Pages")}</label>
                <input value={ref.pages} onChange={e => updateRef(ref.id, { pages: e.target.value })} />
              </div>
            </div>

            <div className="hplc-field">
              <label>{tr("Notes")}</label>
              <AutoTextarea
                className="biblio-notes doc-textarea--sm"
                placeholder={tr("Additional notes...")}
                value={ref.notes}
                onChange={e => updateRef(ref.id, { notes: e.target.value })}
              />
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}
