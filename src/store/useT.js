import { useContext, useSyncExternalStore } from 'react'
import { AppContext } from './AppContext.jsx'
import { t, getCurrentLang, subscribeLang } from '../i18n.js'

/** Idioma actual: el de AppProvider o, fuera de él (/admin, invitación), el global de i18n */
export function useLang() {
  const ctx = useContext(AppContext)
  const global = useSyncExternalStore(subscribeLang, getCurrentLang, getCurrentLang)
  return ctx?.lang || global
}

/**
 * Traductor según el idioma del usuario: const _ = useT(); _('Search') → «Buscar».
 * Fuera de AppProvider (/admin, invitación, entrada) sigue al idioma global, y el
 * componente se vuelve a pintar al cambiarlo.
 */
export function useT() {
  const lang = useLang()
  return (text) => t(text, lang)
}
