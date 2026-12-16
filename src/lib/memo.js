// Caché en memoria para funciones asíncronas que llaman a APIs externas
// (PubChem, NCI CIR, CrossRef). Dura lo que dura la pestaña del navegador.
//
// · Guarda solo resultados válidos (no null/undefined): si algo falla o no se
//   encuentra, se vuelve a intentar la próxima vez.
// · Si se pide lo mismo dos veces a la vez, se reutiliza la misma petición.
// · Como máximo `max` entradas (se descartan las más antiguas).

export function memoizeAsync(fn, { max = 300, key = (...args) => JSON.stringify(args) } = {}) {
  const done = new Map()
  const inflight = new Map()

  return async function memoized(...args) {
    const k = key(...args)
    if (done.has(k)) return done.get(k)
    if (inflight.has(k)) return inflight.get(k)

    const p = (async () => {
      try {
        const result = await fn(...args)
        if (result !== null && result !== undefined) {
          done.set(k, result)
          if (done.size > max) done.delete(done.keys().next().value)
        }
        return result
      } finally {
        inflight.delete(k)
      }
    })()
    inflight.set(k, p)
    return p
  }
}
