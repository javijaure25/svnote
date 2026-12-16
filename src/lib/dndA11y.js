/**
 * Avisos de arrastrar y soltar para lectores de pantalla (dnd-kit), en el idioma de la app.
 * dnd-kit los trae solo en inglés («To pick up a draggable item…»).
 */
import { tr } from '../i18n.js'

export function dndAccessibility() {
  return {
    screenReaderInstructions: {
      draggable: tr('To pick up an item, press the space bar. While dragging, use the arrow keys to move it. Press space again to drop it in its new position, or press Escape to cancel.'),
    },
    announcements: {
      onDragStart: () => tr('Item picked up.'),
      onDragOver: ({ over }) => (over ? tr('The item is over a place where it can be dropped.') : tr('The item is no longer over a place where it can be dropped.')),
      onDragEnd: ({ over }) => (over ? tr('Item dropped in its new position.') : tr('Item dropped.')),
      onDragCancel: () => tr('Dragging cancelled. The item is back in its place.'),
    },
  }
}

/** aria-roledescription de lo que se arrastra (dnd-kit pone «sortable» o «draggable») */
export function dndItemAttributes() {
  return { roleDescription: tr('movable item') }
}
