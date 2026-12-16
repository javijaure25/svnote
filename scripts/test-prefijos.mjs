#!/usr/bin/env node
/**
 * Prueba del prefijo de batch por iniciales. Carpetas TEMPORALES.
 *   node scripts/test-prefijos.mjs [--dejar]
 */
import fs from 'node:fs'
import path from 'node:path'
import { contador, carpetaTemporal, arrancarServidor, limpiar, invitarYEntrar } from './lib/servidor-prueba.mjs'
import { iniciales, prefijoLibre, normPrefijo } from '../server/prefijos.mjs'
import { paginaEjemplo, ID_REACCION } from './lib/ejemplos.mjs'

const ok = contador()
const KEEP = process.argv.includes('--dejar')

ok(iniciales('María Fernández García') === 'MFG', 'María Fernández García → MFG')
ok(iniciales('Jane Tess Roe') === 'JTR', 'Jane Tess Roe → JTR')
ok(iniciales('Jane de la Tess y Roe') === 'JTR', 'sin partículas: Jane de la Tess y Roe → JTR')
ok(iniciales('Ana del Castillo de los Ríos') === 'ACR', 'Ana del Castillo de los Ríos → ACR')
ok(iniciales('Íñigo Núñez-Ávila') === 'INA', 'sin tildes: Íñigo Núñez-Ávila → INA')
ok(iniciales('', 'lucia.p@lab.es') === 'LUC', 'sin nombre: del email (LUC)')
ok(normPrefijo(' mfg-2 ') === 'MFG2', 'el prefijo se normaliza (mayúsculas, solo letras y números)')
ok(prefijoLibre('MFG', new Set(['MFG'])) === 'MFG2' && prefijoLibre('MFG', new Set(['MFG', 'MFG2'])) === 'MFG3' && prefijoLibre('ABC', new Set(['MFG'])) === 'ABC', 'si está cogido, el siguiente libre: MFG2, MFG3…')

const c1 = carpetaTemporal()
let srv = await arrancarServidor(c1)
try {
  const ada = srv.cliente()
  await ada.api('POST', '/auth/primer-admin', { email: 'ada.lovelace@example.org', password: 'example-pass-ada', full_name: 'Jane Tess Roe' }, { expect: 200 })
  const maria = await invitarYEntrar(srv, ada, { email: 'maria@lab.es', nombre: 'María Fernández García' })
  const manuel = await invitarYEntrar(srv, ada, { email: 'manuel@lab.es', nombre: 'Manuel Fuentes Gil' })
  const perfil = async (c) => (await c.db({ table: 'profiles', op: 'select', filters: [{ col: 'id', op: 'eq', val: c.id || (await c.yo()).id }] })).data[0]
  ok((await perfil(ada)).batch_prefix === 'JTR', 'el admin recibe sus iniciales (JTR)')
  ok((await perfil(maria)).batch_prefix === 'MFG', 'cada persona invitada, las suyas (MFG)')
  ok((await perfil(manuel)).batch_prefix === 'MFG2', 'mismas iniciales que alguien del lab → el siguiente libre (MFG2)')

  const sig = async (c) => (await c.api('POST', '/batch/siguiente', {}, { expect: 200 })).body.batch
  ok(await sig(ada) === 'JTR-001' && await sig(ada) === 'JTR-002' && await sig(maria) === 'MFG-001' && await sig(manuel) === 'MFG2-001', 'formato PREFIJO-NNN con un contador por persona')

  // «Usar como base»: el batch nuevo es de quien la crea
  const P = (await ada.db({ table: 'pages', op: 'insert', values: { title: 'Suzuki', batch_id: 'JTR-002' }, returning: true })).data[0].id
  await ada.db({ table: 'tabs_data', op: 'insert', values: { page_id: P, tab_type: 'reaction-data', frag_idx: -1, data: { runs: [{ id: 'r1', batch: 'JTR-002', tabla: { rows: [] }, condiciones: {} }], activeRunId: 'r1' } } })
  const copia = (await maria.api('POST', `/paginas/${P}/base`, { partes: { esquema: true, condiciones: true } }, { expect: 201 })).body
  ok(copia.batch_id === 'MFG-002', '«Usar como base» usa el prefijo de quien crea la página (MFG-002)')

  // Cambiar el prefijo en Ajustes: único y sin repetir números
  const upd = (c, values) => c.api('POST', '/db', { table: 'profiles', op: 'update', values, filters: [{ col: 'id', op: 'eq', val: c.id }] })
  ada.id = (await ada.yo()).id
  const r409 = await upd(ada, { batch_prefix: 'mfg' })
  ok(r409.status === 409 && /MFG3/.test(r409.body.error), 'un prefijo de otra persona: 409 y propone el siguiente libre (MFG3)')
  ok((await upd(ada, { batch_prefix: 'JT' })).status === 200 && await sig(ada) === 'JT-001', 'cambiar a un prefijo libre empieza su propio contador (JT-001)')
  await upd(ada, { batch_prefix: 'JTR' })
  ok(await sig(ada) === 'JTR-003', 'volver al prefijo de antes sigue donde iba: JTR-003 (nunca se repite)')
  await upd(ada, { next_batch_number: 1 })
  ok(await sig(ada) === 'JTR-004', 'el contador no se puede bajar')
  await upd(ada, { batch_prefix: '' })
  ok((await perfil(ada)).batch_prefix === 'JTR', 'un prefijo vacío no quita el que había')
} finally {
  await srv.parar()
  limpiar(c1.tmp, KEEP)
}

const c2 = carpetaTemporal()
fs.writeFileSync(path.join(c2.datos, 'usuarios.json'), JSON.stringify({
  formato: 'svnote-usuarios', version: 1, laboratorio: { id: 'local', name: 'Lab' },
  usuarios: [
    { id: 'u-ana', email: 'ana@lab.es', role: 'admin', blocked: false, created_at: '2026-01-01T00:00:00Z', perfil: { full_name: 'Ana Belén de la Cruz', batch_prefix: 'SV', next_batch_number: 3 } },
    { id: 'u-pepe', email: 'pepe@lab.es', role: 'member', blocked: false, created_at: '2026-01-02T00:00:00Z', perfil: { full_name: 'Pepe Ruiz', batch_prefix: 'PR' } },
  ],
}))
fs.mkdirSync(path.join(c2.datos, 'paginas'))
fs.writeFileSync(path.join(c2.datos, 'paginas', `${ID_REACCION}.svnote.json`), JSON.stringify(paginaEjemplo({ autor: 'u-ana', parent_id: null, batch: 'SV-001' })))
srv = await arrancarServidor(c2)
try {
  const usuarios = JSON.parse(fs.readFileSync(path.join(c2.datos, 'usuarios.json'), 'utf8')).usuarios
  const ana = usuarios.find(u => u.id === 'u-ana'), pepe = usuarios.find(u => u.id === 'u-pepe')
  ok(ana.perfil.batch_prefix === 'ABC', 'migración: quien tenía «SV» pasa a sus iniciales (Ana Belén de la Cruz → ABC)')
  ok(pepe.perfil.batch_prefix === 'PR', 'quien ya tenía su propio prefijo lo conserva')
  const lab = JSON.parse(fs.readFileSync(path.join(c2.datos, 'laboratorio.json'), 'utf8'))
  ok(lab.migracion_prefijos?.batches_sv_existentes === 2 && lab.migracion_prefijos.cambios.length === 1, 'queda anotado en laboratorio.json cuántos batch SV-… había (2) y a quién se cambió')
  const pg = JSON.parse(fs.readFileSync(path.join(c2.datos, 'paginas', `${ID_REACCION}.svnote.json`), 'utf8'))
  ok(pg.batch_id === 'SV-001' && pg.tabs[0].data.runs[1].batch === 'SV-002', 'los batch SV-… que ya existían NO se renumeran')
  ok(ana.perfil.contadores_batch?.SV === 3 && ana.perfil.next_batch_number === 1, 'el contador de SV se guarda (por si vuelve a SV) y ABC empieza en 1')
} finally {
  await srv.parar()
  limpiar(c2.tmp, KEEP)
}
console.log(`\nOK (${ok.total()} comprobaciones)`)
