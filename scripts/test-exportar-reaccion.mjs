#!/usr/bin/env node
/**
 * Prueba de exportar una reacción, sin navegador:
 *   - cada ejecución lleva SU tabla, SUS condiciones y SU procedimiento (nunca el de otra);
 *   - el CSV tiene una fila por reactivo y ejecución, y sale vacío si no hay datos.
 *   node scripts/test-exportar-reaccion.mjs
 */
import { contador } from './lib/servidor-prueba.mjs'
import { runProcedure, getRuns } from '../src/lib/runs.js'
import { buildPageReport } from '../src/lib/pageReport.js'
import { runsToCsv, csvFileName } from '../src/lib/export/csv.js'

const ok = contador()
const fila = (id, name, amount, extra = {}) => ({ id, name, amount, unit: 'mg', mw: '100', ...extra })
const data = {
  activeRunId: 'r1',
  runs: [
    { id: 'r1', batch: 'AL-001', fecha: '2026-12-01', tabla: { rows: [fila('a', 'Anisol', '100', { isLimiting: true }), fila('b', 'BINAP', '10')] }, condiciones: { temp: '80', time: '12', extras: [] } },
    { id: 'r2', batch: 'AL-002', fecha: '2026-12-02', tabla: { rows: [fila('a', 'Anisol', '200', { isLimiting: true }), fila('c', 'XPhos', '20')] }, condiciones: { temp: '100', time: '16', extras: [{ id: 'x', key: 'solvent', label: 'Solvent', value: 'Tolueno' }] } },
    { id: 'r3', batch: 'AL-003', fecha: '2026-12-03', tabla: { rows: [fila('a', 'Anisol', '50')] }, condiciones: { temp: '', time: '' }, notas: 'Notas antiguas de r3' },
  ],
}
const proc = { text: 'Procedimiento general', porEjecucion: { r2: 'Procedimiento de AL-002 con XPhos' } }

const [r1, r2, r3] = getRuns(data)
ok(runProcedure(proc, r2) === 'Procedimiento de AL-002 con XPhos', 'la ejecución 2 tiene SU procedimiento')
ok(runProcedure(proc, r1) === '', 'la ejecución 1 no toma el procedimiento de otra ni el general')
ok(runProcedure(proc, r3) === 'Notas antiguas de r3', 'formato antiguo: vale run.notas')

const page = { id: 'p', title: 'Buchwald', tabs: [
  { id: 't1', tab_type: 'reaction-data', frag_idx: -1, data },
  { id: 't2', tab_type: 'procedure', frag_idx: -1, data: proc },
] }
const rep = buildPageReport(page)
const e = Object.fromEntries(rep.ejecuciones.map(x => [x.batch, x]))
ok(rep.ejecuciones.length === 3, 'el informe tiene las 3 ejecuciones')
ok(e['AL-002'].notas.includes('XPhos') && e['AL-002'].filas.some(f => f.nombre === 'XPhos') && !e['AL-002'].filas.some(f => f.nombre === 'BINAP'), 'AL-002: su tabla (XPhos) y su procedimiento, sin datos de AL-001')
ok(e['AL-001'].notas === '' && e['AL-001'].condiciones.some(c => c.value === '80 °C'), 'AL-001: sus condiciones (80 °C) y sin procedimiento ajeno')
ok(e['AL-002'].condiciones.some(c => c.value === 'Tolueno'), 'AL-002: sus condiciones extra (disolvente)')
ok(rep.procedimiento === 'Procedimiento general', 'el procedimiento general va aparte')

const csv = runsToCsv(data)
const lineas = csv.replace(/^﻿/, '').split('\r\n')
ok(csv.startsWith('﻿') && lineas.length === 1 + 5, 'CSV: cabecera + una fila por reactivo y ejecución (5)')
ok(lineas[0].split(';').length === lineas[1].split(';').length, 'CSV: todas las filas con las mismas columnas')
const xphos = lineas.find(l => l.includes('XPhos'))
ok(xphos.includes('"AL-002"') && xphos.includes('"100 °C"') && xphos.includes('Tolueno'), 'CSV: la fila de XPhos lleva su ejecución y sus condiciones')
ok(!lineas.find(l => l.includes('BINAP')).includes('AL-002'), 'CSV: BINAP solo en AL-001')
ok(runsToCsv({ runs: [] }) === '' && runsToCsv(null) === '', 'sin ejecuciones: vacío (la app avisa en vez de no hacer nada)')
ok(/^Buchwald-Hartwig-2026-12-10\.csv$/.test(csvFileName('Buchwald/Hartwig', new Date('2026-12-10T10:00:00Z'))), 'nombre del archivo sin caracteres raros')

console.log(`\nOK (${ok.total()} comprobaciones)`)
