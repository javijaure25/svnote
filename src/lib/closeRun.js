import { db } from './storage'
import { flushAndWait } from './saveQueue'
import { fmtFecha } from './runs'

/** «Cerrada por Ada el 12/12/2026» (texto ya traducido con `_` y `fill`) */
export function closedLabel(cierre, _, fill, fmtDate = fmtFecha) {
  return fill(_('Closed by {name} on {date}'), { name: cierre?.nombre || '', date: fmtDate(String(cierre?.fecha || '').slice(0, 10)) })
}

async function call(pageId, runId, action, body) {
  await flushAndWait()
  return db.rest.post(`/paginas/${encodeURIComponent(pageId)}/ejecuciones/${encodeURIComponent(runId)}/${action}`, body)
}
export const closeRunOnServer = (pageId, runId) => call(pageId, runId, 'cerrar', {})
export const reopenRunOnServer = (pageId, runId, motivo) => call(pageId, runId, 'reabrir', { motivo })
