/**
 * «Abrir con…»: estado, abrir con confirmación y vigilar las copias abiertas.
 */
import { useEffect, useRef, useSyncExternalStore } from 'react'
import { useT } from '../store/useT'
import { fill } from '../i18n.js'
import { notify, confirmDialog } from '../lib/ui'
import {
  getOpenState, peekOpenState, subscribeOpenState, openFileWith,
  openedChanged, saveOpenedVersion, forgetOpenedChanges,
} from '../lib/openWith'

export function useOpenState() {
  const st = useSyncExternalStore(subscribeOpenState, peekOpenState)
  useEffect(() => { getOpenState() }, [])
  return st
}

/**
 * Abre un adjunto con un programa, pidiendo confirmación la primera vez que se usa ese programa.
 * Devuelve el id de la copia abierta (para vigilar si cambia) o null.
 */
export async function openWithProgram(file, program, _) {
  try {
    let r = await openFileWith(file, program)
    if (r.needsConfirm) {
      const ok = await confirmDialog({
        title: fill(_('Open with {name}?'), { name: r.program.nombre }),
        message: _('It is the first time SVNote opens a file with this program. Only allow programs you know.'),
        details: [r.program.ruta],
        confirmLabel: _('Open'),
      })
      if (!ok) return null
      r = await openFileWith(file, program, { confirm: true })
    }
    return r.id || null
  } catch (e) {
    notify(e.message || _('The file could not be opened.'), { type: 'error' })
    return null
  }
}

/**
 * Vigila las copias abiertas: al volver a SVNote, si alguna cambió fuera (p. ej. se guardó en
 * Mnova), pregunta si se guarda la versión nueva como adjunto (la anterior se queda).
 * onSaved(info): el adjunto nuevo ({ name, size, path, dataUrl }) y el nombre del original.
 */
export function useOpenedWatcher(onSaved) {
  const _ = useT()
  const opened = useRef(new Set())
  const savedRef = useRef(onSaved)
  useEffect(() => { savedRef.current = onSaved })
  useEffect(() => {
    let busy = false
    const check = async () => {
      if (busy || !opened.current.size || document.visibilityState === 'hidden') return
      busy = true
      try {
        for (const id of [...opened.current]) {
          const r = await openedChanged(id)
          if (!r?.cambiado) continue
          const yes = await confirmDialog({
            title: _('The file changed outside SVNote'),
            message: fill(_('«{name}» was changed in another program. Save the new version as an attachment? The previous one is kept.'), { name: r.nombre }),
            confirmLabel: _('Save new version'),
            cancelLabel: _('Not now'),
          })
          if (!yes) { await forgetOpenedChanges(id); continue }
          try {
            const info = await saveOpenedVersion(id)
            savedRef.current?.(info, r.nombre)
            notify(fill(_('Saved as {name}.'), { name: info.name }), { type: 'success' })
          } catch (e) { notify(e.message, { type: 'error' }) }
        }
      } finally { busy = false }
    }
    window.addEventListener('focus', check)
    document.addEventListener('visibilitychange', check)
    return () => { window.removeEventListener('focus', check); document.removeEventListener('visibilitychange', check) }
  }, [_])
  return (id) => opened.current.add(id)
}
