#!/usr/bin/env node
/**
 * Prueba del «informe» de una página: lo que pinta la vista de solo
 * lectura de las páginas ajenas y lo que usan las exportaciones.
 *   node scripts/test-informe.mjs
 */
import { buildPageReport, bestYield, svgToDataUrl, findAttachments } from '../src/lib/pageReport.js'
import { contador } from './lib/servidor-prueba.mjs'
import { paginaEjemplo } from './lib/ejemplos.mjs'

const ok = contador()
const page = paginaEjemplo()
const r = buildPageReport(page, { personName: (id) => (id === 'u-marta' ? 'Marta' : '?'), fragmentLabel: (i) => `Mol ${i}` })

ok(r.title === 'Acoplamiento de Suzuki' && r.batch === 'MFG-001' && r.autorNombre === 'Marta', 'cabecera: título, batch y autor')
ok(r.esquemaSvg.startsWith('<svg') && svgToDataUrl(r.esquemaSvg).startsWith('data:image/svg+xml'), 'esquema como imagen (data URL, nunca HTML incrustado)')
ok(r.ejecuciones.length === 2, 'ejecuciones: las dos visibles (no la de la papelera)')
ok(r.ejecuciones[0].label === 'MFG-001' && r.ejecuciones[1].label === 'Escala', 'etiqueta de cada ejecución')
const f = r.ejecuciones[0].filas
ok(f.length === 3 && f[1].rol === 'limitante' && f[1].eq === '1.00' && f[0].eq === '1.20', 'tabla de estequiometría con mmol y eq')
ok(r.ejecuciones[0].condiciones.map(c => c.value).join('|') === '80 °C|12 h|N₂', 'condiciones (temperatura, tiempo y extras)')
ok(bestYield(r) === 91, 'mejor rendimiento')
ok(r.caracterizacion.length === 1 && r.caracterizacion[0].donde === 'Mol 2' && r.caracterizacion[0].campos.length === 4, 'caracterización con la molécula')
ok(r.procedimiento.startsWith('En un matraz') && r.notas === 'Repetir con K₃PO₄.', 'procedimiento y notas (sin la pestaña borrada)')
ok(r.adjuntos.length === 2 && r.adjuntos.find(a => a.name === '1H.jdx')?.pestana === 'RMN' && r.adjuntos.find(a => a.name === '1H.jdx')?.donde === 'Mol 2', 'adjuntos y espectros, con su pestaña y su molécula')
ok(r.otras.some(o => o.tab_type === 'rmn' && o.campos.some(c => c.value === 'CDCl3')), 'pestañas de análisis: sus datos también se ven')
ok(!JSON.stringify(r).includes('NO DEBE SALIR'), 'nada de las pestañas borradas')
ok(findAttachments({ a: [{ b: { name: 'x.pdf', path: 'p' } }] }).length === 1, 'busca adjuntos a cualquier profundidad')
console.log(`\nOK (${ok.total()} comprobaciones)`)
