#!/usr/bin/env node
/**
 * Prueba del batch de las ejecuciones. Carpetas TEMPORALES.
 *   - una ejecución NUEVA lleva el prefijo de quien la crea (lo da el servidor);
 *   - las antiguas (SV-…) no se renumeran;
 *   - en la cabecera, las ejecuciones salen ordenadas por fecha.
 *   node scripts/test-batch-ejecuciones.mjs [--dejar]
 */
import fs from 'node:fs'
import path from 'node:path'
import { contador, carpetaTemporal, arrancarServidor, limpiar, invitarYEntrar, ROOT } from './lib/servidor-prueba.mjs'

const ok = contador()
const KEEP = process.argv.includes('--dejar')
globalThis.localStorage ||= { getItem: () => null, setItem: () => {}, removeItem: () => {} }
const { runsByDate } = await import('../src/lib/runs.js')

const runs = [
  { id: 'a', batch: 'SV-001', fecha: '2026-03-10' },
  { id: 'b', batch: 'SV-002', fecha: '2026-01-05' },
  { id: 'c', batch: 'MFG-001', fecha: '2026-02-01' },
  { id: 'd', batch: 'MFG-002' },
]
const orden = runsByDate(runs)
ok(orden.filter(x => x.run.fecha).map(x => x.run.id).join() === 'b,c,a', 'las ejecuciones con fecha salen de la más antigua a la más nueva')
ok(orden.find(x => x.run.id === 'a').index === 0 && orden.find(x => x.run.id === 'c').index === 2, 'cada una conserva su posición original')
ok(runsByDate([{ id: 'x', fecha: '2026-01-01' }, { id: 'y', fecha: '2026-01-01' }]).map(x => x.run.id).join() === 'x,y', 'misma fecha: el orden de siempre')

const ctx = fs.readFileSync(path.join(ROOT, 'src/store/AppContext.jsx'), 'utf8')
ok(/takeRunBatch = useCallback\(async[\s\S]{0,400}\/batch\/siguiente/.test(ctx), 'en modo local, «Repetir reacción» pide el batch al servidor (/batch/siguiente)')
const canvas = fs.readFileSync(path.join(ROOT, 'src/components/Canvas.jsx'), 'utf8')
ok(/sortedHeaderRuns\.map/.test(canvas), 'la cabecera pinta las ejecuciones ordenadas por fecha')

const c = carpetaTemporal()
const srv = await arrancarServidor(c)
try {
  const ada = srv.cliente()
  await ada.api('POST', '/auth/primer-admin', { email: 'ada.lovelace@example.org', password: 'example-pass-ada', full_name: 'Jane Tess Roe' }, { expect: 200 })
  const maria = await invitarYEntrar(srv, ada, { email: 'maria@lab.es', nombre: 'María Fernández García' })
  const P = (await ada.db({ table: 'pages', op: 'insert', values: { title: 'Antigua', batch_id: 'SV-001' }, returning: true })).data[0].id
  const viejas = [{ id: 'r1', batch: 'SV-001', fecha: '2026-01-01', tabla: { rows: [] }, condiciones: {} }, { id: 'r2', batch: 'SV-002', fecha: '2026-01-02', tabla: { rows: [] }, condiciones: {} }]
  await ada.db({ table: 'tabs_data', op: 'insert', values: { page_id: P, tab_type: 'reaction-data', frag_idx: -1, data: { runs: viejas, activeRunId: 'r1' } } })
  const sig = async (cl) => (await cl.api('POST', '/batch/siguiente', {}, { expect: 200 })).body.batch
  ok(await sig(ada) === 'JTR-001', 'una ejecución nueva de Ada lleva su prefijo (JTR-001), no SV')
  ok(await sig(maria) === 'MFG-001', 'y la de María, el suyo (MFG-001)')
  const tabs = (await ada.db({ table: 'tabs_data', op: 'select', filters: [{ col: 'page_id', op: 'eq', val: P }] })).data
  const batches = tabs.flatMap(t => (t.data?.runs || []).map(r => r.batch)).join()
  ok(batches === 'SV-001,SV-002', 'las ejecuciones antiguas (SV-001, SV-002) no se renumeran')
} finally {
  await srv.parar()
  limpiar(c.tmp, KEEP)
}
console.log(`\nOK (${ok.total()} comprobaciones)`)
