/**
 * El proyecto de demo «Buchwald-Hartwig»: la primera vez que cada usuario entra (modo local),
 * se convierte UNA sola vez en páginas reales suyas en datos/: ids nuevos, autor = él,
 * y todas sus pestañas (ejecuciones, scope, caracterización, RMN, HPLC, bibliografía…).
 *
 * Que ya se hizo queda apuntado en laboratorio.json → demo_convertida[userId], así que
 * nunca se duplica (ni al arrancar otra vez ni si el usuario borra el proyecto).
 */
import crypto from 'node:crypto'
import {
  demoInitialPages, demoTabsByFrag, demoStatusByPage, demoTagsByPage, getDemoCanvas, DEMO_PAGE_1_ID,
} from '../src/store/demoData.js'
import { ensureRunsData } from '../src/lib/runs.js'
import { fragmentKeys } from '../src/lib/fragTabs.js'

const clone = (v) => JSON.parse(JSON.stringify(v ?? null))

export function createDemo({ almacen, batch }) {
  const { state, save, tabIndex } = almacen
  const enCurso = new Set()

  const yaConvertida = (user) => {
    const hecho = state.laboratorio?.demo_convertida?.[user.id]
    if (hecho) return hecho
    // Si ya tiene una copia real (p. ej. de «Duplicar en mis proyectos» o de la migración
    // a modo local), no se repite: se devuelve su proyecto raíz
    for (const p of state.pages.values()) {
      if (!p.origen_demo || (p.autor || p.user_id) !== user.id) continue
      let raiz = p
      for (let i = 0; i < 50 && raiz.parent_id && state.pages.get(raiz.parent_id); i++) raiz = state.pages.get(raiz.parent_id)
      return { proyecto: raiz.id, previa: true }
    }
    return null
  }

  async function convertir(user) {
    if (!user || user.role === 'guest' || user.baja) return { convertida: false, motivo: 'no-aplica' }
    const previo = yaConvertida(user)
    if (previo?.previa) {
      // Copia hecha antes de que existiera demo_convertida: se apunta en laboratorio.json para no mirarlo más
      const lab = state.laboratorio
      lab.demo_convertida = { ...(lab.demo_convertida || {}), [user.id]: { fecha: new Date().toISOString(), proyecto: previo.proyecto, copia_previa: true } }
      await save.laboratorio()
    }
    if (previo) return { convertida: false, motivo: 'ya-hecha', proyecto: previo.proyecto }
    if (enCurso.has(user.id)) return { convertida: false, motivo: 'en-curso' }
    enCurso.add(user.id)
    try {
      // Se apunta ANTES de crear nada: dos peticiones a la vez no pueden duplicarlo
      const lab = state.laboratorio
      lab.demo_convertida = { ...(lab.demo_convertida || {}) }
      lab.demo_convertida[user.id] = { fecha: new Date().toISOString(), proyecto: null }

      const now = new Date().toISOString()
      const paginas = []
      let pos = Date.now()
      const crear = async (node, parentId) => {
        const id = crypto.randomUUID()
        const hoja = !!parentId
        const pageBatch = node.id === DEMO_PAGE_1_ID ? await batch.siguiente(user) : null
        const page = {
          formato: 'svnote-pagina', version: 1,
          id, user_id: user.id, autor: user.id,
          title: node.title || '', parent_id: parentId, position: pos++,
          status: demoStatusByPage[node.id] || (hoja ? 'draft' : null),
          tags: clone(demoTagsByPage[node.id] || []), batch_id: pageBatch,
          created_at: now, updated_at: now, deleted_at: null,
          origen_demo: true,
          canvas: node.id === DEMO_PAGE_1_ID ? { molfile: getDemoCanvas(), ketcher_svg: null } : null,
          tabs: [],
        }
        for (const [key, tabs] of Object.entries(demoTabsByFrag)) {
          const [pid, frag] = key.split('::')
          if (pid !== node.id) continue
          ;(tabs || []).forEach((t, i) => {
            let data = clone(t.data) || {}
            if (t.type === 'reaction-data' && Number(frag) === -1) {
              data = ensureRunsData(data, pageBatch || '')
              delete data.legacy_backup
            }
            const fragSmiles = Number(frag) >= 0 ? fragmentKeys(page.canvas?.molfile)[Number(frag)] : null
            page.tabs.push({ id: crypto.randomUUID(), frag_idx: Number(frag), ...(fragSmiles ? { frag_smiles: fragSmiles } : {}), tab_type: t.type, tab_order: i, data, deleted_at: null, created_at: now })
          })
        }
        paginas.push(page)
        for (const c of node.children || []) await crear(c, id)
        return id
      }
      let proyecto = null
      for (const root of demoInitialPages) {
        const id = await crear(root, null)
        proyecto = proyecto || id
      }
      for (const p of paginas) {
        state.pages.set(p.id, p)
        p.tabs.forEach(t => tabIndex.set(t.id, p.id))
      }
      lab.demo_convertida[user.id].proyecto = proyecto
      await Promise.all([...paginas.map(p => save.page(p)), save.laboratorio()])
      return { convertida: true, proyecto, paginas: paginas.map(p => p.id) }
    } catch (e) {
      // Si falló antes de crear nada, se quita la marca para poder reintentarlo
      const lab = state.laboratorio
      if (lab.demo_convertida?.[user.id] && !lab.demo_convertida[user.id].proyecto) delete lab.demo_convertida[user.id]
      throw e
    } finally {
      enCurso.delete(user.id)
    }
  }

  return { convertir, yaConvertida }
}
