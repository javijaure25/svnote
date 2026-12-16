#!/usr/bin/env node
/**
 * Prueba del generador de la SI: un producto completo y otro con datos que faltan.
 *   node scripts/test-si.mjs
 */
import { normalizeProduct, buildSI, wrapSI } from '../src/lib/si.js'

let n = 0
const ok = (c, m) => { if (!c) { console.error(`FALLO: ${m}`); process.exit(1) } n++; console.log(`  ✓ ${m}`) }
const strip = (h) => h.replace(/<[^>]+>/g, '')

// 3a: completo (sólido, con mp, ¹H, ¹³C y HRMS)
const completo = normalizeProduct({
  entry: {
    id: 'p1', label: '3a', smiles: 'COc1ccc(N2CCOCC2)cc1', yield: '91',
    charData: {
      fields: { rf: '0.35 (hexane/EtOAc 4:1)', hrms_ionization: 'ESI', hrms_ion: '[M+H]+', hrms_formula: 'C11H16NO2', hrms_calc: '194.1176', hrms_found: '194.1179' },
      extraFields: [{ optKey: 'appearance', value: 'white solid' }, { optKey: 'mp', value: '72–74 °C' }],
    },
    nmrData: { nmrText: { '¹H': '6.88 (d, J = 9.1 Hz, 2H), 3.86 (t, 4H)', '¹³C': '13C NMR (101 MHz, CDCl3) δ 154.0, 145.6, 117.9' }, frequencies: { '¹H': '400', '¹³C': '101' }, solvents: { '¹H': 'CDCl3' } },
  },
  amounts: { limName: '1a', limMg: 187.0, limMmol: 1.0, obtMg: 175.9 },
  name: '4-(4-methoxyphenyl)morpholine',
})

// 3b: le faltan ¹³C, HRMS, Rf y el nombre; lleva flúor y no tiene ¹⁹F; aceite (no pide mp)
const incompleto = normalizeProduct({
  entry: {
    id: 'p2', label: '3b', smiles: 'FC(F)(F)c1ccc(N2CCOCC2)cc1', yield: '64',
    charData: { fields: {}, extraFields: [{ optKey: 'appearance', value: 'colorless oil' }] },
    nmrData: { nmrText: { '¹H': '7.50 (d, J = 8.7 Hz, 2H)' }, frequencies: {} },
  },
  amounts: { limName: '1b', limMg: 225.0, limMmol: 1.0, obtMg: 148.0 },
})

const en = buildSI({ reactionName: 'Buchwald–Hartwig', procedureText: 'An oven-dried vial was charged with Pd(OAc)2 (2 mol %).', products: [completo, incompleto], lang: 'en', images: { p1: 'data:image/png;base64,AAAA' } })
const t = strip(en.html)

ok(t.includes('General Procedure A') && t.includes('An oven-dried vial was charged'), 'título del procedimiento general y su texto')
ok(t.includes('3a · 4-(4-methoxyphenyl)morpholine'), 'etiqueta y nombre del producto')
ok(en.html.includes('<img src="data:image/png;base64,AAAA"'), 'estructura incrustada como PNG')
ok(t.includes('Following General Procedure A, 1a (187.0 mg, 1.00 mmol) afforded 3a (175.9 mg, 91%) as a white solid.'), 'frase de procedimiento de 3a')
ok(t.includes('Rf = 0.35 (hexane/EtOAc 4:1); mp 72–74 °C; ¹H NMR (400 MHz, CDCl₃) δ 6.88'), 'Rf, mp y ¹H NMR (frecuencia y disolvente del espectro, CDCl₃ con subíndice)')
// El texto pegado va tal cual, con superíndices y subíndices (13C → ¹³C, CDCl3 → CDCl₃) y sin repetir la cabecera
ok(t.includes('; ¹³C NMR (101 MHz, CDCl₃) δ 154.0, 145.6, 117.9;') && !/¹³C NMR \(101 MHz, CDCl₃\) δ ¹³C/.test(t) && t.includes('HRMS (ESI) m/z: [M + H]⁺ calcd for C₁₁H₁₆NO₂ 194.1176; found 194.1179.'), '¹³C NMR y HRMS (calcd / found) de 3a')
ok(!en.missing.find(m => m.id === 'p1'), '3a no tiene datos que falten')

ok(t.includes('Following General Procedure A, 1b (225.0 mg, 1.00 mmol) afforded 3b (148.0 mg, 64%) as a colorless oil.'), 'frase de procedimiento de 3b')
ok(t.includes('¹H NMR ([MISSING: frequency ¹H], [MISSING: solvent ¹H]) δ 7.50'), '3b: sin frecuencia ni disolvente → [MISSING: frequency ¹H], [MISSING: solvent ¹H]')
for (const tag of ['[MISSING: name]', '[MISSING: Rf]', '[MISSING: ¹³C NMR]', '[MISSING: ¹⁹F NMR]', '[MISSING: HRMS]', '[MISSING: structure]']) {
  ok(t.includes(tag), `3b muestra ${tag}`)
}
ok(!t.includes('[MISSING: mp]'), 'no pide mp a un aceite')
ok(en.html.includes('class="si-missing"'), 'las marcas llevan la clase que las pinta en rojo')
ok(en.summary === 'Missing data in 1 product' && en.missing.find(m => m.id === 'p2').items.length === 8, 'resumen «Missing data in 1 product» con 8 datos')

const es = buildSI({ procedureText: '', products: [completo, incompleto], lang: 'es' })
const ts = strip(es.html)
ok(ts.includes('Siguiendo el procedimiento general A, 1a (187,0 mg, 1,00 mmol) dio 3a (175,9 mg, 91 %) como sólido blanco.'), 'castellano: coma decimal y «sólido blanco»')
ok(ts.includes('p.f. 72–74 °C') && ts.includes('RMN de ¹H (400 MHz, CDCl₃) δ 6,88') && ts.includes('EMAR (ESI) m/z: [M + H]⁺ calculado para C₁₁H₁₆NO₂ 194,1176; encontrado 194,1179.'), 'castellano: p.f., RMN de ¹H y EMAR')
ok(ts.includes('[FALTA: procedimiento general]') && ts.includes('[FALTA: RMN de ¹³C]'), 'castellano: [FALTA: …]')

const word = wrapSI(en.html, { mode: 'word' })
ok(word.startsWith('<html xmlns:o="urn:schemas-microsoft-com:office:office"') && word.includes('w:WordDocument'), 'documento de Word con la cabecera de Office')
const print = wrapSI(en.html, { mode: 'print' })
ok(print.includes('@page { size: A4; margin: 2cm; }') && print.includes('break-inside: avoid'), 'impresión: A4, márgenes de 2 cm y productos sin partir')

// Un texto que ya empieza por δ (o por «1H NMR») no recibe cabecera
const delta = buildSI({ products: [normalizeProduct({ entry: { id: 'd', label: '9', smiles: 'CCO', nmrData: { nmrText: { '¹H': 'δ 1.22 (t, 3H)' } } } })] })
ok(strip(delta.html).includes('; δ 1.22 (t, 3H);') && !strip(delta.html).includes('NMR ([MISSING: frequency'), 'texto que empieza por δ: sin cabecera ni marcas de frecuencia')
// Rf sin eluyente y HRMS sin ionización ni aducto → se marcan
const half = buildSI({ products: [normalizeProduct({ entry: { id: 'h', label: '7', smiles: 'CCO', charData: { fields: { rf: '0.42', hrms_formula: 'C2H7O', hrms_calc: '47.0491', hrms_found: '47.0489' } } } })] })
const th = strip(half.html)
ok(th.includes('Rf = 0.42 ([MISSING: eluent])'), 'Rf sin eluyente → [MISSING: eluent]')
ok(th.includes('HRMS ([MISSING: HRMS ionization]) m/z: [MISSING: HRMS adduct] calcd for C₂H₇O 47.0491; found 47.0489'), 'HRMS sin técnica de ionización ni aducto → marcados')
// P y B: se piden ³¹P y ¹¹B; Br y Pd no cuentan
const pb = buildSI({ products: [
  normalizeProduct({ entry: { id: 'q1', label: '8a', smiles: 'c1ccc(P(c2ccccc2)c2ccccc2)cc1' } }),
  normalizeProduct({ entry: { id: 'q2', label: '8b', smiles: 'OB(O)c1ccc(Br)cc1' } }),
  normalizeProduct({ entry: { id: 'q3', label: '8c', smiles: 'Brc1ccccc1' } }),
] })
const tp = strip(pb.html)
ok(tp.includes('[MISSING: ³¹P NMR]') && tp.includes('[MISSING: ¹¹B NMR]'), 'molécula con P pide ³¹P NMR; con B pide ¹¹B NMR')
const q3 = pb.missing.find(m => m.id === 'q3').items
ok(!q3.includes('³¹P NMR') && !q3.includes('¹¹B NMR'), 'Br no cuenta como boro')
const withP = buildSI({ products: [normalizeProduct({ entry: { id: 'q4', label: '8d', smiles: 'CP(C)C', nmrData: { nmrText: { '³¹P': '-62.1' }, frequencies: { '³¹P': '162' }, solvents: { '³¹P': 'CDCl3' } } } })] })
ok(strip(withP.html).includes('³¹P NMR (162 MHz, CDCl₃) δ -62.1'), 'con dato de ³¹P: «³¹P NMR (162 MHz, CDCl₃) δ …»')

{
  const { prettyPasted } = await import('../src/lib/si.js')
  ok(prettyPasted('1H NMR (400 MHz, CDCl3) δ 3.80 (s, 3H, OCH3)') === '¹H NMR (400 MHz, CDCl₃) δ 3.80 (s, 3H, OCH₃)' && prettyPasted('13C{1H} NMR (DMSO-d6)') === '¹³C{¹H} NMR (DMSO-d₆)', 'línea pegada: ¹H, ¹³C{¹H}, CDCl₃, OCH₃ y DMSO-d₆ (sin tocar «3H» ni «J = 8.4 Hz»)')
  const pIr = normalizeProduct({ entry: { id: 'i1', label: '9a', irData: { irText: '3320, 1715, 1605' }, msData: { msText: '(ESI) m/z: [M+H]+ calcd for C11H16NO2 194.1176; found 194.1179' } } })
  const h = buildSI({ products: [pIr] }).html.replace(/<[^>]+>/g, '')
  ok(h.includes('IR 3320, 1715, 1605 cm⁻¹') && h.includes('HRMS (ESI) m/z: [M + H]⁺ calcd for C₁₁H₁₆NO₂ 194.1176; found 194.1179'), 'IR y HRMS pegados: con «IR … cm⁻¹» y «HRMS» delante si faltan, aducto y subíndices')
  const pIr2 = normalizeProduct({ entry: { id: 'i2', label: '9b', irData: { irText: 'IR (ATR) ν 1715 cm-1' }, msData: { msText: 'HRMS (EI) m/z: M+ calcd 135.0684' } } })
  const h2 = buildSI({ products: [pIr2], lang: 'es' }).html.replace(/<[^>]+>/g, '')
  ok(h2.includes('IR (ATR) ν 1715 cm⁻¹') && !h2.includes('IR IR') && h2.includes('HRMS (EI) m/z') && !h2.includes('EMAR HRMS'), 'si ya traen su cabecera, no se repite')
}
console.log(`\nOK (${n} comprobaciones)`)
