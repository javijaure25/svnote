
import { tr } from '../../i18n.js'/**
 * .svn de una persona: el MISMO formato de «Exportar como .svn» /
 * «Abrir archivo…» de siempre (árbol de páginas, canvas y pestañas por fragmento),
 * hecho a partir de las páginas guardadas en el servidor.
 */
export function buildSvn(bundle) {
  const pages = (bundle.paginas || []).filter(p => !p.deleted_at)
  const ids = new Set(pages.map(p => p.id))
  const node = (p) => ({ id: p.id, title: p.title || tr("Untitled"), icon: ids.has(p.parent_id) ? '📄' : '📁', children: [] })
  const nodes = Object.fromEntries(pages.map(p => [p.id, node(p)]))
  const roots = []
  ;[...pages].sort((a, b) => (a.position || 0) - (b.position || 0)).forEach(p => {
    if (ids.has(p.parent_id)) nodes[p.parent_id].children.push(nodes[p.id])
    else roots.push(nodes[p.id])
  })
  const canvases = {}, tabs = {}, activeTabByFrag = {}, status = {}, batches = {}, tags = {}
  for (const p of pages) {
    if (p.canvas?.molfile) canvases[p.id] = p.canvas.molfile
    if (p.status) status[p.id] = p.status
    if (p.batch_id) batches[p.id] = p.batch_id
    if (p.tags?.length) tags[p.id] = p.tags
    for (const tab of [...(p.tabs || [])].filter(x => !x.deleted_at).sort((a, b) => (a.tab_order ?? 0) - (b.tab_order ?? 0))) {
      const key = `${p.id}::${tab.frag_idx}`
      ;(tabs[key] ||= []).push({ id: tab.id, type: tab.tab_type, data: tab.data ?? {} })
      activeTabByFrag[key] ||= tab.id
    }
  }
  return {
    version: '1.0',
    exportedAt: bundle.generado || new Date().toISOString(),
    exportedBy: bundle.persona?.nombre || '',
    pages: roots, canvases, tabs, activeTabByFrag, status, batches, tags,
    // Con la forma que usa la app (la misma que «Exportar como .svn»)
    inventory: (bundle.inventario || []).map(r => ({
      id: r.id, name: r.name || '', cas: r.cas || '', mw: r.mw != null ? String(r.mw) : '',
      density: r.density != null ? String(r.density) : '',
      totalAmount: r.total_amount != null ? String(r.total_amount) : '',
      currentAmount: r.current_amount != null ? String(r.current_amount) : '',
      unit: r.unit || 'mg', location: r.location || '', notes: r.notes || '', smiles: r.smiles || '',
    })),
    catalog: (bundle.catalogo || []).map(r => ({
      id: r.id, name: r.name || '', cas: r.cas || '', mw: r.mw != null ? String(r.mw) : '',
      density: r.density != null ? String(r.density) : '', smiles: r.smiles || '', uses: r.uses || 1,
    })),
  }
}
