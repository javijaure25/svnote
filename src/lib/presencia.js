// ─────────────────────────────────────────────────────────────────────────────
// Pestañas abiertas y «Cerrar SVNote»
//
//   iniciarPresencia()  → cada pestaña manda un latido al servidor cada 20 s y avisa al
//                          cerrarse. Así el servidor sabe si queda alguna pestaña abierta (la
//                          versión portátil se apaga sola cuando no queda ninguna) y quién más
//                          del laboratorio tiene SVNote abierto.
//   cerrarSVNote()      → confirma, guarda lo pendiente, apaga el servidor y deja la pantalla
//                          final «Puedes cerrar esta pestaña».
// ─────────────────────────────────────────────────────────────────────────────

import { flushAndWait, hasPendingSaves } from './saveQueue'
import { confirmDialog, notify } from './ui'
import { tr, trf, getCurrentLang } from '../i18n.js'

const LATIDO_MS = 20_000
const PESTANA = (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : `p-${Date.now()}-${Math.random().toString(36).slice(2)}`
let reloj = null
let cerrado = false

const enviar = (ruta, body, extra = {}) => fetch(`/api${ruta}`, {
  method: 'POST',
  credentials: 'same-origin',
  headers: { 'X-SVNote': '1', 'X-SVNote-Lang': getCurrentLang(), 'Content-Type': 'application/json' },
  body: JSON.stringify(body ?? {}),
  ...extra,
})

async function latido() {
  if (cerrado) return null
  try {
    const r = await enviar('/presencia', { pestana: PESTANA })
    return r.ok ? await r.json() : null
  } catch { return null }
}

/** Empieza los latidos (una vez por pestaña). Devuelve la función que los para. */
export function iniciarPresencia() {
  if (reloj) return pararPresencia
  latido()
  reloj = setInterval(latido, LATIDO_MS)
  window.addEventListener('pagehide', alSalir)
  document.addEventListener('visibilitychange', alVolver)
  return pararPresencia
}

export function pararPresencia() {
  clearInterval(reloj)
  reloj = null
  window.removeEventListener('pagehide', alSalir)
  document.removeEventListener('visibilitychange', alVolver)
}

function alSalir() {
  if (cerrado) return
  // keepalive: la petición sale aunque la pestaña se esté cerrando
  try { enviar('/presencia/salir', { pestana: PESTANA }, { keepalive: true }).catch(() => {}) } catch { /* nada */ }
}
function alVolver() {
  if (document.visibilityState === 'visible') latido()
}

/** Espera a que un callback de React (onBlur…) meta en la cola lo que estaba a medio escribir */
const unMomento = () => new Promise(r => setTimeout(r, 120))

/**
 * «Cerrar SVNote» (menú del usuario). Devuelve true si se ha cerrado.
 *  1. Confirma (y avisa si hay otras personas del laboratorio con SVNote abierto).
 *  2. Guarda lo pendiente: el campo que se está editando, la cola de guardado.
 *  3. El servidor hace la copia de seguridad, espera sus escrituras (.tmp → rename) y se apaga (/api/apagar).
 *  4. Pantalla final: «Puedes cerrar esta pestaña».
 */
export async function cerrarSVNote() {
  const info = await latido()
  const otros = info?.otros || []
  const ok = await confirmDialog({
    title: tr('Close SVNote?'),
    message: otros.length
      ? trf('{n} other people in the lab have SVNote open. If you close it, they will lose the connection too.', { n: otros.length })
      : tr('Your changes are saved first. To use SVNote again, open it with its icon.'),
    details: otros.length ? otros.map(o => o.nombre) : null,
    confirmLabel: tr('Close SVNote'),
    danger: otros.length > 0,
  })
  if (!ok) return false

  // 2. Guardar lo pendiente: primero el campo con el foco (muchos guardan al salir de él)
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur()
  await unMomento()
  const guardado = await flushAndWait(20_000)
  if (!guardado || hasPendingSaves()) {
    const seguir = await confirmDialog({
      title: tr('Some changes could not be saved'),
      message: tr('If you close SVNote now, they will be lost. Close anyway?'),
      confirmLabel: tr('Close SVNote'),
      danger: true,
    })
    if (!seguir) return false
  }

  // 3. Copia de seguridad y apagado. El servidor responde cuando la copia ha terminado (o ha
  //    fallado: entonces se cierra igual). Mientras, se ve que está trabajando.
  const pantalla = pantallaCierre()
  pantalla.poner('svnote-cerrando', tr('Closing SVNote…'), tr('Making a backup copy. This may take a moment.'))
  let copia
  try {
    const r = await enviar('/apagar', {})
    if (!r.ok) {
      const j = await r.json().catch(() => null)
      pantalla.quitar()
      notify(j?.error || tr('SVNote could not be closed.'), { type: 'error' })
      return false
    }
    copia = (await r.json().catch(() => null))?.copia || null
  } catch {
    pantalla.quitar()
    notify(tr('SVNote could not be closed.'), { type: 'error' })
    return false
  }
  cerrado = true
  pararPresencia()
  pantalla.poner('svnote-cerrado', tr('SVNote is closed'), tr('Everything is saved. You can close this tab.'),
    copia?.ok === false
      ? { aviso: true, texto: trf('The backup copy could not be made ({error}). Your data are safe in the datos folder.', { error: copia.error || '?' }) }
      : copia?.ok ? { texto: trf('Backup copy saved: {name}', { name: copia.nombre }) } : null)
  return true
}

/** Pantalla a toda la ventana para el cierre: primero «trabajando», luego la final (sin pedir nada al servidor) */
function pantallaCierre() {
  document.title = 'SVNote'
  const root = document.getElementById('root')
  const div = document.createElement('div')
  div.setAttribute('role', 'status')
  div.setAttribute('aria-live', 'polite')
  div.innerHTML = '<div class="svnote-cerrado-caja"><div class="svnote-cerrado-logo" translate="no">SVNote</div><h1></h1><p></p><p class="svnote-cerrado-copia"></p></div>'
  Object.assign(div.style, { position: 'fixed', inset: '0', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg, #f7f7f5)', color: 'var(--text, #222)', fontFamily: 'system-ui, sans-serif', zIndex: '99999' })
  Object.assign(div.querySelector('.svnote-cerrado-caja').style, { textAlign: 'center', maxWidth: '420px', padding: '32px' })
  Object.assign(div.querySelector('.svnote-cerrado-logo').style, { fontWeight: '700', fontSize: '14px', letterSpacing: '0.04em', opacity: '0.6', marginBottom: '12px' })
  Object.assign(div.querySelector('h1').style, { fontSize: '22px', margin: '0 0 8px' })
  const [texto, copia] = div.querySelectorAll('p')
  Object.assign(texto.style, { fontSize: '15px', margin: '0', opacity: '0.8' })
  Object.assign(copia.style, { fontSize: '13px', margin: '16px 0 0', opacity: '0.7' })
  if (root) root.style.display = 'none'
  document.body.appendChild(div)
  return {
    poner(clase, titulo, mensaje, extra = null) {
      div.className = clase
      div.querySelector('h1').textContent = titulo
      texto.textContent = mensaje
      copia.textContent = extra?.texto || ''
      copia.style.display = extra ? '' : 'none'
      Object.assign(copia.style, extra?.aviso ? { color: 'var(--danger, #b42318)', opacity: '1', fontWeight: '600' } : { color: '', opacity: '0.7', fontWeight: '' })
    },
    quitar() {
      div.remove()
      if (root) root.style.display = ''
    },
  }
}
