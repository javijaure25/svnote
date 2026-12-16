import { useState, useMemo } from 'react'
import { useApp } from '../store/AppContext.jsx'
import { parseCanvas, fragmentToSVG } from '../lib/chemistry.js'
import { smilesToSvg } from '../lib/structureSearch.js'
import { buildCompounds, searchCompounds } from '../lib/moleculeSearch.js'
import { subscriptFormula } from './useFragmentNames'
import { db } from '../lib/storage'
import ChemEditor from './LazyChemEditor.jsx'
import '../styles/moleculefinder.css'
import { useT } from '../store/useT'

const SOURCE_LABEL = { canvas: 'Reaction', scope: 'Scope', inventory: 'Inventory', lab: 'Lab' }

export default function MoleculeFinder() {
  const _ = useT()
  const { pages, getCanvas, getTabsForFrag, labInventory,
          openPage, openInventory, selectFragment, user,
          labPages, loadLabCanvases, personName, openLabPage } = useApp()

  const [mode, setMode] = useState('name')
  const [query, setQuery] = useState('')
  const [structureSmiles, setStructureSmiles] = useState('')
  const [structureSvg, setStructureSvg] = useState('')
  const [results, setResults] = useState(null)
  const [searching, setSearching] = useState(false)
  const [showEditor, setShowEditor] = useState(false)

  const flatPages = useMemo(() => {
    const flat = []
    const flatten = (nodes) => nodes.forEach(n => { flat.push(n); flatten(n.children || []) })
    flatten(pages)
    return flat
  }, [pages])

  // Busca en TODAS las reacciones (aunque no se hayan abierto), su Scope y el
  // inventario. Dibujos y pestañas se piden al servidor de una vez.
  const handleSearch = async () => {
    setSearching(true)
    try {
      const [{ data: cvRows }, { data: tabRows }, { data: cdRows }] = await Promise.all([
        db.from('canvases').select('page_id, molfile').eq('user_id', user.id),
        db.from('tabs_data').select('*').eq('user_id', user.id),
        // Nombres de PubChem guardados (común e IUPAC): se busca también por ellos
        Promise.resolve(db.from('compound_data').select('*').eq('user_id', user.id)).catch(() => ({ data: [] })),
      ])
      const canvases = {}
      for (const r of cvRows || []) if (r.molfile) canvases[r.page_id] = r.molfile
      // Lo que hay en memoria manda (puede no haberse guardado aún)
      for (const p of flatPages) { const m = getCanvas(p.id); if (m) canvases[p.id] = m }
      const tabs = (tabRows || []).map(t => ({ ...t, data: (getTabsForFrag(t.page_id, t.frag_idx) || []).find(x => x.id === t.id)?.data ?? t.data }))
      const labCanvasMap = await loadLabCanvases().catch(() => ({}))
      const compounds = buildCompounds({
        pages: flatPages, canvases, tabs, inventory: labInventory, compoundData: cdRows || [],
        lab: { pages: labPages, canvases: labCanvasMap || {}, personName },
      })
      setResults(searchCompounds(compounds, { query, mode, structureSmiles }))
    } catch (e) {
      console.error('[MoleculeFinder] Error al buscar:', e)
      setResults([])
    } finally {
      setSearching(false)
    }
  }

  const handleEditorSave = (molfile) => {
    try {
      const { fragments } = parseCanvas(molfile)
      const frag = fragments[0]
      if (frag?.smiles) {
        setStructureSmiles(frag.smiles)
        setStructureSvg(fragmentToSVG(frag, 160, 110))
      }
    } catch (e) { console.error('[MoleculeFinder] No se pudo leer la estructura dibujada:', e) }
    setShowEditor(false)
  }

  const handleSelect = (r) => {
    if (r.pageId === '__inventory__') {
      openInventory()
    } else if (r.pageId.startsWith('__lab__::')) {
      openLabPage(r.pageId.slice('__lab__::'.length))
    } else {
      openPage(r.pageId)
      if (r.fragIdx !== undefined && r.fragIdx !== null) selectFragment(r.pageId, r.fragIdx)
    }
  }

  const clearStructure = () => { setStructureSmiles(''); setStructureSvg(''); setResults(null) }

  return (
    <div className="mf-root">
      <div className="mf-search-area">
        <div className="mf-mode-row">
          {[
            { value: 'name',         label: _('By name / formula') },
            { value: 'exact',        label: _('Exact') },
            { value: 'substructure', label: _('Substructure') },
          ].map(m => (
            <button
              key={m.value}
              className={`mf-mode-btn${mode === m.value ? ' active' : ''}`}
              onClick={() => { setMode(m.value); setResults(null) }}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="mf-input-row">
          <input
            className="mf-input"
            placeholder={_('Search by name, formula, SMILES...')}
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && !searching && handleSearch()}
            autoFocus
          />
          <button className="mf-search-btn" onClick={handleSearch} disabled={searching}>
            {searching ? _('Searching…') : _('Search')}
          </button>
        </div>

        <div className="mf-or">{_('— or —')}</div>

        <div className="mf-draw-area" onClick={() => !structureSmiles && setShowEditor(true)}>
          {structureSvg ? (
            <div className="mf-struct-preview">
              <div dangerouslySetInnerHTML={{ __html: structureSvg }} />
              <div className="mf-struct-actions">
                <button onClick={e => { e.stopPropagation(); setShowEditor(true) }}>{_('Edit')}</button>
                <button onClick={e => { e.stopPropagation(); clearStructure() }}>{_('✕ Clear')}</button>
              </div>
            </div>
          ) : (
            <div className="mf-draw-placeholder">
              <span className="mf-draw-icon">⬡</span>
              <span>{_('Draw structure')}</span>
            </div>
          )}
        </div>

        {structureSmiles && (
          <button className="mf-search-btn mf-search-struct-btn" onClick={handleSearch} disabled={searching}>
            {searching ? _('Searching…') : _('Search this structure')}
          </button>
        )}
      </div>

      {results !== null && (
        <div className="mf-results-area">
          <div className="mf-results-header">
            {results.length} {results.length === 1 ? _('result') : _('results')}
            {results.length > 0 && <span className="mf-results-hint">{_(' — exact matches first')}</span>}
          </div>
          {results.length === 0 ? (
            <div className="mf-no-results">{_('No molecules found in your notebook.')}</div>
          ) : (
            <div className="mf-grid">
              {results.map((r, i) => (
                <div key={`${r.pageId}:${r.source}:${r.fragIdx ?? ''}:${r.cs || r.name}:${i}`} className="mf-card" onClick={() => handleSelect(r)}>
                  <div className="mf-card-svg">
                    {r.smiles
                      ? <div dangerouslySetInnerHTML={{ __html: smilesToSvg(r.smiles, 140, 100) }} />
                      : <span className="mf-card-no-svg">—</span>
                    }
                  </div>
                  <div className="mf-card-name" title={r.name || r.smiles}>{r.name || subscriptFormula(r.formula) || r.smiles}</div>
                  <div className="mf-card-meta">{r.name && r.formula ? `${subscriptFormula(r.formula)} · ` : ''}{r.pageTitle}</div>
                  <div className="mf-card-badges">
                    <span className={`mf-badge mf-badge-${r.source}`}>{_(SOURCE_LABEL[r.source] || r.source)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {showEditor && (
        <ChemEditor
          initialMolfile=""
          onSave={handleEditorSave}
          onClose={() => setShowEditor(false)}
        />
      )}
    </div>
  )
}
