/**
 * Textos que escribe el SERVIDOR (notas, correos, exportaciones), en castellano e inglés.
 * La app tiene los suyos en src/i18n.js.
 */
const T = {
  es: {
    basada: 'Basada en {batch} de {nombre}',
    exMiembro: 'ex-miembro',
  },
  en: {
    basada: 'Based on {batch} by {nombre}',
    exMiembro: 'former member',
  },
}

export const idiomaDe = (user) => (user?.perfil?.language === 'en' ? 'en' : 'es')

export function texto(clave, lang = 'es', vars = {}) {
  const s = (T[lang] || T.es)[clave] ?? T.es[clave] ?? clave
  return String(s).replace(/\{(\w+)\}/g, (m, k) => (vars[k] ?? m))
}

export function registrarTextos(lang, extra) {
  Object.assign((T[lang] ||= {}), extra)
}

/**
 * Errores del servidor en inglés (los mensajes se escriben en castellano en el código).
 * Se traducen al responder si el cliente pide inglés (cabecera X-SVNote-Lang, que manda
 * la app con su idioma actual) o, si no la manda, según el perfil del usuario.
 * Los mensajes técnicos («duplicate key…») ya van en inglés y no se tocan.
 */
const ERRORES_EN = {
  'Archivo no encontrado.': 'File not found.',
  'Demasiado grande.': 'Too large.',
  'El administrador solo se puede crear desde el ordenador donde está SVNote.': 'The administrator can only be created on the computer where SVNote runs.',
  'El comentario está vacío.': 'The comment is empty.',
  'El nombre del laboratorio es demasiado largo (máximo 80 caracteres).': 'The lab name is too long (80 characters at most).',
  'El laboratorio local no se puede borrar.': 'The local lab cannot be deleted.',
  'Email no válido.': 'Invalid email.',
  'Email o contraseña incorrectos.': 'Wrong email or password.',
  'En modo local los roles se cambian desde /admin.': 'In local mode, roles are changed from /admin.',
  'Es el único administrador.': 'This is the only administrator.',
  'Es tu primera entrada en el servidor local: elige una contraseña de al menos 6 caracteres.': 'This is your first sign-in on the local server: choose a password of at least 6 characters.',
  'Esa ejecución no está cerrada.': 'That run is not closed.',
  'Esa ejecución no existe.': 'That run does not exist.',
  'Esa ejecución ya está cerrada.': 'That run is already closed.',
  'Esa invitación está anulada.': 'That invitation is cancelled.',
  'Esa invitación ya se usó.': 'That invitation has already been used.',
  'Esa página está dañada: no se puede cambiar. Se puede recuperar desde la carpeta de copias.': 'That page is damaged: it cannot be changed. It can be recovered from the backups folder.',
  'Esa persona no existe o está de baja.': 'That person does not exist or is a former member.',
  'Esa versión no existe.': 'That version does not exist.',
  'Escribe el nombre del laboratorio.': 'Enter the lab name.',
  'Escribe el motivo para reabrir la ejecución.': 'Write the reason for reopening the run.',
  'Escribe tu nombre.': 'Write your name.',
  'Ese comentario no existe.': 'That comment does not exist.',
  'Ese proyecto no existe.': 'That project does not exist.',
  'Esta invitación ha caducado. Pide al administrador que te la reenvíe.': 'This invitation has expired. Ask the administrator to resend it.',
  'Esta invitación se anuló. Pide otra al administrador.': 'This invitation was cancelled. Ask the administrator for another one.',
  'Esta invitación ya se usó. Entra con tu email y tu contraseña.': 'This invitation has already been used. Sign in with your email and password.',
  'Esta página no es tuya: solo puedes cambiar las tuyas.': 'This page is not yours: you can only change your own.',
  'Este enlace de invitación no es válido. Pide otro al administrador.': 'This invitation link is not valid. Ask the administrator for another one.',
  'Falta canonical_smiles.': 'canonical_smiles is missing.',
  'Falta el nombre.': 'The name is missing.',
  'Falta la cabecera X-SVNote.': 'The X-SVNote header is missing.',
  'Falta la carpeta.': 'The folder is missing.',
  'Inicia sesión.': 'Please sign in.',
  'Solo el administrador puede cerrar SVNote desde otro equipo.': 'Only the administrator can close SVNote from another computer.',
  'SVNote se está cerrando.': 'SVNote is closing.',
  'Invitación no encontrada.': 'Invitation not found.',
  'JSON no válido.': 'Invalid JSON.',
  'La contraseña debe tener al menos 6 caracteres.': 'The password must have at least 6 characters.',
  'La ubicación padre no existe.': 'The parent location does not exist.',
  'Las dos contraseñas no coinciden.': 'The two passwords do not match.',
  'Los comentarios de esta página están dañados: no se pueden añadir ni cambiar. Se pueden recuperar desde la carpeta de copias.': 'The comments on this page are damaged: none can be added or changed. They can be recovered from the backups folder.',
  'Los usuarios no se borran: se bloquean desde /admin.': 'Users are not deleted: block them from /admin.',
  'No encontrado.': 'Not found.',
  'No es tuyo.': 'It is not yours.',
  'No existe esa ruta de la API.': 'That API route does not exist.',
  'No existe.': 'It does not exist.',
  'No puedes bloquearte a ti mismo.': 'You cannot block yourself.',
  'No puedes darte de baja a ti mismo.': 'You cannot remove yourself from the lab.',
  'No puedes quitarte el rol de administrador a ti mismo.': 'You cannot remove your own administrator role.',
  'No se puede mover una ubicación dentro de sí misma.': 'A location cannot be moved inside itself.',
  'Para entrar en SVNote hace falta una invitación del administrador del laboratorio.': 'To enter SVNote you need an invitation from the lab administrator.',
  'Para quitar a un usuario, bloquéalo desde /admin.': 'To remove a user, block them from /admin.',
  'Página no encontrada.': 'Page not found.',
  'Ruta no válida.': 'Invalid path.',
  'Solo para administradores.': 'Administrators only.',
  'Abrir con programas está desactivado en este ordenador.': 'Opening with programs is turned off on this computer.',
  'Ese programa no está en la lista de este ordenador.': 'That program is not on this computer\'s list.',
  'Ese programa no existe en este ordenador.': 'That program does not exist on this computer.',
  'Ese programa ya no está en este ordenador.': 'That program is no longer on this computer.',
  'Indica la ruta completa a un programa (.exe).': 'Give the full path to a program (.exe).',
  'Solo se pueden abrir adjuntos de SVNote.': 'Only SVNote attachments can be opened.',
  'Solo se pueden abrir programas desde el propio ordenador del servidor.': 'Programs can only be opened from the server\'s own computer.',
  'Tipo de archivo desconocido.': 'Unknown file type.',
  'La carpeta de destino no existe.': 'The destination folder does not exist.',
  'Solo puedes mover a tus carpetas.': 'You can only move into your own folders.',
  'Una carpeta no puede ir dentro de sí misma ni de una de sus subcarpetas.': 'A folder cannot go inside itself or one of its subfolders.',
  'Solo puedes borrar tus comentarios.': 'You can only delete your own comments.',
  'Solo puedes cambiar tu perfil.': 'You can only change your own profile.',
  'Solo puedes crear páginas en tus proyectos.': 'You can only create pages in your own projects.',
  'Solo puedes editar tus comentarios.': 'You can only edit your own comments.',
  'Solo puedes exportar tus datos.': 'You can only export your own data.',
  'Solo un admin puede bloquear.': 'Only an admin can block.',
  'Solo un admin puede cambiar el laboratorio.': 'Only an admin can change the lab.',
  'Solo un admin puede cambiar otros perfiles.': 'Only an admin can change other profiles.',
  'Solo un admin puede cambiar roles.': 'Only an admin can change roles.',
  'Solo un admin puede invitar.': 'Only an admin can invite.',
  'Solo un admin puede quitar miembros.': 'Only an admin can remove members.',
  'Solo un administrador puede reasignar autores.': 'Only an administrator can reassign authors.',
  'Tiene contenedores: muévelos antes.': 'It has containers: move them first.',
  'Tiene ubicaciones dentro: muévelas o bórralas antes.': 'It has locations inside: move or delete them first.',
  'Tu cuenta es de invitado: solo puedes ver.': 'Your account is a guest account: you can only view.',
  'Tu cuenta está bloqueada. Habla con el administrador.': 'Your account is blocked. Talk to the administrator.',
  'Tu cuenta está dada de baja en este laboratorio.': 'Your account has been removed from this lab.',
  'Ubicación no encontrada.': 'Location not found.',
  'Un invitado no puede ser autor.': 'A guest cannot be an author.',
  'Usuario no encontrado.': 'User not found.',
  'Ya existe un usuario con ese email.': 'A user with that email already exists.',
  'Ya hay un usuario con ese email.': 'There is already a user with that email.',
  'Ya hay una invitación pendiente para ese email: usa «Reenviar».': 'There is already a pending invitation for that email: use «Resend».',
  'Ya hay usuarios: el administrador ya está creado.': 'There are already users: the administrator has already been created.',
  'scope «lab» es solo para leer.': 'scope «lab» is read-only.',
  'Error interno': 'Internal error',
}
/** Los que llevan datos dentro: [patrón en castellano, plantilla en inglés] */
const ERRORES_EN_PATRONES = [
  [/^El comentario es demasiado largo \(máximo (.+) caracteres\)\.$/, 'The comment is too long (maximum $1 characters).'],
  [/^El prefijo (.+) ya lo usa otra persona del laboratorio\. Libre: (.+)\.$/, 'The prefix $1 is already used by someone else in the lab. Free: $2.'],
  [/^Filtro no soportado: (.*)$/, 'Unsupported filter: $1'],
  [/^La contraseña debe tener al menos (.+) caracteres\.$/, 'The password must have at least $1 characters.'],
  [/^La ejecución (.+) está cerrada y firmada: no se puede cambiar\. Si hace falta, reábrela \(con un motivo\)\.$/, 'Run $1 is closed and signed: it cannot be changed. If needed, reopen it (with a reason).'],
  [/^La página (.+) todavía no existe en el servidor\.$/, 'Page $1 does not exist on the server yet.'],
  [/^La página «(.*)» tiene ejecuciones cerradas y firmadas \((.+)\): no se puede borrar del todo\. Puede quedarse en la Papelera\.$/, 'The page «$1» has closed and signed runs ($2): it cannot be deleted for good. It can stay in the Trash.'],
  [/^No se puede leer programas\.json \((.+)\); no se ha cambiado nada\.$/, 'Cannot read programas.json ($1); nothing has been changed.'],
  [/^Operación no soportada: (.*)$/, 'Unsupported operation: $1'],
  [/^Para cerrar la ejecución (.+) usa «Cerrar y firmar»\.$/, 'To close run $1 use «Close and sign».'],
  [/^programas\.json está estropeado \((.+)\); no se ha cambiado nada\.$/, 'programas.json is damaged ($1); nothing has been changed.'],
  [/^Tabla desconocida: (.*)$/, 'Unknown table: $1'],
]

/** Mensaje de error en el idioma pedido (si no hay traducción, tal cual) */
export function traducirError(msg, lang) {
  if (lang !== 'en' || typeof msg !== 'string') return msg
  if (ERRORES_EN[msg]) return ERRORES_EN[msg]
  for (const [re, en] of ERRORES_EN_PATRONES) if (re.test(msg)) return msg.replace(re, en)
  return msg
}
/** Para la prueba de idioma */
export const erroresTraducidos = (msg) => traducirError(msg, 'en') !== msg

/** Idioma de una petición: la cabecera de la app y, si no viene, el perfil */
export const idiomaPeticion = (req, user) => {
  const h = String(req.headers['x-svnote-lang'] || '').toLowerCase()
  return h === 'en' || h === 'es' ? h : idiomaDe(user)
}
