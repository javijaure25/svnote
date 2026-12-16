// Estado del stock de un reactivo del inventario del laboratorio:
// 'empty' (agotado), 'low' (menos del 10 % del total) o null (bien)
export function stockBadge(item) {
  const total = parseFloat(item.totalAmount)
  const curr = parseFloat(item.currentAmount)
  if (!Number.isFinite(curr)) return null
  if (curr <= 0) return 'empty'
  if (Number.isFinite(total) && total > 0 && curr / total < 0.1) return 'low'
  return null
}

/** Número de reactivos agotados o por debajo del mínimo */
export const countLowStock = (inventory = []) => inventory.filter(it => stockBadge(it)).length
