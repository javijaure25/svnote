#!/usr/bin/env node
/**
 * Prueba del menú de usuario: ya no hay tarjeta de usuario en la
 * barra lateral; todo está en el menú del avatar de arriba a la derecha.
 *   node scripts/test-menu-usuario.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import { contador, ROOT } from './lib/servidor-prueba.mjs'

const ok = contador()
const leer = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8')

const sidebar = leer('src/components/Sidebar.jsx')
const css = leer('src/styles/sidebar.css')
ok(!fs.existsSync(path.join(ROOT, 'src/components/SidebarUserCard.jsx')) && !/SidebarUserCard|side-user/.test(sidebar + css), 'la barra lateral ya no tiene tarjeta de usuario')
ok(/\.sidebar-tree\s*\{[^}]*flex:\s*1/.test(css), 'la lista de proyectos ocupa el hueco (flex: 1)')

const top = leer('src/components/TopBar.jsx')
const menu = top.slice(top.indexOf('{userAnchor && ('))
ok(/topbar-user-name">\{name\}/.test(menu) && /batchPrefix/.test(menu), 'el menú del avatar muestra el nombre y el prefijo de batch')
ok(/setSettingsOpen\(true\)[^\n]*tr\("Preferences"\)/.test(menu), 'Ajustes')
ok(/\{isAdmin && \([\s\S]{0,200}'\/admin'[\s\S]{0,120}tr\("Administration"\)/.test(menu) && /isAdmin = user\?\.role === 'admin'/.test(top), 'Administración, solo para admin')
ok(/tr\("Language"\)/.test(menu) && /\['es', 'Español'\], \['en', 'English'\]/.test(menu) && /setLang\(code\)/.test(menu), 'Idioma: Español / English')
ok(/signOut\(\)[^\n]*tr\("Sign out"\)/.test(menu), 'Cerrar sesión')
const orden = ['Preferences', 'Administration', 'Language', 'Sign out'].map(k => menu.indexOf(`tr("${k}")`))
ok(orden.every((v, i) => v > 0 && (i === 0 || v > orden[i - 1])), 'en orden: Ajustes, Administración, Idioma, Cerrar sesión')

// El idioma se llama «Español» en todas partes (no «Castellano»)
const conCastellano = []
;(function walk(d) {
  for (const f of fs.readdirSync(d)) {
    const p = path.join(d, f)
    if (fs.statSync(p).isDirectory()) { walk(p); continue }
    if (!/\.(jsx?|mjs)$/.test(f)) continue
    // Solo textos (entre comillas o entre etiquetas), no los comentarios
    const sinComentarios = fs.readFileSync(p, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')
    if (/['"`>]\s*(?:en |En )?[Cc]astellano\b/.test(sinComentarios)) conCastellano.push(path.relative(ROOT, p))
  }
})(path.join(ROOT, 'src'))
ok(conCastellano.length === 0, `ningún texto de la app dice «Castellano» (selector de idioma, admin, invitaciones, SI)${conCastellano.length ? ': ' + conCastellano.join(', ') : ''}`)
const dic = leer('src/i18n.js')
ok(/'In Spanish': 'En español'/.test(dic) && /<option value="es">Español<\/option>/.test(leer('src/components/SettingsModal.jsx')), 'traducción «En español» y Ajustes con «Español»')

console.log(`\nOK (${ok.total()} comprobaciones)`)
