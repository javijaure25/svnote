// Regla del proyecto: NINGÚN id que no sea un UUID válido puede llegar al servidor.
export const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const isUuid = (id) => typeof id === 'string' && uuidRegex.test(id)

// Pantallas especiales (no son páginas): __home__, __inventory__, __project__::…
export const isSpecialId = (id) => typeof id === 'string' && id.startsWith('__')

