// Cálculos de la tabla «Datos de reacción» (los usan TableTab y el esquema del Canvas)

export function computeMmol(row) {
  const mw = parseFloat(row.mw)
  const amt = parseFloat(row.amount)
  if (!Number.isFinite(amt)) return null
  if (row.unit === 'mmol') return amt
  if (!Number.isFinite(mw) || mw <= 0) return null
  if (row.unit === 'mg') return amt / mw
  if (row.unit === 'g')  return (amt * 1000) / mw
  const d = parseFloat(row.density)
  if (!Number.isFinite(d) || d <= 0) return null
  if (row.unit === 'mL') return (amt * d * 1000) / mw
  if (row.unit === 'µL') return (amt * d) / mw
  return null
}

export function toMg(row) {
  const amt = parseFloat(row.amount)
  if (!Number.isFinite(amt) || amt <= 0) return null
  if (row.unit === 'mg') return amt
  if (row.unit === 'g')  return amt * 1000
  if (row.unit === 'mmol') {
    const mw = parseFloat(row.mw)
    if (!Number.isFinite(mw) || mw <= 0) return null
    return amt * mw
  }
  const d = parseFloat(row.density)
  if (!Number.isFinite(d) || d <= 0) return null
  if (row.unit === 'mL') return amt * d * 1000
  if (row.unit === 'µL') return amt * d
  return null
}

export function toMgProduct(row) {
  const amt = parseFloat(row.obtained)
  if (!Number.isFinite(amt) || amt <= 0) return null
  if (row.obtainedUnit === 'mg') return amt
  if (row.obtainedUnit === 'g')  return amt * 1000
  if (row.obtainedUnit === 'mmol') {
    const mw = parseFloat(row.mw)
    if (!Number.isFinite(mw) || mw <= 0) return null
    return amt * mw
  }
  return null
}

export function fmt(n, dec = 3) {
  if (n === null || n === undefined || !Number.isFinite(n)) return ''
  if (Math.abs(n) >= 1000) return n.toFixed(0)
  if (Math.abs(n) >= 10)   return n.toFixed(2)
  return n.toFixed(dec)
}

export function getEntryStats(entry) {
  const rows = entry.rows || []
  const mmols = rows.map(computeMmol)
  const limIdx = rows.findIndex(r => r.isLimiting)
  const limMmol = limIdx >= 0 ? mmols[limIdx] : null
  const prodRow = rows.find(r => r.role === 'producto')
  let yieldPct = null, obtainedMg = null
  if (prodRow) {
    obtainedMg = toMgProduct(prodRow)
    if (limMmol) {
      const mw = parseFloat(prodRow.mw)
      const amt = parseFloat(prodRow.obtained)
      if (Number.isFinite(amt)) {
        let obtMmol = null
        if (prodRow.obtainedUnit === 'mmol') obtMmol = amt
        else if (Number.isFinite(mw) && mw > 0) {
          if (prodRow.obtainedUnit === 'mg') obtMmol = amt / mw
          else if (prodRow.obtainedUnit === 'g') obtMmol = (amt * 1000) / mw
        }
        if (obtMmol !== null) yieldPct = (obtMmol / limMmol) * 100
      }
    }
  }
  return { scaleMmol: limMmol, yieldPct, obtainedMg }
}
