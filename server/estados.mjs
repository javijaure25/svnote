/**
 * Estados de las páginas: en datos/ solo va el CÓDIGO
 * (draft, in-progress, complete, failed), nunca el texto.
 *
 * migrarEstados(): al arrancar, las páginas con el estado guardado como texto
 * («Completada», «In progress»…) pasan al código. No se pierde nada:
 *   - el valor de antes queda en la página, en `status_antes`;
 *   - si no se reconoce, el estado se queda vacío (se ve como Borrador) y también se guarda en `status_antes`;
 *   - cada vez que cambia algo se apunta en laboratorio.json → migraciones_estados.
 * Si todo está ya en código, no hace nada (se puede llamar siempre).
 */
import { normalizeStatus } from '../src/lib/status.js'

/** Lo que se guarda: el código, o null */
export const estadoGuardable = (v) => (v === null || v === undefined || v === '' ? null : normalizeStatus(v))

export async function migrarEstados(almacen) {
  const { state, save } = almacen
  const cambios = []
  for (const p of state.pages.values()) {
    const v = p.status
    if (v === null || v === undefined) continue
    const code = normalizeStatus(v)
    if (code === v) continue
    p.status_antes = v
    p.status = code
    cambios.push({ pagina: p.id, titulo: p.title || '', antes: v, ahora: code, ...(code ? {} : { sin_reconocer: true }) })
    save.page(p, { keepDate: true })
  }
  if (!cambios.length) return null
  const lab = state.laboratorio
  const nota = { fecha: new Date().toISOString(), paginas: cambios.length, cambios }
  lab.migraciones_estados = [...(lab.migraciones_estados || []), nota]
  await save.laboratorio()
  return nota
}
