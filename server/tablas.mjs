/**
 * «Tablas virtuales» del servidor local: la app habla con el almacén con las
 * operaciones (select / insert / update / upsert / delete con
 * filtros eq, neq, in, is), pero los datos viven en datos/ con el formato de docs/data-format.md.
 *
 * Seguridad: cada usuario solo cambia SUS filas.
 * Las páginas (con su canvas y sus pestañas) de todo el laboratorio se leen
 * con `scope: 'lab'`; sin él, cada uno recibe solo lo suyo (su árbol). Cualquier escritura
 * que apunte a algo ajeno se rechaza con 403, y los invitados no escriben nada.
 * Los perfiles de otros solo los ve y cambia un admin.
 */
import crypto from 'node:crypto'
import { descendientes } from './carpetas.mjs'
import { httpError } from './auth.mjs'
import { comprobarCerradas, comprobarBorrable } from './cierre.mjs'
import { autorDe, puedeCrear, normRole, nombreLaboratorio } from './laboratorio.mjs'
import { createBatch } from './batch.mjs'
import { normPrefijo, prefijosUsados, prefijoLibre } from './prefijos.mjs'
import { estadoGuardable } from './estados.mjs'
import { realignStoredTabs, fragmentKeys } from '../src/lib/fragTabs.js'

// Al cambiar el dibujo, los datos de cada molécula siguen a SU molécula
// (por SMILES canónico), aunque cambie su posición en el dibujo
function cambiarDibujo(p, nuevo) {
  const antes = p.canvas?.molfile ?? ''
  if (antes !== (nuevo ?? '') && p.tabs?.length) realignStoredTabs(p.tabs, antes, nuevo ?? '')
}

const nowIso = () => new Date().toISOString()
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)))
const omit = (obj, keys) => Object.fromEntries(Object.entries(obj || {}).filter(([k]) => !keys.includes(k)))

const PAGE_HIDDEN = ['formato', 'version', 'canvas', 'tabs']
const PROFILE_FIELDS_ADMIN_ONLY = ['role', 'blocked', 'is_admin', 'email', 'id']

export function createTablas(almacen, auth) {
  const batch = createBatch(almacen)
  const { state, save, tabIndex, removePageFile } = almacen
  const pages = state.pages

  const mine = (p, user) => autorDe(p) === user.id
  const ownPage = (id, user) => {
    const p = pages.get(id)
    if (p && !mine(p, user)) throw httpError(403, 'Esta página no es tuya: solo puedes cambiar las tuyas.')
    return p || null
  }
  // Tablas de páginas: se pueden leer las de todo el laboratorio
  const PAGE_TABLES = ['pages', 'canvases', 'tabs_data']
  // Una pestaña o un canvas cuya página aún no existe: error «reintentable» (la cola espera)
  const pageMissing = (id) => httpError(503, `La página ${id} todavía no existe en el servidor.`)

  const T = {
    // ── pages ──
    pages: {
      key: ['id'],
      rows: (user, lab) => [...pages.values()].filter(p => lab || mine(p, user)).map(p => ({ ...omit(p, PAGE_HIDDEN), autor: autorDe(p) })),
      insert(v, user) {
        const id = v.id || crypto.randomUUID()
        if (almacen.state.danadas?.has(id)) throw httpError(409, 'Esa página está dañada: no se puede cambiar. Se puede recuperar desde la carpeta de copias.')
        if (pages.has(id) && !mine(pages.get(id), user)) throw httpError(403, 'Esta página no es tuya: solo puedes cambiar las tuyas.')
        if (pages.has(id)) throw httpError(409, 'duplicate key value violates unique constraint "pages_pkey"')
        const page = {
          formato: 'svnote-pagina', version: 1,
          id, user_id: user.id, autor: user.id, title: 'Sin título', parent_id: null, position: Date.now(),
          status: null, tags: [], batch_id: null, created_at: nowIso(), updated_at: nowIso(), deleted_at: null,
          ...omit(v, ['id', 'user_id', 'autor', 'canvas', 'tabs', 'formato', 'version']),
          canvas: null, tabs: [],
        }
        // Del estado solo se guarda el código
        page.status = estadoGuardable(page.status)
        pages.set(id, page)
        save.page(page)
        return omit(page, PAGE_HIDDEN)
      },
      update(row, patch) {
        const p = pages.get(row.id)
        // Mover a otra carpeta (a cualquier nivel). La carpeta tiene que existir,
        // ser de la misma persona y no estar dentro de lo que se mueve (nunca dentro de sí misma).
        if ('parent_id' in patch && patch.parent_id != null && patch.parent_id !== p.parent_id) {
          const dest = pages.get(patch.parent_id)
          if (!dest) throw httpError(400, 'La carpeta de destino no existe.')
          if (autorDe(dest) !== autorDe(p)) throw httpError(403, 'Solo puedes mover a tus carpetas.')
          if (patch.parent_id === p.id || descendientes(pages, p.id).includes(patch.parent_id)) {
            throw httpError(400, 'Una carpeta no puede ir dentro de sí misma ni de una de sus subcarpetas.')
          }
        }
        Object.assign(p, omit(patch, ['id', 'user_id', 'autor', 'canvas', 'tabs', 'formato', 'version', 'created_at']))
        if ('status' in patch) p.status = estadoGuardable(p.status)
        save.page(p)
        return omit(p, PAGE_HIDDEN)
      },
      async remove(row) {
        const p = pages.get(row.id)
        if (!p) return
        comprobarBorrable(p)
        p.tabs.forEach(t => tabIndex.delete(t.id))
        pages.delete(row.id)
        await removePageFile(row.id)
      },
    },

    // ── canvases (van dentro de la página) ──
    canvases: {
      key: ['page_id'],
      rows: (user, lab) => [...pages.values()]
        .filter(p => (lab || mine(p, user)) && p.canvas)
        .map(p => ({ page_id: p.id, user_id: p.user_id, molfile: p.canvas.molfile ?? '', ketcher_svg: p.canvas.ketcher_svg ?? null })),
      insert(v, user) {
        const p = ownPage(v.page_id, user)
        if (!p) throw pageMissing(v.page_id)
        cambiarDibujo(p, v.molfile ?? '')
        p.canvas = { molfile: v.molfile ?? '', ketcher_svg: v.ketcher_svg ?? null }
        save.page(p)
        return { page_id: p.id, user_id: p.user_id, ...p.canvas }
      },
      update(row, patch) {
        const p = pages.get(row.page_id)
        p.canvas = { ...(p.canvas || {}) }
        if (patch.molfile !== undefined) { cambiarDibujo(p, patch.molfile); p.canvas.molfile = patch.molfile }
        if (patch.ketcher_svg !== undefined) p.canvas.ketcher_svg = patch.ketcher_svg
        save.page(p)
        return { page_id: p.id, user_id: p.user_id, ...p.canvas }
      },
      remove(row) {
        const p = pages.get(row.page_id)
        if (!p) return
        p.canvas = null
        save.page(p)
      },
    },

    // ── tabs_data (van dentro de la página) ──
    tabs_data: {
      key: ['id'],
      rows: (user, lab) => {
        const out = []
        for (const p of pages.values()) {
          if (!lab && !mine(p, user)) continue
          for (const t of p.tabs) out.push({ ...t, page_id: p.id, user_id: p.user_id })
        }
        return out
      },
      insert(v, user) {
        const p = ownPage(v.page_id, user)
        if (!p) throw pageMissing(v.page_id)
        const id = v.id || crypto.randomUUID()
        if (tabIndex.has(id)) throw httpError(409, 'duplicate key value violates unique constraint "tabs_data_pkey"')
        const tab = {
          id, frag_idx: v.frag_idx ?? -1, tab_type: v.tab_type, tab_order: v.tab_order ?? p.tabs.length,
          data: v.data ?? {}, deleted_at: v.deleted_at ?? null, created_at: v.created_at || nowIso(),
          ...omit(v, ['id', 'page_id', 'user_id', 'frag_idx', 'tab_type', 'tab_order', 'data', 'deleted_at', 'created_at']),
        }
        if (tab.frag_idx >= 0 && !tab.frag_smiles) {
          const key = fragmentKeys(p.canvas?.molfile)[tab.frag_idx]
          if (key) tab.frag_smiles = key
        }
        p.tabs.push(tab)
        tabIndex.set(id, p.id)
        save.page(p)
        return { ...tab, page_id: p.id, user_id: p.user_id }
      },
      update(row, patch) {
        const p = pages.get(row.page_id)
        const tab = p.tabs.find(t => t.id === row.id)
        const cambios = omit(patch, ['id', 'page_id', 'user_id'])
        comprobarCerradas(p.tabs, p.tabs.map(t => (t === tab ? { ...t, ...cambios } : t)))
        Object.assign(tab, cambios)
        save.page(p)
        return { ...tab, page_id: p.id, user_id: p.user_id }
      },
      remove(row) {
        const p = pages.get(row.page_id)
        if (!p) return
        comprobarCerradas(p.tabs, p.tabs.filter(t => t.id !== row.id))
        p.tabs = p.tabs.filter(t => t.id !== row.id)
        tabIndex.delete(row.id)
        save.page(p)
      },
    },

    // ── compound_data → compounds.json (por SMILES canónico y usuario) ──
    compound_data: {
      key: ['user_id', 'canonical_smiles'],
      rows: (user) => {
        const out = []
        for (const [cs, byUser] of Object.entries(state.compounds.compuestos)) {
          const rec = byUser[user.id]
          if (rec) out.push({ ...rec, canonical_smiles: cs, user_id: user.id })
        }
        return out
      },
      insert(v, user) {
        const cs = v.canonical_smiles
        if (!cs) throw httpError(400, 'Falta canonical_smiles.')
        const byUser = (state.compounds.compuestos[cs] ||= {})
        byUser[user.id] = { ...omit(v, ['user_id']), canonical_smiles: cs, updated_at: v.updated_at || nowIso() }
        save.compounds()
        return { ...byUser[user.id], user_id: user.id }
      },
      update(row, patch, user) {
        const rec = state.compounds.compuestos[row.canonical_smiles][user.id]
        Object.assign(rec, omit(patch, ['user_id', 'canonical_smiles']), { updated_at: nowIso() })
        save.compounds()
        return { ...rec, user_id: user.id }
      },
      remove(row, user) {
        const byUser = state.compounds.compuestos[row.canonical_smiles]
        if (!byUser) return
        delete byUser[user.id]
        if (!Object.keys(byUser).length) delete state.compounds.compuestos[row.canonical_smiles]
        save.compounds()
      },
    },

    // ── lab_inventory → inventario.json ──
    lab_inventory: listTable(() => state.inventario.contenedores, () => save.inventario()),

    // ── reagent_catalog → catalogo.json ──
    reagent_catalog: listTable(() => state.catalogo.reactivos, () => save.catalogo()),

    // ── profiles → usuarios.json (campo «perfil») ──
    profiles: {
      key: ['id'],
      rows: (user) => auth.users()
        .filter(u => user.role === 'admin' || u.id === user.id)
        .map(profileRow),
      insert(v, user) {
        // upsert del propio perfil (p. ej. al registrarse)
        if (v.id && v.id !== user.id && user.role !== 'admin') throw httpError(403, 'Solo puedes cambiar tu perfil.')
        const u = auth.findById(v.id || user.id)
        if (!u) throw httpError(404, 'Usuario no encontrado.')
        return applyProfile(u, v, user)
      },
      update(row, patch, user) {
        if (row.id !== user.id && user.role !== 'admin') throw httpError(403, 'Solo un admin puede cambiar otros perfiles.')
        return applyProfile(auth.findById(row.id), patch, user)
      },
      remove() { throw httpError(403, 'Los usuarios no se borran: se bloquean desde /admin.') },
    },

    // ── labs: en local hay un solo laboratorio ──
    labs: {
      key: ['id'],
      rows: () => [{ id: state.laboratorio.id, name: state.laboratorio.nombre, created_at: state.laboratorio.creado, owner_id: auth.users().find(u => u.role === 'admin')?.id || null }],
      insert(v, user) {
        return { id: state.laboratorio.id, name: state.laboratorio.nombre }
      },
      update(row, patch, user) {
        if (user.role !== 'admin') throw httpError(403, 'Solo un admin puede cambiar el laboratorio.')
        if ('name' in patch) state.laboratorio.nombre = nombreLaboratorio(patch.name)
        save.laboratorio()
        return { id: state.laboratorio.id, name: state.laboratorio.nombre }
      },
      remove() { throw httpError(403, 'El laboratorio local no se puede borrar.') },
    },

    // ── lab_members: los usuarios + las invitaciones pendientes ──
    lab_members: {
      key: ['id'],
      rows: () => [
        ...auth.users().map(u => ({
          id: u.id, lab_id: state.laboratorio.id, user_id: u.id, email: u.email,
          full_name: u.perfil?.full_name || null, role: normRole(u.role),
          status: u.baja ? 'former' : u.blocked ? 'blocked' : 'active',
        })),
        ...(state.usuarios.invitaciones || []).map(i => ({ ...i, lab_id: state.laboratorio.id, status: 'pending' })),
      ],
      insert(v, user) {
        if (v.user_id === user.id) return { id: user.id, user_id: user.id, role: user.role } // alta propia al registrarse
        if (user.role !== 'admin') throw httpError(403, 'Solo un admin puede invitar.')
        const inv = { id: crypto.randomUUID(), email: String(v.email || '').toLowerCase(), role: v.role === 'admin' ? 'admin' : 'member', created_at: nowIso() }
        ;(state.usuarios.invitaciones ||= []).push(inv)
        save.usuarios()
        return inv
      },
      update() { throw httpError(403, 'En modo local los roles se cambian desde /admin.') },
      remove(row, user) {
        if (user.role !== 'admin') throw httpError(403, 'Solo un admin puede quitar miembros.')
        const before = (state.usuarios.invitaciones || []).length
        state.usuarios.invitaciones = (state.usuarios.invitaciones || []).filter(i => i.id !== row.id)
        if (state.usuarios.invitaciones.length === before) throw httpError(403, 'Para quitar a un usuario, bloquéalo desde /admin.')
        save.usuarios()
      },
    },
  }

  function profileRow(u) {
    return {
      // Columnas que la app comprueba que existan (si faltan, cree que falta la migración 002)
      full_name: null, institution: null, batch_prefix: 'SV', next_batch_number: 1, language: 'es', ui_density: null, snippets: [],
      id: u.id, email: u.email, ...u.perfil,
      role: u.role, blocked: !!u.blocked, baja: !!u.baja,
      // En local, «is_admin» NO manda al panel de admin al entrar (el admin del
      // laboratorio también es químico); el panel está en /admin.
      is_admin: false,
      lab_id: state.laboratorio.id,
      created_at: u.created_at,
    }
  }

  function applyProfile(u, patch, user) {
    if (!u) throw httpError(404, 'Usuario no encontrado.')
    const isAdmin = user.role === 'admin'
    for (const [k, v] of Object.entries(patch || {})) {
      if (k === 'blocked') {
        if (!isAdmin) throw httpError(403, 'Solo un admin puede bloquear.')
        if (u.id === user.id && v) throw httpError(400, 'No puedes bloquearte a ti mismo.')
        u.blocked = !!v
        if (u.blocked) auth.endAllSessionsOf(u.id)
      } else if (k === 'role') {
        if (!isAdmin) throw httpError(403, 'Solo un admin puede cambiar roles.')
        u.role = normRole(v)
      } else if (PROFILE_FIELDS_ADMIN_ONLY.includes(k) || k === 'lab_id' || k === 'created_at' || k === 'contadores_batch') {
        continue
      } else if (k === 'batch_prefix') {
        // Único en el laboratorio; cada prefijo con su contador
        const nuevo = normPrefijo(v)
        // vacío = se queda el que tenía (el prefijo no se puede quitar)
        if (!nuevo || nuevo === normPrefijo(u.perfil?.batch_prefix)) continue
        const usados = prefijosUsados(state.usuarios.usuarios, u.id)
        if (usados.has(nuevo)) throw httpError(409, `El prefijo ${nuevo} ya lo usa otra persona del laboratorio. Libre: ${prefijoLibre(nuevo, usados)}.`)
        batch.cambiarPrefijo(u, nuevo)
      } else if (k === 'next_batch_number') {
        // El contador nunca baja (así un batch no se repite nunca)
        const p = (u.perfil ||= {})
        const n = Math.max(Number(p.next_batch_number) || 1, Number(v) || 1)
        p.next_batch_number = n
        const pre = normPrefijo(p.batch_prefix)
        if (pre) (p.contadores_batch ||= {})[pre] = Math.max(p.contadores_batch[pre] || 1, n)
      } else {
        (u.perfil ||= {})[k] = v
      }
    }
    save.usuarios()
    return profileRow(u)
  }

  // Tabla guardada como lista de objetos con user_id (inventario, catálogo)
  function listTable(getList, persist) {
    return {
      key: ['id'],
      rows: (user) => getList().filter(r => r.user_id === user.id).map(r => ({ ...r })),
      insert(v, user) {
        const row = { ...v, id: v.id || crypto.randomUUID(), user_id: user.id, created_at: v.created_at || nowIso() }
        if (getList().some(r => r.id === row.id)) throw httpError(409, 'duplicate key value violates unique constraint')
        getList().push(row)
        persist()
        return { ...row }
      },
      update(row, patch) {
        const r = getList().find(x => x.id === row.id)
        Object.assign(r, omit(patch, ['id', 'user_id']), { updated_at: nowIso() })
        persist()
        return { ...r }
      },
      remove(row) {
        const list = getList()
        const i = list.findIndex(x => x.id === row.id)
        if (i >= 0) list.splice(i, 1)
        persist()
      },
    }
  }

  // ── Ejecutar una consulta ──
  const matches = (row, f) => {
    const v = row[f.col]
    switch (f.op) {
      case 'eq': return v !== undefined && v !== null && String(v) === String(f.val)
      case 'neq': return v === undefined || v === null || String(v) !== String(f.val)
      case 'in': return Array.isArray(f.val) && f.val.some(x => String(x) === String(v))
      case 'is': return f.val === null ? (v === null || v === undefined) : v === f.val
      case 'not.is': return f.val === null ? !(v === null || v === undefined) : v !== f.val
      default: throw httpError(400, `Filtro no soportado: ${f.op}`)
    }
  }

  function project(row, select) {
    if (!select || select.trim() === '*' || select.includes('*')) return row
    const cols = select.split(',').map(s => s.trim()).filter(Boolean)
    return Object.fromEntries(cols.map(c => [c, row[c] ?? null]))
  }

  async function run(q, user) {
    const table = T[q.table]
    if (!table) throw httpError(400, `Tabla desconocida: ${q.table}`)
    const filters = q.filters || []
    const isPageTable = PAGE_TABLES.includes(q.table)
    const lab = isPageTable && q.scope === 'lab'
    if (q.op !== 'select' && q.scope === 'lab') throw httpError(400, 'scope «lab» es solo para leer.')
    // Invitados: solo leen (su perfil sí lo pueden cambiar: idioma, etc.)
    if (q.op !== 'select' && !puedeCrear(user) && q.table !== 'profiles') {
      throw httpError(403, 'Tu cuenta es de invitado: solo puedes ver.')
    }
    const all = table.rows(user, lab)
    const matched = all.filter(r => filters.every(f => matches(r, f)))
    // Escritura que apunta SOLO a cosas ajenas del laboratorio → 403 (no un «0 filas» silencioso)
    if (isPageTable && (q.op === 'update' || q.op === 'delete') && !matched.length && filters.length) {
      if (table.rows(user, true).some(r => filters.every(f => matches(r, f)))) {
        throw httpError(403, 'Esta página no es tuya: solo puedes cambiar las tuyas.')
      }
    }
    let result = []

    switch (q.op) {
      case 'select':
        result = matched
        break
      case 'insert':
        for (const v of [].concat(q.values || [])) result.push(await table.insert(clone(v), user))
        break
      case 'update':
        for (const r of matched) result.push(await table.update(r, clone(q.values || {}), user))
        break
      case 'upsert': {
        const key = q.onConflict ? q.onConflict.split(',').map(s => s.trim()) : table.key
        for (const v of [].concat(q.values || [])) {
          const vv = { ...clone(v) }
          if (key.includes('user_id')) vv.user_id = user.id
          const existing = all.find(r => key.every(k => r[k] !== undefined && String(r[k]) === String(vv[k])))
          result.push(existing ? await table.update(existing, vv, user) : await table.insert(vv, user))
        }
        break
      }
      case 'delete':
        for (const r of matched) await table.remove(r, user)
        result = matched
        break
      default:
        throw httpError(400, `Operación no soportada: ${q.op}`)
    }

    for (const o of [...(q.order || [])].reverse()) {
      result = [...result].sort((a, b) => {
        const x = a[o.col], y = b[o.col]
        if (x === y) return 0
        if (x === null || x === undefined) return 1
        if (y === null || y === undefined) return -1
        return (x < y ? -1 : 1) * (o.ascending === false ? -1 : 1)
      })
    }
    const count = result.length
    if (q.limit) result = result.slice(0, q.limit)
    if (q.head) return { data: null, count }

    const returning = q.op === 'select' || q.returning
    let data = returning ? result.map(r => project(r, q.select)) : null
    if (q.single) {
      if (data.length > 1) throw httpError(406, 'JSON object requested, multiple (or no) rows returned')
      if (!data.length) {
        if (q.single === 'single') throw httpError(406, 'JSON object requested, multiple (or no) rows returned')
        data = null
      } else data = data[0]
    }
    return { data, count: q.count ? count : null }
  }

  return { run, T }
}
