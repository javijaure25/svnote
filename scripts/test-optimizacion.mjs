#!/usr/bin/env node
/** Prueba del modelo de la pestaña Optimización. node scripts/test-optimizacion.mjs */
import { buildOptTable, normalizeOptData, runSummary } from '../src/lib/optimization.js'

let n = 0
const ok = (c, m) => { if (!c) { console.error(`FALLO: ${m}`); process.exit(1) } n++; console.log(`  ✓ ${m}`) }
const mk = (id, lig, base, T, obt) => ({
  id, batch: id, fecha: '2026-12-09',
  tabla: { rows: [
    { id: 'a', name: 'ArBr', mw: '100', amount: '100', unit: 'mg', isLimiting: true },
    { id: 'l', name: lig, role: 'ligando', mw: '500', amount: '25', unit: 'mg' },
    { id: 'b', name: base, role: 'base', mw: '325', amount: '650', unit: 'mg' },
    { id: 's', name: 'Tolueno', role: 'disolvente', amount: '2', unit: 'mL' },
    { id: 'p', name: 'P', role: 'producto', mw: '200', obtained: obt, obtainedUnit: 'mg' },
  ], extraCols: [] },
  condiciones: { temp: T, time: '12' },
})
const R = { runs: [mk('SV-001', 'XPhos', 'Cs2CO3', '80', '48'), mk('SV-002', 'BINAP', 'Cs2CO3', '80', '154'), mk('SV-003', 'SPhos', 'Cs2CO3', '100', '182')] }
const R2 = { runs: [mk('SV-010', 'XPhos', 'K3PO4', '80', '120')] }
const pages = [{ id: 'P', title: 'Proyecto', children: [{ id: 'A', title: 'Reacción A', children: [] }, { id: 'B', title: 'Reacción B', children: [] }] }]
const tabs = { A: [{ id: 'tA', type: 'reaction-data', data: R }], B: [{ id: 'tB', type: 'reaction-data', data: R2 }] }
const getTabsForFrag = (id) => tabs[id] || []
const ctx = { pageId: 'A', pages, getTabsForFrag }

let t = buildOptTable({ version: 2, source: 'this', refs: [{ pageId: 'A', runId: 'SV-001' }, { pageId: 'A', runId: 'SV-002' }], manualRows: [] }, ctx)
ok(t.rows.length === 2 && !t.multi, 'una fila por ejecución elegida')
ok([...t.varying].join(',') === 'ligando', 'solo cambia el ligando (la base, T, t… son iguales)')
ok(t.best.label === 'SV-002' && Math.round(t.best.yield) === 77, 'mejor rendimiento: SV-002 (77 %)')

t = buildOptTable({ version: 2, source: 'multi', refs: [{ pageId: 'A', runId: 'SV-003' }, { pageId: 'B', runId: 'SV-010' }], manualRows: [] }, ctx)
ok(t.multi && t.rows[1].reaction === 'Reacción B', 'varias reacciones: columna con la reacción de origen')
ok(['ligando', 'base', 'temp'].every(k => t.varying.has(k)), 'cambian ligando, base y T')

// Enlazado: si cambia la ejecución, cambia la tabla
R.runs[0].tabla.rows[4].obtained = '190'
t = buildOptTable({ version: 2, source: 'this', refs: [{ pageId: 'A', runId: 'SV-001' }, { pageId: 'A', runId: 'SV-002' }], manualRows: [] }, ctx)
ok(Math.round(t.rows[0].yield) === 95 && t.best.label === 'SV-001', 'enlazado: al cambiar la ejecución se actualiza el rendimiento y el mejor')

t = buildOptTable({ version: 2, source: 'this', refs: [{ pageId: 'A', runId: 'SV-001' }], manualRows: [{ id: 'm1', label: 'manual', values: { ligando: 'RuPhos' }, yield: '60' }] }, ctx)
ok(t.rows[1].manual && t.rows[1].yield === 60 && t.varying.has('ligando'), 'fila manual con sus valores y rendimiento')
t = buildOptTable({ version: 2, source: 'this', refs: [{ pageId: 'A', runId: 'NO-EXISTE' }], manualRows: [] }, ctx)
ok(t.rows[0].missing, 'ejecución borrada: la fila lo dice, no rompe la tabla')

const scratch = buildOptTable({ version: 2, source: 'scratch', refs: [], manualColumns: [{ key: 'c1', label: 'Ligando' }, { key: 'c2', label: 'T' }], manualRows: [{ id: 'x', values: { c1: 'A', c2: '80' }, yield: '50' }, { id: 'y', values: { c1: 'B', c2: '100' }, yield: '70' }] }, ctx)
ok(scratch.columns.find(c => c.key === 'c2').type === 'num' && scratch.columns.find(c => c.key === 'c1').type === 'text' && scratch.best.id === 'y', 'desde cero: columnas propias (texto / número) y mejor fila')

// Pestaña antigua: se conserva como «esta reacción, todas las ejecuciones» con sus filas manuales
const legacy = { columns: [{ id: 'k1', label: 'Ligando' }], entries: [{ id: 'e1', cells: { k1: 'dppf' }, yield: '40', ee: '' }] }
const nd = normalizeOptData(legacy, 'A')
t = buildOptTable(nd, ctx)
ok(nd.legacy && t.rows.filter(r => !r.manual).length === 3 && t.rows.some(r => r.manual && r.values.k1 === 'dppf'), 'pestaña antigua: todas las ejecuciones + su fila manual «dppf»')
const legacyEe = normalizeOptData({ columns: [], entries: [{ id: 'e1', cells: {}, yield: '40', ee: '92' }] }, 'A')
ok(legacyEe.showEe && legacyEe.manualRows[0].ee === '92', 'pestaña antigua: la ee de cada fila se conserva')
ok(JSON.stringify(legacy) === JSON.stringify({ columns: [{ id: 'k1', label: 'Ligando' }], entries: [{ id: 'e1', cells: { k1: 'dppf' }, yield: '40', ee: '' }] }), 'leer una pestaña antigua no modifica sus datos')
// Dos componentes con el mismo rol: se numeran
const two = { runs: [{ id: 'X1', batch: 'X1', tabla: { rows: [
  { id: 'a', name: 'ArBr', mw: '100', amount: '100', unit: 'mg', isLimiting: true },
  { id: 'd1', name: 'LiCl', role: 'aditivo', mw: '42.4', amount: '42.4', unit: 'mg' },
  { id: 'd2', name: 'H2O', role: 'aditivo', mw: '18', amount: '36', unit: 'mg' },
  { id: 'p', name: 'P', role: 'producto', mw: '200', obtained: '100', obtainedUnit: 'mg' },
], extraCols: [] }, condiciones: {} }] }
tabs.C = [{ id: 'tC', type: 'reaction-data', data: two }]
pages[0].children.push({ id: 'C', title: 'Reacción C', children: [] })
const tt = buildOptTable({ version: 2, source: 'this', refs: [{ pageId: 'C', runId: 'X1' }], manualRows: [], showAll: true }, ctx)
const eqCols = tt.columns.filter(c => c.key.startsWith('eq:aditivo')).map(c => c.label)
ok(eqCols.join('|') === 'eq aditivo 1|eq aditivo 2' && tt.rows[0].values['eq:aditivo:1'] === 1 && tt.rows[0].values['eq:aditivo:2'] === 2, 'dos aditivos: «eq aditivo 1» (1 eq) y «eq aditivo 2» (2 eq)')
ok(buildOptTable({ version: 2, source: 'this', refs: [{ pageId: 'A', runId: 'SV-001' }], manualRows: [] }, ctx).columns.some(c => c.label === 'eq ligando'), 'un solo ligando: «eq ligando», sin número')
// Empate: los dos llevan ★
const tie = buildOptTable({ version: 2, source: 'scratch', refs: [], manualColumns: [], manualRows: [{ id: 'a', yield: '80' }, { id: 'b', yield: '80' }, { id: 'c', yield: '50' }] }, ctx)
ok(tie.bestKeys.size === 2 && tie.bestKeys.has('manual:a') && tie.bestKeys.has('manual:b'), 'empate a 80 %: los dos son el mejor')
// Mejor por ee
const byEe = buildOptTable({ version: 2, source: 'this', bestBy: 'ee', refs: [{ pageId: 'A', runId: 'SV-002' }, { pageId: 'A', runId: 'SV-003' }], eeByRef: { 'A:SV-002': '97', 'A:SV-003': '88' }, manualRows: [] }, ctx)
ok(byEe.bestBy === 'ee' && [...byEe.bestKeys].join() === 'A:SV-002' && byEe.rows[0].ee === 97, 'mejor por ee: SV-002 (97 % ee), aunque SV-003 rinde más')
ok(runSummary(R.runs[1]) === 'BINAP · Cs2CO3 · Tolueno · 80 °C · 12 h', 'resumen de condiciones para el selector')

console.log(`\nOK (${n} comprobaciones)`)
