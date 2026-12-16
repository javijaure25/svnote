import { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react'
import { usePages, buildTree, findNode, locateNode, isFolderNode } from './usePages'
import { viewToPath, pathToView, pageIdOfView } from '../lib/routes.js'
import { ancestorsOf, canMoveInto, siblingPositions, hiddenByTrash } from '../lib/tree.js'
import { confirmDialog } from '../lib/ui'
import { db } from '../lib/storage'
import { loadCompoundData, saveCompoundData } from '../lib/compoundSync'
import { canonicalSmiles } from '../lib/productIndex'
import { notify, dismissToast } from '../lib/ui'
import { t, setCurrentLang, tr, trf } from '../i18n.js'
import { enqueue } from '../lib/saveQueue'
import { iniciarPresencia } from '../lib/presencia'
import { uuidRegex, isSpecialId } from '../lib/ids'
import { normalizeStatus } from '../lib/status'
import { fragmentKeys, remapFragIndexes, remapFragKeyed, hasMoves } from '../lib/fragTabs.js'

export const AppContext = createContext(null)
const newTabId = () => crypto.randomUUID()
const collectIds = (node, acc = []) => {
  acc.push(node.id)
  node.children?.forEach(c => collectIds(c, acc))
  return acc
}

// Cuenta adjuntos dentro de los datos de una pestaña (todo objeto con dataUrl o relativePath)
const countAttachments = (value) => {
  if (!value || typeof value !== 'object') return 0
  if (Array.isArray(value)) return value.reduce((n, v) => n + countAttachments(v), 0)
  let n = (typeof value.dataUrl === 'string' && value.dataUrl) || value.relativePath ? 1 : 0
  for (const k of Object.keys(value)) if (k !== 'dataUrl') n += countAttachments(value[k])
  return n
}

// Entradas de la Papelera a partir de las filas de pages: solo las páginas con
// deleted_at cuyo antecesor no esté también borrado (las subpáginas van dentro).
function buildTrashEntries(allRows) {
  const byId = Object.fromEntries(allRows.map(r => [r.id, r]))
  const fullTree = buildTree(allRows)
  const ancestorDeleted = (r) => {
    let p = r.parent_id ? byId[r.parent_id] : null
    while (p) {
      if (p.deleted_at) return true
      p = p.parent_id ? byId[p.parent_id] : null
    }
    return false
  }
  return allRows
    .filter(r => r.deleted_at && !ancestorDeleted(r))
    .map(r => ({
      id: r.id,
      title: r.title,
      parentId: r.parent_id || null,
      index: Infinity,
      deletedAt: r.deleted_at,
      node: findNode(fullTree, r.id) || { id: r.id, title: r.title, icon: '📄', children: [] },
    }))
    .sort((a, b) => String(b.deletedAt).localeCompare(String(a.deletedAt)))
}


export function AppProvider({ children, session }) {
  const user = session?.user || null
  const pagesApi = usePages()
  const pagesApiRef = useRef(pagesApi)
  pagesApiRef.current = pagesApi

  // Castellano por defecto (el perfil puede cambiarlo)
  const [lang, setLang] = useState('es')
  const [canvasByPage, setCanvasByPage] = useState({})
  const [canvasSvgByPage, setCanvasSvgByPage] = useState({})
  const [selectedFragByPage, setSelectedFragByPage] = useState({})
  const [tabsByFrag, setTabsByFrag] = useState({})
  const [activeTabByFrag, setActiveTabByFrag] = useState({})
  // Pestaña activa de cada molécula, recordada en localStorage entre sesiones
  const activeTabsKey = user ? `svnote-active-tabs-${user.id}` : null
  const savedActiveTabsRef = useRef(null)
  if (savedActiveTabsRef.current === null) {
    try { savedActiveTabsRef.current = JSON.parse((activeTabsKey && localStorage.getItem(activeTabsKey)) || '{}') }
    catch { savedActiveTabsRef.current = {} }
  }
  const pickActiveTab = (key, tabs) => {
    const saved = savedActiveTabsRef.current?.[key]
    return tabs.some(t => t.id === saved) ? saved : tabs[0].id
  }
  useEffect(() => {
    if (!activeTabsKey || !Object.keys(activeTabByFrag).length) return
    try { localStorage.setItem(activeTabsKey, JSON.stringify({ ...savedActiveTabsRef.current, ...activeTabByFrag })) }
    catch (e) { console.warn('[AppContext] No se pudo guardar la pestaña activa:', e) }
  }, [activeTabByFrag, activeTabsKey])

  // Las últimas 10 páginas abiertas (reacciones y carpetas), en localStorage
  const recentKey = user ? `svnote-recent-${user.id}` : null
  const [recentPageIds, setRecentPageIds] = useState(() => {
    try { return JSON.parse((recentKey && localStorage.getItem(recentKey)) || '[]') } catch { return [] }
  })
  const getRecentPageIds = () => recentPageIds
  // Al abrir una página se pone la primera (estado derivado: se ajusta al pintar, sin efecto)
  const [lastRecent, setLastRecent] = useState(null)
  const currentPageId = pageIdOfView(pagesApi.activeId)
  if (currentPageId && recentKey && currentPageId !== lastRecent) {
    setLastRecent(currentPageId)
    if (recentPageIds[0] !== currentPageId) setRecentPageIds([currentPageId, ...recentPageIds.filter(x => x !== currentPageId)].slice(0, 10))
  }
  useEffect(() => {
    if (!recentKey) return
    try { localStorage.setItem(recentKey, JSON.stringify(recentPageIds)) } catch { /* sin almacenamiento */ }
  }, [recentPageIds, recentKey])

  // ── Cada pantalla tiene su dirección (Atrás/Adelante y recargar) ──
  const [routeReady, setRouteReady] = useState(false)
  const firstRouteRef = useRef(true)
  useEffect(() => {
    if (!routeReady) return
    const path = viewToPath(pagesApi.activeId)
    if (window.location.pathname === path) return
    // La primera vez (al arrancar) se reemplaza; después, cada cambio es un paso del historial
    const fn = firstRouteRef.current ? 'replaceState' : 'pushState'
    firstRouteRef.current = false
    window.history[fn]({ view: pagesApi.activeId }, '', path + window.location.search)
  }, [pagesApi.activeId, routeReady])
  useEffect(() => {
    const onPop = () => {
      const view = pathToView(window.location.pathname, { isFolder: (id) => isFolderNode(findNode(pagesApiRef.current.pages, id)) })
      pagesApiRef.current.setActiveId(view || '__home__')
    }
    // Alt+← / Alt+→: atrás y adelante (también dentro de un campo de texto)
    const onKey = (e) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
      if (e.key === 'ArrowLeft') { e.preventDefault(); window.history.back() }
      else if (e.key === 'ArrowRight') { e.preventDefault(); window.history.forward() }
    }
    window.addEventListener('popstate', onPop)
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('popstate', onPop); window.removeEventListener('keydown', onKey) }
  }, [])

  // La barra lateral despliega las carpetas de la página abierta (venga de Ctrl+K, el Buscador o un enlace)
  useEffect(() => {
    const id = pageIdOfView(pagesApi.activeId)
    if (!id) return
    const chain = ancestorsOf(pagesApi.pages, id)
    if (chain?.length) pagesApi.expandIds(chain.map(n => n.id))
  }, [pagesApi.activeId, pagesApi.pages]) // eslint-disable-line react-hooks/exhaustive-deps

  // Las carpetas abiertas se recuerdan (por usuario)
  const expandedKey = user ? `svnote-expanded-${user.id}` : null
  useEffect(() => {
    if (!expandedKey || !routeReady) return
    try { localStorage.setItem(expandedKey, JSON.stringify([...pagesApi.expanded])) } catch { /* sin almacenamiento */ }
  }, [pagesApi.expanded, expandedKey, routeReady])

  // Papelera: [{ id, title, parentId, index, deletedAt, node }]
  const [trash, setTrash] = useState([])
  // Páginas dañadas (el servidor no pudo leer su archivo): { paginasDir, copias, paginas: [...] }
  const [danadas, setDanadas] = useState(null)
  // Pestañas borradas (deleted_at) por fragmento: se pueden recuperar con sus datos.
  const [deletedTabsByFrag, setDeletedTabsByFrag] = useState({})
  const [dataLoaded, setDataLoaded] = useState(false)

  const [compoundDataCache, setCompoundDataCache] = useState({})

  // Toda escritura pasa por la cola de guardado (lib/saveQueue.js):
  // debounce por clave, 3 reintentos y estado visible en la TopBar.
  // ids: otros ids que viajan en la escritura y también deben ser UUID (p. ej. el padre)
  const persist = (key, fn, delay = 0, ids = []) => enqueue(key, fn, { delay, ids })
  // Cambios parciales acumulados que aún no se han confirmado (para no perder
  // campos si se editan varios seguidos dentro del debounce).
  const invPendingRef = useRef({})
  const compoundPendingRef = useRef({})
  const tabsLoadedRef = useRef(new Set())
  const tabsReadyRef = useRef(new Set())
  const [tabsReadyTick, setTabsReadyTick] = useState(0)

  const getCanvasSvg = (pageId) => canvasSvgByPage[pageId] || ''
  const setCanvasSvg = (pageId, svg) => setCanvasSvgByPage(s => ({ ...s, [pageId]: svg }))

  // ── Carga inicial ──
  useEffect(() => {
    if (!user) return
    ;(async () => {
      try {
        // El proyecto de demo se convierte UNA vez en páginas reales del usuario
        // (en el servidor, que apunta que ya se hizo); antes de leer las páginas
        const { error: demoErr } = await db.rest.post('/demo/convertir', {})
        if (demoErr) console.error('[demo] No se pudo convertir el proyecto de demo:', demoErr)
        const [
          { data: profile },
          { data: allRows, error },
          { data: invRows },
          { data: catRows },
          { data: danadasInfo },
        ] = await Promise.all([
          db.from('profiles').select('batch_prefix, next_batch_number, language').eq('id', user.id).maybeSingle(),
          db.from('pages').select('*').eq('user_id', user.id).order('position', { ascending: true }),
          db.from('lab_inventory').select('*').eq('user_id', user.id),
          db.from('reagent_catalog').select('*').eq('user_id', user.id),
          db.rest?.get ? db.rest.get('/paginas-danadas').catch(() => ({ data: null })) : Promise.resolve({ data: null }),
        ])

        // Las dañadas propias van al árbol (marcadas y sin poder editarse); las de la Papelera, solo al aviso.
        // NO entran en «rows»: nada de lo de abajo (migraciones, estados…) las toca.
        if (danadasInfo?.paginas?.length) setDanadas(danadasInfo)
        const danadasRows = (danadasInfo?.paginas || [])
          .filter(d => d.user_id === user.id && !d.deleted_at)
          .map(d => ({ id: d.id, title: d.title || d.nombreArchivo, parent_id: d.parent_id || null, position: d.position ?? 0,
            is_folder: typeof d.is_folder === 'boolean' ? d.is_folder : undefined, danada: true }))

        // Las páginas en la Papelera (deleted_at) y sus subpáginas no van al árbol.
        const rows = (allRows || []).filter(r => !r.deleted_at)
        if (allRows?.length) {
          allRows.forEach(r => { if (r.batch_id) batchIdsInDbRef.current.add(r.batch_id) })
          setTrash(buildTrashEntries(allRows))
        }

        if (profile) {
          if (profile.batch_prefix) setBatchPrefix(profile.batch_prefix)
          if (profile.next_batch_number) setNextBatchNumber(profile.next_batch_number)
          if (profile.language) setLang(profile.language)
        }

        if (invRows?.length) {
          setLabInventory(invRows.map(r => ({
            id: r.id, name: r.name || '', cas: r.cas || '',
            mw: r.mw != null ? String(r.mw) : '',
            density: r.density != null ? String(r.density) : '',
            totalAmount: r.total_amount != null ? String(r.total_amount) : '',
            currentAmount: r.current_amount != null ? String(r.current_amount) : '',
            unit: r.unit || 'mg', location: r.location || '', notes: r.notes || '',
            smiles: r.smiles || '',
            // Campos del inventario local
            barcode: r.barcode || '', containerSize: r.container_size || '',
            locationId: r.location_id || '', safetySheet: r.safety_sheet || null,
            synonyms: Array.isArray(r.synonyms) ? r.synonyms : [],
          })))
        }

        if (catRows?.length) {
          setReagentCatalog(catRows.map(r => ({
            id: r.id, name: r.name || '', cas: r.cas || '',
            mw: r.mw != null ? String(r.mw) : '',
            density: r.density != null ? String(r.density) : '',
            smiles: r.smiles || '', uses: r.uses || 1
          })))
        }

        if (error) { console.error('loadPages:', error); return }
        // Si mientras cargaba ya se abrió otra pantalla (un clic en la barra lateral, en LABORATORIO,
        // Atrás…), se respeta: la dirección de arranque ya no vale. Hasta aquí activeId es null.
        const yaAbierta = () => !!pagesApiRef.current.activeId
        if (!rows?.length && !danadasRows.length) {
          const v = pathToView(window.location.pathname) || '__home__'
          if (!yaAbierta()) pagesApi.setActiveId(pageIdOfView(v) ? '__home__' : v)
          setRouteReady(true)
          return
        }

        let savedExpanded = null
        try { savedExpanded = JSON.parse(localStorage.getItem(`svnote-expanded-${user.id}`) || 'null') } catch { /* nada */ }
        pagesApi.loadPages([...rows, ...danadasRows], savedExpanded)

        const statusMap = {}, tagsMap = {}, batchMap = {}, basedMap = {}
        rows.forEach(r => {
          if (r.basada_en) basedMap[r.id] = r.basada_en
          if (normalizeStatus(r.status)) statusMap[r.id] = normalizeStatus(r.status)
          if (r.tags?.length) tagsMap[r.id] = r.tags
          if (r.batch_id) batchMap[r.id] = r.batch_id
        })
        setStatusByPage(statusMap)
        setTagsByPage(tagsMap)
        setBatchIdByPage(batchMap)
        setBasedOnByPage(basedMap)

        // One-time migration: root pages that look like reactions → wrap in a project parent
        const rootRows = rows.filter(r => !r.parent_id)
        const needsMigration = rootRows.filter(r => {
          const hasChildren = rows.some(c => c.parent_id === r.id)
          const looksLikeReaction = batchMap[r.id] || (statusMap[r.id] && statusMap[r.id] !== 'draft')
          return typeof r.is_folder !== 'boolean' && !hasChildren && looksLikeReaction
        })

        for (const page of needsMigration) {
          const projectId = crypto.randomUUID()
          await db.from('pages').insert({
            id: projectId,
            user_id: user.id,
            parent_id: null,
            title: page.title,
            position: page.position ?? Date.now(),
            is_folder: true,
          })
          await db.from('pages').update({
            parent_id: projectId,
            position: 0,
          }).eq('id', page.id).eq('user_id', user.id)
        }

        if (needsMigration.length > 0) {
          const { data: refreshed } = await db
            .from('pages').select('*')
            .eq('user_id', user.id)
            .order('position', { ascending: true })
          if (refreshed?.length) pagesApi.loadPages([...refreshed.filter(r => !r.deleted_at), ...danadasRows])
        }

        // Se arranca en la pantalla de la dirección (/pagina/<id>…) o en Inicio
        const firstPage = rows[0]
        if (firstPage) setSelectedFragByPage({ [firstPage.id]: -1 })
        const byRow = new Map(rows.map(r => [r.id, r]))
        const rowIsFolder = (id) => { const r = byRow.get(id); return !!r && (r.is_folder === true || (r.is_folder === undefined && rows.some(c => c.parent_id === id))) }
        let startView = pathToView(window.location.pathname, { isFolder: rowIsFolder }) || '__home__'
        const startPage = pageIdOfView(startView)
        if (startPage && !byRow.has(startPage)) startView = '__home__'      // ya no existe (o está en la papelera)
        if (startView.startsWith('__spectrum__::')) startView = '__spectra__' // Ya no hay visor: a la lista
        if (!yaAbierta()) pagesApi.setActiveId(startView)

        setDataLoaded(true)
        setRouteReady(true)
      } catch (e) { console.error('loadInit exception:', e) }
    })()
  }, [user?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Carga canvas al cambiar de página ──
  useEffect(() => {
    const activeId = pagesApi.activeId
    if (!activeId || !user) return
    if (!uuidRegex.test(activeId)) return
    if (canvasByPage[activeId] !== undefined) return
    ;(async () => {
      try {
        const { data, error } = await db
          .from('canvases')
          .select('molfile, ketcher_svg')
          .eq('page_id', activeId)
          .eq('user_id', user.id)
          .maybeSingle()
        if (error) { console.error('loadCanvas:', error); return }
        setCanvasByPage(s => ({ ...s, [activeId]: data?.molfile ?? '' }))
        if (data?.ketcher_svg) setCanvasSvgByPage(s => ({ ...s, [activeId]: data.ketcher_svg }))
      } catch (e) { console.error('loadCanvas exception:', e) }
    })()
  }, [pagesApi.activeId, user?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // Carga las pestañas de una página (una vez). La usan la precarga y ensureTabsLoaded.
  const loadTabsOf = (pageId) => {
    const page = { id: pageId }
    if (!user || !uuidRegex.test(pageId)) return
    if (tabsLoadedRef.current.has(page.id)) return
    tabsLoadedRef.current.add(page.id)
    const markReady = () => { tabsReadyRef.current.add(page.id); setTabsReadyTick(t => t + 1) }
    ;(async () => {
      try {
        const { data, error } = await db.from('tabs_data').select('*')
          .eq('page_id', page.id).eq('user_id', user.id).order('tab_order', { ascending: true })
        if (error) { markReady(); return }
        if (!data?.length) { markReady(); return }
        const fragMap = {}, activeMap = {}, deletedMap = {}
        data.forEach(row => {
          const key = `${page.id}::${row.frag_idx}`
          if (!fragMap[key]) fragMap[key] = []
          if (row.deleted_at) { (deletedMap[key] ||= []).push({ id: row.id, type: row.tab_type, data: row.data ?? {} }); return }
          fragMap[key].push({ id: row.id, type: row.tab_type, data: row.data ?? {} })
        })
        Object.entries(fragMap).forEach(([key, tabs]) => { if (tabs.length > 0) activeMap[key] = pickActiveTab(key, tabs) })
        setTabsByFrag(s => {
          const merged = { ...s }
          Object.entries(fragMap).forEach(([key, tabs]) => { if (tabs.length > 0) merged[key] = tabs })
          return merged
        })
        setActiveTabByFrag(s => {
          const merged = { ...s }
          Object.entries(activeMap).forEach(([key, id]) => { merged[key] = id })
          return merged
        })
        setDeletedTabsByFrag(s => ({ ...s, ...deletedMap }))
        markReady()
      } catch { markReady() }
    })()
  }
  // Para que la Optimización vea las ejecuciones de reacciones que no se han abierto
  const ensureTabsLoaded = (pageIds) => { (pageIds || []).forEach(id => loadTabsOf(id)) }

  // ── Pre-carga todos los canvas y tabs cuando el inventario está activo ──
  // (o cuando alguien lo pide con preloadAllPages(), p. ej. el selector de Optimización)
  const [preloadAll, setPreloadAll] = useState(false)
  const preloadAllPages = useCallback(() => setPreloadAll(true), [])
  useEffect(() => {
    if (pagesApi.activeId !== '__inventory__' && !preloadAll) return
    if (!user) return

    function flatAll(nodes, acc = []) {
      for (const n of nodes) { acc.push(n); if (n.children?.length) flatAll(n.children, acc) }
      return acc
    }
    const uuids = flatAll(pagesApi.pages).filter(p => uuidRegex.test(p.id))

    uuids.forEach(page => {
      if (canvasByPage[page.id] !== undefined) return
      ;(async () => {
        try {
          const { data } = await db.from('canvases').select('molfile, ketcher_svg')
            .eq('page_id', page.id).eq('user_id', user.id).maybeSingle()
          setCanvasByPage(s => ({ ...s, [page.id]: data?.molfile ?? '' }))
          if (data?.ketcher_svg) setCanvasSvgByPage(s => ({ ...s, [page.id]: data.ketcher_svg }))
        } catch (e) { console.error('[AppContext] Error cargando el canvas de la página:', e) }
      })()
    })

    uuids.forEach(page => loadTabsOf(page.id))
  }, [pagesApi.activeId, pagesApi.pages.length, user?.id, preloadAll]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Carga tabs al cambiar de página ──
  useEffect(() => {
    const pageId = pagesApi.activeId
    if (!pageId || !user) return
    if (!uuidRegex.test(pageId)) return
    if (tabsLoadedRef.current.has(pageId)) return
    tabsLoadedRef.current.add(pageId)

    const markReady = () => {
      tabsReadyRef.current.add(pageId)
      setTabsReadyTick(t => t + 1)
    }

    ;(async () => {
      try {
        const { data, error } = await db
          .from('tabs_data')
          .select('*')
          .eq('page_id', pageId)
          .eq('user_id', user.id)
          .order('tab_order', { ascending: true })

        if (error) { console.error('loadTabs:', error); markReady(); return }
        if (!data?.length) { markReady(); return }

        const fragMap = {}, activeMap = {}, deletedMap = {}
        data.forEach(row => {
          const key = `${pageId}::${row.frag_idx}`
          if (!fragMap[key]) fragMap[key] = []
          if (row.deleted_at) { (deletedMap[key] ||= []).push({ id: row.id, type: row.tab_type, data: row.data ?? {} }); return }
            fragMap[key].push({ id: row.id, type: row.tab_type, data: row.data ?? {} })
        })
        Object.entries(fragMap).forEach(([key, tabs]) => {
          if (tabs.length > 0) activeMap[key] = pickActiveTab(key, tabs)
        })
        setTabsByFrag(s => {
          const merged = { ...s }
          Object.entries(fragMap).forEach(([key, tabs]) => {
            if (tabs.length > 0) merged[key] = tabs
          })
          return merged
        })
        setActiveTabByFrag(s => {
          const merged = { ...s }
          Object.entries(activeMap).forEach(([key, id]) => { merged[key] = id })
          return merged
        })
        setDeletedTabsByFrag(s => ({ ...s, ...deletedMap }))
        markReady()
      } catch (e) { console.error('loadTabs exception:', e); markReady() }
    })()
  }, [pagesApi.activeId, user?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Inventario del lab ──
  const [labInventory, setLabInventory] = useState([])
  const toNum = v => { const n = parseFloat(v); return Number.isFinite(n) ? n : null }

  // Campos del inventario además de los básicos
  const localInvFields = (it) => ({
    barcode: it.barcode || null, container_size: it.containerSize || null,
    location_id: it.locationId || null, safety_sheet: it.safetySheet || null,
    synonyms: Array.isArray(it.synonyms) ? it.synonyms : [], smiles: it.smiles || null,
  })

  const addInventoryItem = useCallback((item) => {
    const newItem = {
      id: crypto.randomUUID(), name: '', cas: '', mw: '', density: '',
      totalAmount: '', currentAmount: '', unit: 'mg', location: '', notes: '',
      smiles: '', barcode: '', containerSize: '', locationId: '', safetySheet: null, synonyms: [],
      ...item
    }
    setLabInventory(s => [...s, newItem])
    if (user) {
      persist(`inv:${newItem.id}:insert`, () => db.from('lab_inventory').insert({
        id: newItem.id, user_id: user.id,
        name: newItem.name, cas: newItem.cas || null,
        mw: toNum(newItem.mw), density: toNum(newItem.density),
        total_amount: toNum(newItem.totalAmount),
        current_amount: toNum(newItem.currentAmount),
        unit: newItem.unit, location: newItem.location || null, notes: newItem.notes || null,
        ...localInvFields(newItem),
      }))
    }
    return newItem.id
  }, [user])

  const updateInventoryItem = useCallback((id, patch) => {
    setLabInventory(s => s.map(it => it.id === id ? { ...it, ...patch } : it))
    if (user) {
      {
        const dbPatch = {}
        if ('name' in patch) dbPatch.name = patch.name
        if ('cas' in patch) dbPatch.cas = patch.cas || null
        if ('mw' in patch) dbPatch.mw = toNum(patch.mw)
        if ('density' in patch) dbPatch.density = toNum(patch.density)
        if ('totalAmount' in patch) dbPatch.total_amount = toNum(patch.totalAmount)
        if ('currentAmount' in patch) dbPatch.current_amount = toNum(patch.currentAmount)
        if ('unit' in patch) dbPatch.unit = patch.unit
        if ('location' in patch) dbPatch.location = patch.location || null
        if ('notes' in patch) dbPatch.notes = patch.notes || null
        if ('barcode' in patch) dbPatch.barcode = patch.barcode || null
        if ('containerSize' in patch) dbPatch.container_size = patch.containerSize || null
        if ('locationId' in patch) dbPatch.location_id = patch.locationId || null
        if ('safetySheet' in patch) dbPatch.safety_sheet = patch.safetySheet || null
        if ('synonyms' in patch) dbPatch.synonyms = Array.isArray(patch.synonyms) ? patch.synonyms : []
        if ('smiles' in patch) dbPatch.smiles = patch.smiles || null
        if (Object.keys(dbPatch).length) {
          invPendingRef.current[id] = { ...(invPendingRef.current[id] || {}), ...dbPatch }
          persist(`inv:${id}:update`, () => {
            const acc = invPendingRef.current[id]
            if (!acc) return null
            return db.from('lab_inventory').update(acc).eq('id', id).eq('user_id', user.id)
              .then(res => { if (!res.error && invPendingRef.current[id] === acc) delete invPendingRef.current[id]; return res })
          }, 1000)
        }
      }
    }
  }, [user])

  const removeInventoryItem = useCallback((id) => {
    setLabInventory(s => s.filter(it => it.id !== id))
    if (user) {
      persist(`inv:${id}:delete`, () => db.from('lab_inventory').delete().eq('id', id).eq('user_id', user.id))
    }
  }, [user])

  const consumeFromInventory = useCallback((cas, amount) => {
    setLabInventory(s => {
      const idx = s.findIndex(it => it.cas && it.cas.trim() === cas?.trim())
      if (idx < 0) return s
      const item = s[idx]
      const curr = parseFloat(item.currentAmount)
      const consume = parseFloat(amount)
      if (!Number.isFinite(curr) || !Number.isFinite(consume)) return s
      const next = curr - consume
      const newAmount = String(Math.max(0, next))
      const total = parseFloat(item.totalAmount)
      if (next <= 0) notify(next < 0 ? trf('«{name}» is out of stock (only {qty} {unit} were left).', { name: item.name, qty: curr, unit: item.unit }) : trf('«{name}» is out of stock.', { name: item.name }), { type: 'warning' })
      else if (Number.isFinite(total) && total > 0 && next / total < 0.1) notify(trf("Low stock of «{name}»: {qty} {unit} left.", { name: item.name, qty: newAmount, unit: item.unit }), { type: 'warning' })
      const updated = [...s]
      updated[idx] = { ...item, currentAmount: newAmount }
      if (user) {
        persist(`inv:${item.id}:amount`, () => db.from('lab_inventory').update({ current_amount: toNum(newAmount) })
          .eq('id', item.id).eq('user_id', user.id))
      }
      return updated
    })
  }, [user])

  // ── Catálogo de reactivos ──
  const [reagentCatalog, setReagentCatalog] = useState([])

  // Copia síncrona del catálogo: varias llamadas seguidas en el mismo instante
  // (p. ej. al guardar una tabla con muchos reactivos) ven ya las anteriores.
  const catalogRef = useRef([])
  useEffect(() => { catalogRef.current = reagentCatalog }, [reagentCatalog])

  // Antes la escritura se hacía DENTRO del actualizador de setState: en StrictMode
  // React lo ejecuta dos veces, con dos UUID distintos → dos inserts del mismo CAS
  // → 409. Ahora se calcula fuera y se guarda con upsert sobre (user_id, cas).
  const addToReagentCatalog = useCallback((reagent) => {
    const { name, cas, mw, density, smiles } = reagent
    const casKey = (cas || '').trim()
    if (!name && !casKey) return
    const list = catalogRef.current
    const idx = list.findIndex(r =>
      (casKey && r.cas && r.cas.trim() === casKey) ||
      (!casKey && r.name && r.name.toLowerCase() === name?.toLowerCase())
    )
    const prev = idx >= 0 ? list[idx] : null
    const item = prev
      ? { ...prev, uses: (prev.uses || 0) + 1, mw: mw || prev.mw, density: density || prev.density, smiles: smiles || prev.smiles }
      : { id: crypto.randomUUID(), name: name || '', cas: casKey, mw: mw || '', density: density || '', smiles: smiles || '', uses: 1 }
    const next = prev ? list.map((r, i) => (i === idx ? item : r)) : [...list, item]
    catalogRef.current = next
    setReagentCatalog(next)
    if (!user) return

    const row = {
      id: item.id, user_id: user.id, name: item.name, cas: casKey || null,
      mw: toNum(item.mw), density: toNum(item.density), smiles: item.smiles || null, uses: item.uses,
    }
    if (casKey) {
      // Si ya existe ese CAS para el usuario, se actualiza (uses = el contador local + 1)
      persist(`cat:${item.id}:upsert`, () => db.from('reagent_catalog')
        .upsert(row, { onConflict: 'user_id,cas' }))
    } else if (prev) {
      persist(`cat:${item.id}:update`, () => db.from('reagent_catalog')
        .update({ uses: row.uses, mw: row.mw, density: row.density, smiles: row.smiles })
        .eq('id', item.id).eq('user_id', user.id))
    } else {
      persist(`cat:${item.id}:insert`, () => db.from('reagent_catalog').insert(row))
    }
  }, [user])

  const removeFromReagentCatalog = useCallback((cas, name) => {
    setReagentCatalog(list => {
      const item = list.find(r => cas ? r.cas === cas : r.name === name)
      if (item && user) {
        persist(`cat:${item.id}:delete`, () => db.from('reagent_catalog').delete().eq('id', item.id).eq('user_id', user.id))
      }
      return list.filter(r => !(cas ? r.cas === cas : r.name === name))
    })
  }, [user])

  const getReagentCatalog = useCallback(() =>
    [...reagentCatalog].sort((a, b) => b.uses - a.uses)
  , [reagentCatalog])

  // ── Estado del experimento ──
  const [statusByPage, setStatusByPage] = useState({})

  const setPageStatus = useCallback((pageId, value) => {
    // Solo se guarda el código, nunca el texto
    const status = normalizeStatus(value) || 'draft'
    setStatusByPage(s => ({ ...s, [pageId]: status }))
    if (user) {
      persist(`page:${pageId}:status`, () => db.from('pages').update({ status }).eq('id', pageId).eq('user_id', user.id))
    }
  }, [user])

  // Siempre el código (draft, in-progress, complete, failed), aunque venga un texto antiguo
  const getPageStatus = useCallback((pageId) =>
    normalizeStatus(statusByPage[pageId]) || 'draft'
  , [statusByPage])

  // ── Batch IDs ──
  const [batchPrefix, setBatchPrefix] = useState('SV')
  // next_batch_number del perfil (1 si no hay): solo sirve de mínimo
  const [nextBatchNumber, setNextBatchNumber] = useState(1)
  const [batchIdByPage, setBatchIdByPage] = useState({})
  // Todos los batch ID del usuario (también los de páginas en la Papelera)
  const batchIdsInDbRef = useRef(new Set())

  const batchNumber = (batchId, prefix) => {
    const s = String(batchId || '').trim()
    const head = `${prefix}-`
    if (s.slice(0, head.length).toUpperCase() !== head.toUpperCase()) return null
    const rest = s.slice(head.length)
    return /^\d+$/.test(rest) ? parseInt(rest, 10) : null
  }

  const nextBatchRef = useRef(1)
  const assignBatchId = useCallback((pageId, prefix) => {
    if (batchIdByPage[pageId]) return
    const effectivePrefix = (prefix ?? batchPrefix) || 'SV'
    // Siguiente = máximo existente con ese prefijo + 1, contando también las
    // páginas de la Papelera. Nunca por debajo del
    // next_batch_number del perfil (por si se borraron páginas para siempre).
    let maxNum = 0
    const consider = (b) => { const n = batchNumber(b, effectivePrefix); if (n !== null) maxNum = Math.max(maxNum, n) }
    Object.values(batchIdByPage).forEach(consider)
    batchIdsInDbRef.current.forEach(consider)
    const n = Math.max(maxNum + 1, Number(nextBatchNumber) || 1, nextBatchRef.current)
    const batchId = `${effectivePrefix}-${String(n).padStart(3, '0')}`
    const nextNum = n + 1
    nextBatchRef.current = nextNum
    batchIdsInDbRef.current.add(batchId)
    setBatchIdByPage(s => ({ ...s, [pageId]: batchId }))
    setNextBatchNumber(nextNum)
    if (user) {
      persist(`page:${pageId}:batch`, () => db.from('pages').update({ batch_id: batchId }).eq('id', pageId).eq('user_id', user.id))
      persist('profile:next_batch_number', () => db.from('profiles')
        .upsert({ id: user.id, next_batch_number: nextNum }, { onConflict: 'id' }))
    }
  }, [user, batchPrefix, nextBatchNumber, batchIdByPage])

  const setBatchId = useCallback((pageId, id) => {
    setBatchIdByPage(s => ({ ...s, [pageId]: id }))
    if (user) {
      persist(`page:${pageId}:batch`, () => db.from('pages').update({ batch_id: id }).eq('id', pageId).eq('user_id', user.id))
    }
  }, [user])

  // Batch para una ejecución nueva («Repetir reacción»): siguiente número del
  // contador del perfil (prefijo de Ajustes). Nunca repite: cuenta los batch de
  // las páginas, los ya entregados y el next_batch_number guardado.
  // En modo local lo da el SERVIDOR (/api/batch/siguiente), con el prefijo de quien
  // la crea y sin repetir en todo el laboratorio. Si no responde, se calcula aquí.
  const takeRunBatch = useCallback(async (pageId, used = []) => {
    const { data, error } = await db.rest.post('/batch/siguiente', {})
    if (!error && data?.batch) {
      batchIdsInDbRef.current.add(data.batch)
      const nextNum = Number(data.next_batch_number) || 0
      if (nextNum) { nextBatchRef.current = Math.max(nextBatchRef.current, nextNum); setNextBatchNumber(nextNum) }
      return data.batch
    }
    console.warn('[batch] el servidor no dio el siguiente batch; se calcula aquí:', error)
    const effectivePrefix = batchPrefix || 'SV'
    let maxNum = 0
    const consider = (b) => { const n = batchNumber(b, effectivePrefix); if (n !== null) maxNum = Math.max(maxNum, n) }
    Object.values(batchIdByPage).forEach(consider)
    batchIdsInDbRef.current.forEach(consider)
    used.forEach(consider)
    const n = Math.max(maxNum + 1, Number(nextBatchNumber) || 1, nextBatchRef.current)
    const batchId = `${effectivePrefix}-${String(n).padStart(3, '0')}`
    const nextNum = n + 1
    nextBatchRef.current = nextNum
    batchIdsInDbRef.current.add(batchId)
    setNextBatchNumber(nextNum)
    if (user) {
      persist('profile:next_batch_number', () => db.from('profiles')
        .upsert({ id: user.id, next_batch_number: nextNum }, { onConflict: 'id' }))
    }
    return batchId
  }, [user, batchPrefix, nextBatchNumber, batchIdByPage])

  const getBatchId = useCallback((pageId) =>
    batchIdByPage[pageId] || null
  , [batchIdByPage])

  // ── Snippets ──
  // Se guardan en profiles.snippets (jsonb). Si la columna no existe (migración
  // 001 sin ejecutar) se usan solo en localStorage. En los dos casos se deja
  // también copia en localStorage como respaldo.
  const [userSnippets, setUserSnippets] = useState([])
  const snippetsLocalKey = user ? `svnote-snippets-${user.id}` : null

  useEffect(() => {
    if (!user) return
    let local = []
    try { local = JSON.parse(localStorage.getItem(`svnote-snippets-${user.id}`) || '[]') } catch (e) { console.warn('[snippets] localStorage ilegible:', e) }
    ;(async () => {
      const { data, error } = await db.from('profiles').select('*').eq('id', user.id).maybeSingle()
      if (error) {
        if (error) console.error('[snippets] Error cargando:', error)
        setUserSnippets(Array.isArray(local) ? local : [])
        return
      }
      const remote = Array.isArray(data?.snippets) ? data.snippets : []
      setUserSnippets(remote.length ? remote : (Array.isArray(local) ? local : []))
    })()
  }, [user?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // Estado del guardado de snippets (se muestra en Ajustes y en «Mis snippets»):
  // { status: 'idle' | 'saving' | 'saved' | 'local' | 'error', message }
  const [snippetsSync, setSnippetsSync] = useState({ status: 'idle', message: '' })

  const saveSnippets = (next) => {
    if (!user) return
    let localOk = true
    try { localStorage.setItem(snippetsLocalKey, JSON.stringify(next)) } catch (e) {
      localOk = false
      console.warn('[snippets] No se pudo guardar en localStorage:', e)
    }
    if (!uuidRegex.test(user.id)) { // usuario sin id de servidor: solo en este navegador
      setSnippetsSync(localOk ? { status: 'local', message: tr("Saved only in this browser.") } : { status: 'error', message: tr("The snippets could not be saved.") })
      return
    }
    setSnippetsSync({ status: 'saving', message: '' })
    persist('profile:snippets', async () => {
      const res = await db.from('profiles').update({ snippets: next }).eq('id', user.id)
      if (res.error) {
        setSnippetsSync({ status: 'error', message: trf("Could not save: {error}{extra}", { error: res.error.message, extra: localOk ? ` (${tr('there is a copy in this browser')})` : '' }) })
      } else {
        setSnippetsSync({ status: 'saved', message: '' })
      }
      return res
    }, 800)
  }

  const addUserSnippet = (name, text) => {
    setUserSnippets(s => {
      const next = [...s, { id: `snip-${crypto.randomUUID()}`, name: name.trim(), text }]
      saveSnippets(next)
      return next
    })
  }

  const updateUserSnippet = (id, patch) => {
    setUserSnippets(s => {
      const next = s.map(sn => sn.id === id ? { ...sn, ...patch } : sn)
      saveSnippets(next)
      return next
    })
  }

  const removeUserSnippet = (id) => {
    setUserSnippets(s => {
      const next = s.filter(sn => sn.id !== id)
      saveSnippets(next)
      return next
    })
  }

  // ── Tags ──
  const [tagsByPage, setTagsByPage] = useState({})

  const addTag = useCallback((pageId, tag) => {
    const t = tag.trim().toLowerCase()
    if (!t) return
    setTagsByPage(s => {
      const current = s[pageId] || []
      if (current.includes(t)) return s
      const next = [...current, t]
      if (user) persist(`page:${pageId}:tags`, () => db.from('pages').update({ tags: next }).eq('id', pageId).eq('user_id', user.id))
      return { ...s, [pageId]: next }
    })
  }, [user])

  const removeTag = useCallback((pageId, tag) => {
    setTagsByPage(s => {
      const next = (s[pageId] || []).filter(t => t !== tag)
      if (user) persist(`page:${pageId}:tags`, () => db.from('pages').update({ tags: next }).eq('id', pageId).eq('user_id', user.id))
      return { ...s, [pageId]: next }
    })
  }, [user])

  const getPageTags = useCallback((pageId) => tagsByPage[pageId] || [], [tagsByPage])

  const getAllTags = useCallback(() => {
    const freq = {}
    Object.values(tagsByPage).forEach(tags => tags.forEach(t => { freq[t] = (freq[t] || 0) + 1 }))
    return Object.entries(freq).map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count)
  }, [tagsByPage])

  const deleteAllData = useCallback(async () => {
    if (!user) return
    await Promise.all([
      db.from('tabs_data').delete().eq('user_id', user.id),
      db.from('canvases').delete().eq('user_id', user.id),
      db.from('pages').delete().eq('user_id', user.id),
      db.from('lab_inventory').delete().eq('user_id', user.id),
      db.from('reagent_catalog').delete().eq('user_id', user.id),
    ])
    setCanvasByPage({})
    setTabsByFrag({})
    setActiveTabByFrag({})
    setStatusByPage({})
    setBatchIdByPage({})
    setTagsByPage({})
    setLabInventory([])
    setReagentCatalog([])
    pagesApi.loadPages([])
  }, [user, pagesApi])

  const isTabsReady = useCallback((pageId) => {
    if (!uuidRegex.test(pageId)) return true
    return tabsReadyRef.current.has(pageId)
  }, [tabsReadyTick]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Export / Import proyecto ──
  const exportProject = useCallback(() => ({
    version: '1.0',
    exportedAt: new Date().toISOString(),
    pages: pagesApi.pages,
    canvases: canvasByPage,
    tabs: tabsByFrag,
    activeTabByFrag,
    status: statusByPage,
    batches: batchIdByPage,
    tags: tagsByPage,
    inventory: labInventory,
    catalog: reagentCatalog,
  }), [pagesApi.pages, canvasByPage, tabsByFrag, activeTabByFrag, statusByPage, batchIdByPage, tagsByPage, labInventory, reagentCatalog])

  function flattenPageTree(nodes, parentId = null, result = []) {
    nodes.forEach((p, i) => {
      result.push({ id: p.id, title: p.title, parent_id: parentId, position: i })
      if (p.children?.length) flattenPageTree(p.children, p.id, result)
    })
    return result
  }

  const importProject = useCallback((data) => {
    if (!data?.version) { notify(tr("Invalid .svn file"), { type: 'error' }); return }
    if (data.pages) pagesApi.loadPages(flattenPageTree(data.pages))
    if (data.canvases) setCanvasByPage(data.canvases)
    if (data.tabs) setTabsByFrag(data.tabs)
    if (data.activeTabByFrag) setActiveTabByFrag(data.activeTabByFrag)
    // Un .svn antiguo puede traer el estado como texto: se pasa al código
    if (data.status) setStatusByPage(Object.fromEntries(Object.entries(data.status).map(([id, v]) => [id, normalizeStatus(v)]).filter(([, v]) => v)))
    if (data.batches) setBatchIdByPage(data.batches)
    if (data.tags) setTagsByPage(data.tags)
    if (data.inventory) setLabInventory(data.inventory)
    if (data.catalog) setReagentCatalog(data.catalog)
  }, [pagesApi]) // eslint-disable-line react-hooks/exhaustive-deps

  // Latido de esta pestaña (el servidor sabe si queda alguna abierta y quién)
  useEffect(() => { if (user) return iniciarPresencia() }, [user])

  // ── Auth ──
  const signOut = useCallback(() => db.auth.signOut(), [])

  // ── Pages sync ──
  // Padre válido para una página nueva. Si la pestaña activa es una pantalla especial
  // (__molecule_finder__, __inventory__, __spectrum__::…, __home__…), nunca se usa
  // ese id: __project__::X → dentro del proyecto X; el resto → en la raíz.
  const resolveParentId = (parentId) => {
    if (parentId == null) return null
    if (parentId.startsWith('__project__::')) {
      const pid = parentId.slice('__project__::'.length)
      return findNode(pagesApi.pages, pid) ? pid : null
    }
    if (isSpecialId(parentId)) return null
    return findNode(pagesApi.pages, parentId) ? parentId : null
  }

  // { folder: true } crea una carpeta (is_folder), que se abre con la vista de Proyecto
  const addPage = (requestedParentId = null, { folder = false } = {}) => {
    const parentId = resolveParentId(requestedParentId)
    const title = folder ? tr("New folder") : tr("Untitled")
    const id = pagesApi.addPage(parentId, null, { folder, title })
    if (user) {
      const position = Date.now()
      persist(`page:${id}:insert`, () => db.from('pages')
        .insert({
          id,
          user_id: user.id,
          parent_id: parentId ?? null,
          title,
          position,
          is_folder: folder,
        }), 0, [parentId])
    }
    if (folder) {
      const tabId = `__project__::${id}`
      pagesApi.setActiveId(tabId)
    }
    return id
  }
  const addFolder = (requestedParentId = null) => addPage(requestedParentId, { folder: true })

  const renamePage = (id, title) => {
    pagesApi.renamePage(id, title)
    if (user) {
      persist(`page:${id}:title`, () => db.from('pages').update({ title }).eq('id', id).eq('user_id', user.id))
    }
  }

  const setPageDeletedAt = (id, value) => {
    if (!user || !uuidRegex.test(id)) return
    persist(`page:${id}:deleted`, () => db.from('pages').update({ deleted_at: value }).eq('id', id).eq('user_id', user.id))
  }

  const deleteRowsForPages = (key, ids) => {
    const dbIds = ids.filter(i => uuidRegex.test(i))
    if (!user || !dbIds.length) return
    persist(key, async () => {
      for (const table of ['tabs_data', 'canvases']) {
        const r = await db.from(table).delete().in('page_id', dbIds).eq('user_id', user.id)
        if (r.error) return r
      }
      return db.from('pages').delete().in('id', dbIds).eq('user_id', user.id)
    })
  }

  // Restaura una página de la Papelera. entryObj: la entrada tal como estaba
  // (lo usa «Deshacer», que se ejecuta con un estado anterior).
  const trashToasts = useRef(new Map()) // id de página → aviso «movido a la Papelera / Deshacer»
  const restorePage = (id, entryObj = null) => {
    const entry = entryObj || trash.find(e => e.id === id)
    if (!entry) return
    // Se quita el aviso «movido a la Papelera / Deshacer» y se avisa «Restaurado»
    if (trashToasts.current.has(id)) { dismissToast(trashToasts.current.get(id)); trashToasts.current.delete(id) }
    notify(trf('«{name}» has been restored', { name: entry.title || tr('Untitled') }), { type: 'success' })
    // Vuelve con todo lo que tenía dentro (misma estructura). Si su carpeta ya no existe, a la raíz.
    const parentOk = entry.parentId && findNode(pagesApi.pages, entry.parentId)
    pagesApi.restoreNode(entry.node, parentOk ? entry.parentId : null, entry.index)
    setTrash(t => t.filter(e => e.id !== id))
    setPageDeletedAt(id, null)
    if (entry.parentId && !parentOk && user) {
      persist(`page:${id}:move`, () => db.from('pages').update({ parent_id: null }).eq('id', id).eq('user_id', user.id))
    }
  }

  const deletePage = (id) => {
    const loc = locateNode(pagesApi.pages, id)
    if (!loc) return
    const ids = collectIds(loc.node)
    const entry = {
      id, title: loc.node.title, parentId: loc.parentId, index: loc.index,
      deletedAt: new Date().toISOString(), node: loc.node,
    }
    pagesApi.deletePage(id)
    setTrash(t => [entry, ...t.filter(e => e.id !== id)])

    // Cerrar las pestañas superiores de esas páginas
    const isGone = (tabId) => ids.includes(tabId) || ids.some(i => tabId === `__project__::${i}`)
    if (isGone(pagesApi.activeId)) pagesApi.setActiveId(loc.parentId ? `__project__::${loc.parentId}` : '__home__')

    setPageDeletedAt(id, entry.deletedAt)
    trashToasts.current.set(id, notify(trf("«{name}» has been moved to the Trash", { name: entry.title || tr("Untitled") }), {
      undo: () => restorePage(id, entry),
    }))
  }

  // Diálogo de confirmación con lo que se va con la página.
  const requestDeletePage = async (id) => {
    const loc = locateNode(pagesApi.pages, id)
    if (!loc) return
    const ids = collectIds(loc.node)
    const subpages = ids.length - 1

    let tabCount = null
    const dbIds = ids.filter(i => uuidRegex.test(i))
    if (user && dbIds.length) {
      const { count, error } = await db.from('tabs_data')
        .select('id', { count: 'exact', head: true })
        .in('page_id', dbIds).eq('user_id', user.id)
      if (!error) tabCount = count
    }
    let attachments = 0, localTabs = 0
    Object.entries(tabsByFrag).forEach(([key, tabs]) => {
      if (!ids.includes(key.split('::')[0])) return
      localTabs += tabs.length
      tabs.forEach(t => { attachments += countAttachments(t.data) })
    })
    if (tabCount == null) tabCount = localTabs
    const allLoaded = dbIds.every(i => tabsLoadedRef.current.has(i))

    const ok = await confirmDialog({
      title: tr("Move to the Trash"),
      message: trf("«{name}» will be moved to the Trash with all its content. You can restore it from there.", { name: loc.node.title || tr("Untitled") }),
      details: [
        trf("{n} subpage(s)", { n: subpages, s: subpages === 1 ? '' : 's' }),
        trf("{n} tab(s)", { n: tabCount, s: tabCount === 1 ? '' : 's' }),
        allLoaded
          ? trf(attachments === 1 ? '{n} attachment' : '{n} attachments', { n: attachments })
          : trf("At least {n} attachment(s) (only the pages opened in this session are counted)", { n: attachments, s: attachments === 1 ? '' : 's' }),
      ],
      confirmLabel: tr("Move to the Trash"),
      danger: true,
    })
    if (ok) deletePage(id)
  }

  // Borra para siempre una página de la Papelera (y sus subpáginas, canvas y pestañas).
  const purgePage = async (id) => {
    const entry = trash.find(e => e.id === id)
    if (!entry) return
    const ok = await confirmDialog({
      title: tr("Delete forever"),
      message: trf("«{name}» and all its content will be deleted permanently. This cannot be undone.", { name: entry.title || tr("Untitled") }),
      confirmLabel: tr("Delete forever"),
      danger: true,
    })
    if (!ok) return
    setTrash(t => t.filter(e => e.id !== id))
    deleteRowsForPages(`page:${id}:purge`, collectIds(entry.node))
  }

  // Pestañas de tipo Tareas de todas las páginas (para Inicio). Los datos de
  // tareas son pequeños, así que se piden directamente; si una pestaña está
  // cargada en memoria se usa esa versión (puede tener cambios sin enviar).
  const fetchTaskTabs = async () => {
    const byId = {}
    if (user) {
      const { data, error } = await db.from('tabs_data').select('*')
        .eq('user_id', user.id).eq('tab_type', 'tasks')
      if (error) {
        console.error('[AppContext] Error cargando tareas:', error)
        throw error
      }
      ;(data || []).filter(r => !r.deleted_at).forEach(r => {
        byId[r.id] = { tabId: r.id, pageId: r.page_id, fragIdx: r.frag_idx, data: r.data || {} }
      })
    }
    Object.entries(tabsByFrag).forEach(([key, tabs]) => {
      const [pageId, frag] = key.split('::')
      tabs.filter(t => t.type === 'tasks').forEach(t => {
        byId[t.id] = { tabId: t.id, pageId, fragIdx: Number(frag), data: t.data || {} }
      })
    })
    return Object.values(byId)
  }

  const openSpecial = (tabId) => {
    pagesApi.setActiveId(tabId)
  }
  const openHome = () => openSpecial('__home__')
  const openSpectraList = () => openSpecial('__spectra__')

  const openTrash = useCallback(() => {
    pagesApi.setActiveId('__trash__')
  }, [pagesApi])

  const fragKey = (pageId, idx) => `${pageId}::${idx}`

  const openPage = useCallback((id) => {
    // Una carpeta se abre con la vista de Proyecto, nunca como reacción
    const node = findNode(pagesApi.pages, id)
    const tabId = isFolderNode(node) ? `__project__::${id}` : id
    pagesApi.setActiveId(tabId)
  }, [pagesApi])

  const openInventory = useCallback(() => {
    pagesApi.setActiveId('__inventory__')
  }, [pagesApi])

  const openProject = useCallback((pageId) => {
    const tabId = `__project__::${pageId}`
    pagesApi.setActiveId(tabId)
  }, [pagesApi])

  // ── Laboratorio compartido (lo de los demás, en solo lectura) ──
  // labPeople: id → { id, nombre, role, baja } · labPages: cabeceras de las páginas AJENAS
  const [labPeople, setLabPeople] = useState({})
  const [labPages, setLabPages] = useState([])
  const [labCanvases, setLabCanvases] = useState({}) // id de página → molfile (para buscar moléculas)
  const refreshLab = useCallback(async () => {
    if (!user) return
    try {
      const [{ data: lab }, { data: heads }] = await Promise.all([db.rest.get('/laboratorio'), db.rest.get('/paginas?alcance=lab')])
      if (lab?.personas) setLabPeople(Object.fromEntries(lab.personas.map(p => [p.id, p])))
      if (Array.isArray(heads)) { const hidden = hiddenByTrash(heads); setLabPages(heads.filter(p => p.autor !== user.id && !hidden.has(p.id))) }
    } catch (e) { console.error('[lab] No se pudo cargar el laboratorio:', e) }
  }, [user])
  useEffect(() => { Promise.resolve().then(refreshLab) }, [refreshLab])
  const loadLabCanvases = useCallback(async () => {
    if (!user) return {}
    const { data } = await db.from('canvases').select('page_id, molfile').lab()
    const map = {}
    for (const c of data || []) if (c.molfile && c.user_id !== user.id) map[c.page_id] = c.molfile
    setLabCanvases(map)
    return map
  }, [user])
  /** Nombre de una persona del lab (con «(ex-miembro)» si está de baja) */
  const personName = useCallback((id, { marcarBaja = true } = {}) => {
    const p = labPeople[id]
    if (!p) return ''
    return marcarBaja && p.baja ? `${p.nombre} (${t('former member', lang)})` : p.nombre
  }, [labPeople, lang])
  // «Usar como base»: de qué página sale cada una (id, batch, autor, nombre, título)
  const [basedOnByPage, setBasedOnByPage] = useState({})
  const getBasedOn = useCallback((pageId) => basedOnByPage[pageId] || null, [basedOnByPage])
  /** Mete en el árbol una página que ya creó el servidor (p. ej. «Usar como base») y la abre */
  const adoptCreatedPage = useCallback((head) => {
    if (!head?.id) return
    pagesApi.addPage(head.parent_id ?? null, head.id)
    pagesApi.renamePage(head.id, head.title || tr("Untitled"))
    if (head.batch_id) {
      setBatchIdByPage(s => ({ ...s, [head.id]: head.batch_id }))
      batchIdsInDbRef.current.add(head.batch_id)
    }
    if (normalizeStatus(head.status)) setStatusByPage(s => ({ ...s, [head.id]: normalizeStatus(head.status) }))
    if (head.basada_en) setBasedOnByPage(s => ({ ...s, [head.id]: head.basada_en }))
    if (head.next_batch_number) {
      nextBatchRef.current = Math.max(nextBatchRef.current, head.next_batch_number)
      setNextBatchNumber(n => Math.max(Number(n) || 1, head.next_batch_number))
    }
    pagesApi.setActiveId(head.id)
  }, [pagesApi])
  // «Volver a esta versión». El servidor devuelve la página entera
  // (ya restaurada); se cambia aquí todo lo que la app tenía de ella y se vuelven a montar
  // las vistas de la página (pageReloadTick) para que nada se quede con datos viejos.
  const [pageReloadTick, setPageReloadTick] = useState(0)
  const applyRestoredPage = useCallback((p) => {
    if (!p?.id) return
    const id = p.id, pre = `${id}::`
    pagesApi.renamePage(id, p.title || tr("Untitled"))
    setStatusByPage(s => ({ ...s, [id]: normalizeStatus(p.status) }))
    setTagsByPage(s => ({ ...s, [id]: p.tags || [] }))
    setBatchIdByPage(s => ({ ...s, [id]: p.batch_id || null }))
    if (p.batch_id) batchIdsInDbRef.current.add(p.batch_id)
    setCanvasByPage(s => ({ ...s, [id]: p.canvas?.molfile ?? '' }))
    setCanvasSvgByPage(s => ({ ...s, [id]: p.canvas?.ketcher_svg || '' }))
    const fragMap = {}, deletedMap = {}, activeMap = {}
    ;[...(p.tabs || [])].sort((a, b) => (a.tab_order ?? 0) - (b.tab_order ?? 0)).forEach(row => {
      const key = `${pre}${row.frag_idx}`
      const tab = { id: row.id, type: row.tab_type, data: row.data ?? {} }
      if (row.deleted_at) (deletedMap[key] ||= []).push(tab)
      else (fragMap[key] ||= []).push(tab)
    })
    Object.entries(fragMap).forEach(([key, tabs]) => { activeMap[key] = pickActiveTab(key, tabs) })
    const replace = (add) => (s) => {
      const out = {}
      for (const [k, v] of Object.entries(s)) if (!k.startsWith(pre)) out[k] = v
      return { ...out, ...add }
    }
    setTabsByFrag(replace(fragMap))
    setDeletedTabsByFrag(replace(deletedMap))
    setActiveTabByFrag(s => ({ ...s, ...activeMap }))
    tabsLoadedRef.current.add(id); tabsReadyRef.current.add(id)
    setTabsReadyTick(t => t + 1)
    setPageReloadTick(t => t + 1)
  }, [pagesApi])
  const openLabPage = useCallback((pageId) => {
    const tabId = `__lab__::${pageId}`
    pagesApi.setActiveId(tabId)
  }, [pagesApi])

  const openMoleculeFinder = useCallback(() => {
    const tabId = '__molecule_finder__'
    pagesApi.setActiveId(tabId)
  }, [pagesApi])

  // Mover a cualquier carpeta (nunca dentro de sí misma ni de sus subcarpetas).
  // Se guardan las posiciones de todos los hermanos, para que el orden se mantenga al recargar.
  const movePage = useCallback((pageId, newParentId, newIndex = Infinity) => {
    const tree = pagesApi.pages
    if (!canMoveInto(tree, pageId, newParentId ?? null)) {
      notify(tr("A folder cannot go inside itself or one of its subfolders."), { type: 'warning' })
      return false
    }
    const order = siblingPositions(tree, pageId, newParentId ?? null, newIndex)
    const index = order.findIndex(o => o.id === pageId)
    pagesApi.movePage(pageId, newParentId ?? null, index)
    if (user) {
      persist(`page:${pageId}:move`, () => db.from('pages')
        .update({ parent_id: newParentId ?? null, position: index })
        .eq('id', pageId).eq('user_id', user.id), 0, [newParentId])
      order.filter(o => o.id !== pageId).forEach(o => {
        persist(`page:${o.id}:position`, () => db.from('pages').update({ position: o.position }).eq('id', o.id).eq('user_id', user.id))
      })
    }
    return true
  }, [user, pagesApi])


  // ── Canvas químico ──
  const getCanvas = (pageId) => canvasByPage[pageId] || ''
  // ¿Ya se sabe si la página tiene dibujo? (Para no tomar por vacía una que aún carga)
  const isCanvasLoaded = (pageId) => canvasByPage[pageId] !== undefined
  const setCanvas = (pageId, molfile, ketcherSvg = undefined) => {
    // Si las moléculas cambian de sitio en el dibujo, sus datos (pestañas)
    // las siguen por SMILES canónico. El servidor hace lo mismo con lo guardado.
    const before = canvasByPage[pageId] || ''
    if (before && before !== molfile) {
      const moves = remapFragIndexes(fragmentKeys(before), fragmentKeys(molfile))
      if (hasMoves(moves)) {
        setTabsByFrag(s => remapFragKeyed(s, pageId, moves))
        setActiveTabByFrag(s => remapFragKeyed(s, pageId, moves))
        setDeletedTabsByFrag(s => remapFragKeyed(s, pageId, moves))
        setSelectedFragByPage(s => (moves[s[pageId]] === undefined ? s : { ...s, [pageId]: moves[s[pageId]] }))
      }
    }
    setCanvasByPage(s => ({ ...s, [pageId]: molfile }))
    if (ketcherSvg !== undefined) setCanvasSvgByPage(s => ({ ...s, [pageId]: ketcherSvg }))
    if (user && uuidRegex.test(pageId)) {
      persist(`canvas:${pageId}`, async () => {
        const payload = { molfile }
        if (ketcherSvg !== undefined) payload.ketcher_svg = ketcherSvg || null
        const { data: updated, error: updErr } = await db
          .from('canvases')
          .update(payload)
          .eq('page_id', pageId)
          .eq('user_id', user.id)
          .select('page_id')
        if (updErr) return { error: updErr }
        if (!updated?.length) {
          return db
            .from('canvases')
            .insert({ page_id: pageId, user_id: user.id, ...payload })
        }
        return null
      }, 1000)
    }
  }

  // ── Selección de fragmento ──
  const getSelectedFragIndex = (pageId) => {
    const v = selectedFragByPage[pageId]
    return v === undefined ? null : v
  }
  const selectFragment = (pageId, idx) => {
    setSelectedFragByPage(s => ({ ...s, [pageId]: idx }))
  }

  // ── Pestañas del panel inferior ──
  const getTabs = (pageId, fragIdx) => tabsByFrag[fragKey(pageId, fragIdx)] || []
  const getActiveTab = (pageId, fragIdx) => activeTabByFrag[fragKey(pageId, fragIdx)] || null
  const getTabsForFrag = (pageId, fragIdx) => tabsByFrag[fragKey(pageId, fragIdx)] || []

  const setTabDeletedAt = (pageId, tabId, value) => {
    if (!user || !uuidRegex.test(pageId) || !uuidRegex.test(tabId)) return
    persist(`tab:${tabId}:deleted`, () => db.from('tabs_data').update({ deleted_at: value }).eq('id', tabId).eq('user_id', user.id))
  }

  const getDeletedTabTypes = (pageId, fragIdx) =>
    (deletedTabsByFrag[fragKey(pageId, fragIdx)] || []).map(t => t.type)

  // Recupera una pestaña borrada (con sus datos) y la deja activa.
  // tabObj: la pestaña tal como estaba al borrarla (lo usa «Deshacer», que se
  // ejecuta con un estado que aún no la tenía en la lista de borradas).
  const restoreTab = (pageId, fragIdx, tabId, tabObj = null) => {
    const key = fragKey(pageId, fragIdx)
    const tab = tabObj || (deletedTabsByFrag[key] || []).find(t => t.id === tabId)
    if (!tab) return null
    setDeletedTabsByFrag(s => ({ ...s, [key]: (s[key] || []).filter(t => t.id !== tabId) }))
    setTabsByFrag(s => {
      if ((s[key] || []).some(t => t.id === tabId)) return s
      return { ...s, [key]: [...(s[key] || []), tab] }
    })
    setActiveTabByFrag(s => ({ ...s, [key]: tabId }))
    setTabDeletedAt(pageId, tabId, null)
    return tabId
  }

  const addTab = async (pageId, fragIdx, type, initialData = null) => {
    const key = fragKey(pageId, fragIdx)

    // Si en esta molécula se borró antes una pestaña de este tipo, se recupera
    // con sus datos. Los tipos que nunca se borraron se crean vacíos.
    const deleted = (deletedTabsByFrag[key] || []).filter(t => t.type === type)
    if (deleted.length && !initialData) return restoreTab(pageId, fragIdx, deleted[deleted.length - 1].id)

    const tab = { id: newTabId(), type, data: initialData || {} }
    const tabOrder = (tabsByFrag[key] || []).length
    setTabsByFrag(s => ({ ...s, [key]: [...(s[key] || []), tab] }))
    setActiveTabByFrag(s => ({ ...s, [key]: tab.id }))
    if (user && uuidRegex.test(pageId)) {
      persist(`tab:${tab.id}:insert`, () => db.from('tabs_data').insert({
        id: tab.id, page_id: pageId, user_id: user.id,
        frag_idx: fragIdx, tab_type: type, tab_order: tabOrder, data: tab.data
      }), 0, [pageId])
    }
    return tab.id
  }

  const updateTab = (pageId, fragIdx, tabId, patch) => {
    const key = fragKey(pageId, fragIdx)
    setTabsByFrag(s => ({
      ...s,
      [key]: (s[key] || []).map(t => t.id === tabId ? { ...t, ...patch } : t)
    }))
    if (user && patch.data !== undefined && uuidRegex.test(pageId)) {
      persist(`tab:${tabId}:data`, () =>
        db.from('tabs_data').update({ data: patch.data }).eq('id', tabId).eq('user_id', user.id),
      1500)
    }
  }

  const removeTab = async (pageId, fragIdx, tabId, label) => {
    const key = fragKey(pageId, fragIdx)
    const tab = (tabsByFrag[key] || []).find(t => t.id === tabId)
    if (tab) {
      setDeletedTabsByFrag(s => ({ ...s, [key]: [...(s[key] || []).filter(t => t.id !== tabId), tab] }))
      setTabDeletedAt(pageId, tabId, new Date().toISOString())
      notify(trf("Tab «{name}» deleted", { name: label || tab.type }), {
        undo: () => restoreTab(pageId, fragIdx, tabId, tab),
      })
    }
    setTabsByFrag(s => ({
      ...s,
      [key]: (s[key] || []).filter(t => t.id !== tabId)
    }))
    setActiveTabByFrag(s => {
      if (s[key] !== tabId) return s
      const remaining = (tabsByFrag[key] || []).filter(t => t.id !== tabId)
      const next = { ...s }
      if (remaining.length > 0) next[key] = remaining[0].id
      else delete next[key]
      return next
    })
  }

  const setActiveTab = (pageId, fragIdx, tabId) => {
    setActiveTabByFrag(s => ({ ...s, [fragKey(pageId, fragIdx)]: tabId }))
  }

  const reorderTabs = (pageId, fragIdx, newTabs) => {
    const key = fragKey(pageId, fragIdx)
    setTabsByFrag(s => ({ ...s, [key]: newTabs }))
    if (user && uuidRegex.test(pageId)) {
      newTabs.forEach((tab, i) => {
        persist(`tab:${tab.id}:order`, () => db.from('tabs_data').update({ tab_order: i }).eq('id', tab.id).eq('user_id', user.id))
      })
    }
  }

  // ── Compound data sync ──
  const getCompoundData = useCallback(async (smiles) => {
    if (!smiles || !user) return null
    const cs = canonicalSmiles(smiles)
    if (!cs) return null
    if (compoundDataCache[cs] !== undefined) return compoundDataCache[cs]
    const data = await loadCompoundData(user.id, smiles)
    setCompoundDataCache(s => ({ ...s, [cs]: data || null }))
    return data
  }, [user, compoundDataCache])

  const setCompoundData = useCallback((smiles, patch) => {
    if (!smiles || !user) return
    const cs = canonicalSmiles(smiles)
    if (!cs) return
    setCompoundDataCache(s => ({ ...s, [cs]: { ...(s[cs] || {}), ...patch } }))
    compoundPendingRef.current[cs] = { ...(compoundPendingRef.current[cs] || {}), ...patch }
    persist(`compound:${cs}`, () => {
      const acc = compoundPendingRef.current[cs]
      if (!acc) return null
      return saveCompoundData(user.id, smiles, acc)
        .then(res => { if (!res?.error && compoundPendingRef.current[cs] === acc) delete compoundPendingRef.current[cs]; return res })
    }, 500)
  }, [user])

  // tr() traduce con el idioma de este usuario (se cambia al momento)
  setCurrentLang(lang, { silent: true })
  // Elegir idioma lo cambia ya en toda la app y lo guarda en el perfil del servidor
  const changeLang = useCallback((l) => {
    const next = l === 'en' ? 'en' : 'es'
    setLang(next)
    if (user) persist('profile:language', () => db.from('profiles').update({ language: next }).eq('id', user.id), 0)
  }, [user])

  return (
    <AppContext.Provider value={{
      ...pagesApi,
      addPage, addFolder, renamePage, deletePage, requestDeletePage, restorePage, purgePage, trash, openTrash,
      openHome, openSpectraList, tabsByFrag, getRecentPageIds, fetchTaskTabs,

      user, session, signOut,
      // Un invitado solo ve (el servidor lo hace cumplir; esto solo esconde botones)
      isGuest: user?.role === 'guest',
      labPeople, labPages, labCanvases, refreshLab, loadLabCanvases, personName, openLabPage,
      getBasedOn, adoptCreatedPage, applyRestoredPage, pageReloadTick,
      lang, setLang: changeLang,
      openPage, openInventory, openProject, openMoleculeFinder, movePage,
      getCanvas, setCanvas,
      getCanvasSvg, setCanvasSvg,
      getSelectedFragIndex, selectFragment, isCanvasLoaded, recentPageIds,
      getTabs, getActiveTab, addTab, updateTab, removeTab, restoreTab, getDeletedTabTypes, setActiveTab, reorderTabs,
      getTabsForFrag,
      exportProject, importProject, deleteAllData,
      batchPrefix, setBatchPrefix,
      isTabsReady, ensureTabsLoaded,
      labInventory, addInventoryItem, updateInventoryItem, removeInventoryItem, consumeFromInventory,
      addToReagentCatalog, removeFromReagentCatalog, getReagentCatalog,
      setPageStatus, getPageStatus,
      assignBatchId, setBatchId, getBatchId, takeRunBatch, preloadAllPages,
      userSnippets, addUserSnippet, updateUserSnippet, removeUserSnippet, snippetsSync,
      addTag, removeTag, getPageTags, getAllTags,
      getCompoundData, setCompoundData, compoundDataCache,
      dataLoaded, danadas,
    }}>
      {children}
    </AppContext.Provider>
  )
}

export const useApp = () => useContext(AppContext)