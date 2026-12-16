/**
 * Batch de cada persona. Lo reparte el SERVIDOR para que nunca se repita:
 * PREFIJO-NNN con el contador del perfil (`next_batch_number`), sin bajar nunca de lo
 * que ya existe en el laboratorio con ese prefijo (páginas y ejecuciones).
 */
import { iniciales, prefijoLibre, prefijosUsados, normPrefijo } from './prefijos.mjs'

const pad3 = (n) => String(n).padStart(3, '0')

/** Número de «PREFIJO-NNN» (o null si no es de ese prefijo) */
export function batchNumber(batch, prefix) {
  const s = String(batch || '').trim().toUpperCase()
  const head = `${String(prefix).toUpperCase()}-`
  if (!s.startsWith(head)) return null
  const rest = s.slice(head.length)
  return /^\d+$/.test(rest) ? parseInt(rest, 10) : null
}

export function* batchesDelLab(state) {
  for (const p of state.pages.values()) {
    if (p.batch_id) yield p.batch_id
    for (const t of p.tabs || []) for (const r of t.data?.runs || []) if (r?.batch) yield r.batch
  }
}

export function createBatch(almacen) {
  const { state, save } = almacen

  const prefijoDe = (user) => String(user.perfil?.batch_prefix || 'SV').trim().toUpperCase() || 'SV'

  /** Reserva el siguiente batch de esta persona y guarda su contador */
  async function siguiente(user) {
    const prefix = prefijoDe(user)
    const n = Math.max(maxDe(prefix) + 1, Number(user.perfil?.next_batch_number) || 1)
    ;(user.perfil ||= {}).next_batch_number = n + 1
    ;(user.perfil.contadores_batch ||= {})[prefix] = n + 1
    await save.usuarios()
    return `${prefix}-${pad3(n)}`
  }

  const maxDe = (prefix) => {
    let max = 0
    for (const b of batchesDelLab(state)) { const n = batchNumber(b, prefix); if (n !== null && n > max) max = n }
    return max
  }

  /**
   * Cambia el prefijo de una persona (sin guardar). Cada prefijo lleva su propio contador
   * (perfil.contadores_batch), que nunca baja: volver a un prefijo antiguo sigue donde iba.
   */
  function cambiarPrefijo(u, nuevo) {
    const p = (u.perfil ||= {})
    const antes = normPrefijo(p.batch_prefix)
    const cont = (p.contadores_batch ||= {})
    if (antes) cont[antes] = Math.max(cont[antes] || 1, Number(p.next_batch_number) || 1)
    p.batch_prefix = nuevo
    p.next_batch_number = Math.max(cont[nuevo] || 1, maxDe(nuevo) + 1)
    cont[nuevo] = p.next_batch_number
  }

  /** Prefijo propuesto para alguien (sus iniciales, libre en el laboratorio) */
  const proponer = (u, nombre) => prefijoLibre(iniciales(nombre ?? u.perfil?.full_name, u.email), prefijosUsados(state.usuarios.usuarios, u.id))

  /**
   * Migración (una vez): quien tenía el prefijo de serie «SV» pasa a sus iniciales. Los batch
   * que ya existen (SV-001…) NO se renumeran; queda anotado cuántos hay.
   */
  async function migrarPrefijos() {
    const lab = state.laboratorio
    if (!lab || lab.migracion_prefijos) return null
    const sv = new Set()
    for (const b of batchesDelLab(state)) if (batchNumber(b, 'SV') !== null) sv.add(String(b).toUpperCase())
    const svs = sv.size
    const cambios = []
    for (const u of state.usuarios.usuarios) {
      const actual = normPrefijo(u.perfil?.batch_prefix)
      if (actual && actual !== 'SV') continue
      const nuevo = proponer(u)
      cambiarPrefijo(u, nuevo)
      cambios.push({ usuario: u.id, antes: actual || null, ahora: nuevo })
    }
    lab.migracion_prefijos = { fecha: new Date().toISOString(), batches_sv_existentes: svs, cambios }
    await Promise.all([save.usuarios(), save.laboratorio()])
    return lab.migracion_prefijos
  }

  return { siguiente, prefijoDe, cambiarPrefijo, proponer, migrarPrefijos, maxDe }
}
