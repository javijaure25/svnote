import { useCallback, useEffect, useMemo, useState } from 'react'
import { db } from '../../lib/storage'
import { notify } from '../../lib/ui'
import { trf } from '../../i18n.js'

const SEP = ' > '

/**
 * Árbol de ubicaciones del inventario.
 * datos/ubicaciones.json por la API (crear, renombrar, mover, borrar).
 */
export function useLocations(inventory) {
  const [remote, setRemote] = useState(null) // [{ id, parent, name }]

  const refresh = useCallback(async () => {
    const r = await db.rest.get('/ubicaciones')
    if (r.error) { notify(trf("Could not read the locations: {error}", { error: r.error.message }), { type: 'error' }); return }
    setRemote(r.data.map(({ id, parent, name }) => ({ id, parent: parent || null, name })))
  }, [])

  useEffect(() => {
    let alive = true
    db.rest.get('/ubicaciones').then(r => {
      if (alive && !r.error) setRemote(r.data.map(({ id, parent, name }) => ({ id, parent: parent || null, name })))
    })
    return () => { alive = false }
  }, [])

  const list = useMemo(() => remote || [], [remote])
  const byId = useMemo(() => new Map(list.map(n => [n.id, n])), [list])
  const childrenOf = useMemo(() => {
    const m = new Map()
    for (const n of list) {
      const k = n.parent || null
      if (!m.has(k)) m.set(k, [])
      m.get(k).push(n)
    }
    for (const arr of m.values()) arr.sort((a, b) => a.name.localeCompare(b.name, 'es', { numeric: true }))
    return m
  }, [list])

  const pathOf = useCallback((id) => {
    const out = []
    const seen = new Set()
    let cur = byId.get(id)
    while (cur && !seen.has(cur.id)) { seen.add(cur.id); out.unshift(cur.name); cur = byId.get(cur.parent) }
    return out.join(SEP)
  }, [byId])

  /** El nodo y todos los de dentro */
  const subtreeIds = useCallback((id) => {
    const out = new Set([id])
    const walk = (pid) => (childrenOf.get(pid) || []).forEach(c => { out.add(c.id); walk(c.id) })
    walk(id)
    return out
  }, [childrenOf])

  const locationIdOf = useCallback((it) => it.locationId || null, [])

  const displayPath = useCallback((it) => {
    const id = locationIdOf(it)
    return (id && pathOf(id)) || it.location || ''
  }, [locationIdOf, pathOf])

  /** Contenedores en cada nodo (contando los de dentro) */
  const counts = useMemo(() => {
    const direct = new Map()
    for (const it of inventory) {
      const id = locationIdOf(it)
      if (id) direct.set(id, (direct.get(id) || 0) + 1)
    }
    const total = new Map()
    const sum = (id) => {
      if (total.has(id)) return total.get(id)
      let n = direct.get(id) || 0
      for (const c of childrenOf.get(id) || []) n += sum(c.id)
      total.set(id, n)
      return n
    }
    list.forEach(n => sum(n.id))
    return { direct, total }
  }, [inventory, list, childrenOf, locationIdOf])

  const call = async (fn) => {
    const r = await fn()
    if (r.error) { notify(r.error.message, { type: 'error' }); return null }
    await refresh()
    return r.data
  }
  const create = (name, parent = null) => call(() => db.rest.post('/ubicaciones', { name, parent }))
  const rename = (id, name) => call(() => db.rest.put(`/ubicaciones/${id}`, { name }))
  const move = (id, parent) => call(() => db.rest.put(`/ubicaciones/${id}`, { parent }))
  const remove = (id) => call(() => db.rest.del(`/ubicaciones/${id}`))

  return {
    editable: true, loaded: remote !== null,
    list, byId, childrenOf, pathOf, subtreeIds, locationIdOf, displayPath, counts,
    refresh, create, rename, move, remove,
  }
}
