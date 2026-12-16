#!/usr/bin/env node
/**
 * Detalles (sin navegador):
 *   - ejemplo de «Fórmula del ion» calculado para la molécula y el ion elegido;
 *   - la SI no marca como que faltan el aducto ni la fórmula si se escribieron junto al valor del HRMS;
 *   - «Aparece en» da el rendimiento real de la ejecución.
 *   node scripts/test-detalles.mjs
 */
import { contador } from './lib/servidor-prueba.mjs'
import { ionFormula } from '../src/lib/formula.js'
import { splitHrms, buildSI, normalizeProduct } from '../src/lib/si.js'
import { findProductOccurrences } from '../src/lib/productIndex.js'
import { getDemoCanvas } from '../src/store/demoData.js'

const ok = contador()
ok(ionFormula('C11H15NO2', '[M+H]⁺') === 'C₁₁H₁₆NO₂⁺', 'fórmula del ion [M+H]⁺ de la molécula (no un ejemplo de otro compuesto)')
ok(ionFormula('C11H15NO2', '[M–H]⁻') === 'C₁₁H₁₄NO₂⁻' && ionFormula('C11H15NO2', '[M+Na]+') === 'C₁₁H₁₅NNaO₂⁺', '[M–H]⁻ y [M+Na]⁺')
ok(ionFormula('C11H15NO2', 'algo raro') === '' && ionFormula('', '[M+H]+') === '', 'si no lo entiende, vacío (sale el ejemplo genérico)')

const h = splitHrms({ hrms_calc: '194.1176 [M+H]⁺ (C₁₁H₁₆NO₂)', hrms_found: '194.1180' })
ok(h.ion === '[M+H]⁺' && h.formula === 'C₁₁H₁₆NO₂' && h.calc === '194.1176' && h.found === '194.1180', 'HRMS escrito junto: se separan aducto, fórmula y valor')
const p = normalizeProduct({ entry: { id: 'e', label: '3a', smiles: 'COc1ccc(N2CCOCC2)cc1', charData: { fields: { rf: '0.35 (hexano/AcOEt 4:1)', hrms_calc: '194.1176 [M+H]⁺ (C₁₁H₁₆NO₂)', hrms_found: '194.1180', hrms_ionization: 'ESI' } } } })
const si = buildSI({ products: [p], lang: 'es' })
const falta = si.missing.find(m => m.id === 'e')?.items || []
ok(!falta.some(x => /aducto|adduct|fórmula|formula/i.test(x)), 'la SI no pide el aducto ni la fórmula que ya están')

// «Aparece en»: rendimiento de la ejecución, aunque la fila del producto no tenga SMILES
const molfile = getDemoCanvas()
const page = { id: 'p1', title: 'Buchwald', children: [] }
const tabs = { 'p1::-1': [{ type: 'reaction-data', data: { runs: [
  { id: 'r1', rendimiento: 77, tabla: { rows: [{ role: 'producto', name: '3a' }] } },
  { id: 'r2', rendimiento: 91, tabla: { rows: [{ role: 'producto', name: '3a' }] } },
] } }] }
const occ = findProductOccurrences({ targetSmiles: 'COc1ccc(N2CCOCC2)cc1', pages: [page], getCanvas: () => molfile, getTabsForFrag: (id, f) => tabs[`${id}::${f}`] || [] })
ok(occ.length >= 1 && occ[0].yieldPct === 91, `«Aparece en»: 91 % (el mejor rendimiento real), no «—» (${occ.map(o => o.yieldPct).join(', ')})`)

console.log(`\nOK (${ok.total()} comprobaciones)`)
