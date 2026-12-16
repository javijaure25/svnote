import { fill, t, localeOf, getCurrentLang } from '../i18n.js'

/**
 * Dirección con la que los demás abren SVNote. Si el admin la usa como «localhost»,
 * se cambia por la IP de este PC en la red (el puerto es el mismo que usa el admin).
 */
export function invitationLink(token, red) {
  const loc = window.location
  let host = loc.hostname
  if (['localhost', '127.0.0.1', '::1', '[::1]'].includes(host) && red?.modoRed && red.ips?.length) host = red.ips[0]
  const port = loc.port ? `:${loc.port}` : ''
  return `${loc.protocol}//${host}${port}/invitacion/${encodeURIComponent(token)}`
}

/**
 * Enlace mailto: con el asunto y el texto ya escritos, en el idioma de la INVITACIÓN
 * (Lo elige el admin al invitar; por defecto, el suyo).
 */
export function invitationMailto({ email, link, role, lab, adminName, caduca, idioma }) {
  const lang = idioma === 'en' || idioma === 'es' ? idioma : getCurrentLang()
  const _ = (text) => t(text, lang)
  const roleLabel = { admin: _('Administrator'), member: _('Member'), guest: _('Guest') }[role] || role
  const subject = fill(_('Invitation to {lab} in SVNote'), { lab })
  const body = fill(_('Hello,\n\n{admin} invites you to the lab «{lab}» in SVNote (electronic lab notebook) as {role}.\n\nOpen this link to create your account. It works only once and expires on {date}:\n{link}\n\nYou will choose your name and a password of at least 10 characters.\n\nSee you soon.'), {
    admin: adminName || _('The administrator'), lab, role: roleLabel, link,
    date: caduca ? new Date(caduca).toLocaleDateString(localeOf(lang)) : '',
  })
  return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
}
