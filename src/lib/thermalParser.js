export function parseThermal(text, type) {
  const lines = text.split('\n').map(l => l.trim())
  const isTGA = type === 'tga' || text.includes('[%]')
  const isDSC = type === 'dsc' || text.includes('Wg') || text.includes('[Wg')

  const data = []
  for (const line of lines) {
    if (!/^\d+\s/.test(line)) continue
    const cols = line.trim().split(/\s+/)
    const Ts = parseFloat(cols[2]?.replace(',', '.'))
    const val = parseFloat(cols[4]?.replace(',', '.'))
    if (!isNaN(Ts) && !isNaN(val)) data.push({ Ts, value: val })
  }
  if (!data.length) return null

  if (isTGA) {
    const onset = data.find(d => d.value < 99.0)
    let maxLossIdx = 0, maxRate = 0
    for (let i = 1; i < data.length; i++) {
      const rate = data[i - 1].value - data[i].value
      if (rate > maxRate) { maxRate = rate; maxLossIdx = i }
    }
    return {
      type: 'tga',
      tonset: onset ? onset.Ts.toFixed(1) : null,
      tmax: data[maxLossIdx].Ts.toFixed(1),
      residual: data[data.length - 1].value.toFixed(1),
      data: data.map(d => ({ x: d.Ts, y: d.value })),
    }
  }

  if (isDSC) {
    let peakIdx = 0
    for (let i = 1; i < data.length; i++) {
      if (data[i].value < data[peakIdx].value) peakIdx = i
    }
    const baseline = data.slice(0, Math.max(0, peakIdx - 20))
    const baselineAvg = baseline.length
      ? baseline.reduce((s, d) => s + d.value, 0) / baseline.length
      : data[0].value
    const threshold = baselineAvg - (baselineAvg - data[peakIdx].value) * 0.1
    const onsetPt = data.slice(0, peakIdx).reverse().find(d => d.value > threshold)
    return {
      type: 'dsc',
      tonset: onsetPt ? onsetPt.Ts.toFixed(1) : null,
      tpeak: data[peakIdx].Ts.toFixed(1),
      data: data.map(d => ({ x: d.Ts, y: d.value })),
    }
  }

  return null
}
