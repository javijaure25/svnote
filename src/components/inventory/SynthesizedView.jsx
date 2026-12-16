import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useApp } from '../../store/AppContext.jsx'
import { db } from '../../lib/storage'
import { buildSynthesized } from '../../lib/synthesized.js'
import { normalizeName } from '../../lib/compoundNames.js'
import { subscriptFormula } from '../useFragmentNames.js'
import CompoundSearch from './CompoundSearch.jsx'
import { tr, fmtNum } from '../../i18n.js'

/**
 * «Compuestos sintetizados»: los productos de las reacciones y las entradas del Scope,
 * con el MISMO buscador que los contenedores (CompoundSearch). Sin CAS.
 * Columnas: lote, nombre, fórmula, MW, autor y reacción. Los dibujos y las pestañas de TODAS las
 * reacciones se piden al servidor (aunque no se hayan abierto), como en el Buscador.
 */
export default function SynthesizedView() {
  const { pages, getCanvas, getTabsForFrag, getBatchId, user, personName, openPage, selectFragment } = useApp()
  const [items, setItems] = useState(null)

  const flatPages = useMemo(() => {
    const flat = []
    const walk = (nodes) => nodes.forEach(n => { flat.push(n); walk(n.children || []) })
    walk(pages)
    return flat
  }, [pages])

  // Las funciones del contexto, en una ref: así solo se vuelve a pedir al cambiar las páginas
  const ctx = useRef({ getCanvas, getTabsForFrag, getBatchId, personName })
  useEffect(() => { ctx.current = { getCanvas, getTabsForFrag, getBatchId, personName } })

  useEffect(() => {
    if (!user) return
    let vivo = true
    const { getCanvas, getTabsForFrag, getBatchId, personName } = ctx.current
    ;(async () => {
      try {
        const [{ data: cvRows }, { data: tabRows }, { data: cdRows }] = await Promise.all([
          db.from('canvases').select('page_id, molfile').eq('user_id', user.id),
          db.from('tabs_data').select('*').eq('user_id', user.id),
          Promise.resolve(db.from('compound_data').select('*').eq('user_id', user.id)).catch(() => ({ data: [] })),
        ])
        const canvases = {}
        for (const r of cvRows || []) if (r.molfile) canvases[r.page_id] = r.molfile
        // Lo que hay en memoria manda (puede no haberse guardado aún)
        for (const p of flatPages) { const m = getCanvas(p.id); if (m) canvases[p.id] = m }
        const tabs = (tabRows || []).map(t => ({ ...t, data: (getTabsForFrag(t.page_id, t.frag_idx) || []).find(x => x.id === t.id)?.data ?? t.data }))
        const author = personName(user.id, { marcarBaja: false }) || user.full_name || user.email || ''
        const list = buildSynthesized({ pages: flatPages, canvases, tabs, compoundData: cdRows || [], batchOf: getBatchId, author })
        if (vivo) setItems(list)
      } catch (e) {
        console.error('[Sintetizados] No se pudieron cargar:', e)
        if (vivo) setItems([])
      }
    })()
    return () => { vivo = false }
  }, [user, flatPages])

  const getNames = useCallback((it) => [it.name, ...(it.names || [])].filter(Boolean), [])
  const getSmiles = useCallback((it) => it.smiles, [])
  const open = useCallback((it) => {
    openPage(it.pageId)
    if (it.source === 'canvas' && it.fragIdx != null) selectFragment(it.pageId, it.fragIdx)
  }, [openPage, selectFragment])

  const columns = useMemo(() => [
    { key: 'batch', header: tr('Lot'), sortValue: (it) => normalizeName(it.batch), cell: (it) => <span className="mono">{it.batch || '—'}</span> },
    { key: 'name', header: tr('Name'), sortValue: (it) => normalizeName(it.name), cell: (it, { nameButton }) => nameButton(it, it.name) },
    { key: 'formula', header: tr('Formula'), sortValue: (it) => it.formula, cell: (it) => subscriptFormula(it.formula) || '—' },
    { key: 'mw', header: 'MW', sortValue: (it) => it.mw ?? -Infinity, tdClass: 'mono', cell: (it) => (it.mw != null ? fmtNum(it.mw, { decimals: 2 }) : '—') },
    { key: 'author', header: tr('Author'), sortValue: (it) => normalizeName(it.author), cell: (it) => it.author || '—' },
    {
      key: 'reaction', header: tr('Reaction'), tdClass: 'inv-col-loc', sortValue: (it) => normalizeName(it.pageTitle),
      cell: (it) => <button className="inv-link" title={it.pageTitle} onClick={() => open(it)}>{it.pageTitle}</button>,
    },
  ], [open])

  if (items === null) return <div className="inv-empty">{tr('Loading…')}</div>

  return (
    <CompoundSearch
      testId="synth-search"
      items={items} getNames={getNames} getSmiles={getSmiles} onOpen={open}
      title={tr('Search a synthesized compound')} namePlaceholder={tr('e.g. indole')}
      nameHint={tr('search by any name or synonym')}
      columns={columns}
      countText={(n) => (n === 1 ? tr('compound') : tr('compounds'))}
      emptyText={(hay) => (hay ? tr('No compound matches the search.') : tr('There are no synthesized compounds yet: they are the products of your reactions and the entries of the Scope.'))}
      hoverLines={(it) => [
        { text: subscriptFormula(it.formula), className: 'inv-hover-syn' },
        { text: [it.batch, it.pageTitle].filter(Boolean).join(' · '), className: 'inv-hover-cas' },
      ]}
    />
  )
}
