// Prueba rápida de la migración «Entradas» → «Ejecuciones» (node scripts/test-runs.mjs)
import { migrateToRuns, getRuns, getActiveRun, getBestRun, cloneRunForRepeat, compareValues, runToEntry, applyEntryToRun } from '../src/lib/runs.js'
let n = 0
const ok = (c, m) => { if (!c) { console.error('FALLO:', m); process.exit(1) } n++ }
const row = (o) => ({ id: o.id, name: o.name, mw: o.mw, amount: o.amount, unit: 'mg', role: o.role || '', isLimiting: !!o.lim, obtained: o.obt || '', obtainedUnit: 'mg', extra: {} })
const old = {
  entries: [
    { id: 'e1', name: 'Entrada 1', batchId: 'SV-001a', rows: [row({ id: 'a', name: 'ArBr', mw: '100', amount: '100', lim: true }), row({ id: 'p', name: 'Prod', mw: '200', role: 'producto', obt: '48' }), row({ id: 'c', name: 'Pd(OAc)2', mw: '224', amount: '11', role: 'catalizador' })], extraCols: [], conditions: { temp: '80', time: '12', extras: [] } },
    { id: 'e2', name: 'Entrada 2', batchId: 'SV-001b', rows: [row({ id: 'a2', name: 'ArBr', mw: '100', amount: '100', lim: true }), row({ id: 'p2', name: 'Prod', mw: '200', role: 'producto', obt: '154' })], extraCols: [], conditions: { temp: '100', time: '12', extras: [] } },
  ],
}
const m = migrateToRuns(old, { pageBatch: 'SV-001' })
ok(m.runs.length === 2, 'dos ejecuciones')
ok(m.runs[0].batch === 'SV-001' && m.runs[0].nombre === 'SV-001a', 'ejecución 1 conserva el batch de la página')
ok(m.runs[1].batch === 'SV-001b', 'ejecución 2 conserva su batch')
ok(JSON.stringify(m.legacy_backup) === JSON.stringify(old), 'legacy_backup idéntico')
ok(!m.entries, 'sin entries en el nuevo formato')
ok(Math.round(m.runs[0].rendimiento) === 24 && Math.round(m.runs[1].rendimiento) === 77, 'rendimientos 24 y 77')
ok(getBestRun(m.runs).id === 'e2', 'mejor = 77 %')
ok(getRuns(old).length === 2, 'getRuns entiende el formato antiguo')
ok(getActiveRun(m).id === 'e1', 'activa = primera')
let i = 0
const rep = cloneRunForRepeat(m.runs[1], { batch: 'SV-003', newRowId: () => `r${++i}` })
ok(rep.batch === 'SV-003' && rep.rendimiento === null && rep.origen === 'e2', 'repetir: batch nuevo, sin rendimiento')
ok(rep.tabla.rows[0].srcRowId === 'a2' && rep.tabla.rows[1].obtained === '', 'repetir: filas enlazadas y obtenido vacío')
const e = runToEntry(rep); e.rows[1] = { ...e.rows[1], obtained: '182' }
const rep2 = applyEntryToRun(rep, e)
ok(Math.round(rep2.rendimiento) === 91, 'rendimiento 91 tras editar')
ok(compareValues(m.runs[0]).catalizador === 'Pd(OAc)2' && compareValues(m.runs[0]).temp === '80', 'comparar: catalizador y T')
ok(migrateToRuns(m) === m, 'idempotente')
console.log(`OK (${n} comprobaciones)`)
