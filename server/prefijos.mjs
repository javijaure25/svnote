/**
 * Prefijo de batch de cada persona: sus iniciales.
 *   «María Fernández García»      → MFG
 *   «Jane de la Tess y Roe»   → JTR   (sin partículas: de, del, la, y…)
 *   «Íñigo Núñez»                 → IN    (sin tildes)
 * Es ÚNICO en el laboratorio: si ya lo usa otra persona (también alguien dado de baja, porque
 * sus batches siguen ahí), se propone el siguiente libre: MFG2, MFG3…
 */
export const PARTICULAS = new Set(['de', 'del', 'la', 'las', 'los', 'el', 'y', 'e', 'i', 'da', 'das', 'do', 'dos', 'di', 'du', 'van', 'von', 'der', 'den', 'le'])

export const sinTildes = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')

/** Deja solo A-Z y 0-9, en mayúsculas (máx. 8) */
export const normPrefijo = (p) => sinTildes(p).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8)

/** Iniciales del nombre (o, si no hay nombre, del email) */
export function iniciales(nombre, email = '') {
  const palabras = sinTildes(nombre).split(/[\s\-.'’]+/).filter(Boolean)
  let out = palabras.filter(w => !PARTICULAS.has(w.toLowerCase())).map(w => w.replace(/[^A-Za-z]/g, '')[0] || '').join('').toUpperCase()
  if (!out) out = normPrefijo(String(email).split('@')[0]).replace(/\d/g, '').slice(0, 3)
  return (out || 'U').slice(0, 6)
}

/** Prefijos que ya usa alguien del laboratorio (menos `exceptoId`) */
export function prefijosUsados(users, exceptoId = null) {
  return new Set(users.filter(u => u.id !== exceptoId).map(u => normPrefijo(u.perfil?.batch_prefix)).filter(Boolean))
}

/** `base` si está libre; si no, base2, base3… */
export function prefijoLibre(base, usados) {
  const b = normPrefijo(base) || 'U'
  if (!usados.has(b)) return b
  for (let n = 2; ; n++) if (!usados.has(`${b}${n}`)) return `${b}${n}`
}
