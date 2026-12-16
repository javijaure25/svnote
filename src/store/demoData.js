import OCL from 'openchemlib'

function svgFromSmiles(smiles, w = 180, h = 140) {
  if (!smiles) return ''
  try {
    const mol = OCL.Molecule.fromSmiles(smiles)
    mol.inventCoordinates()
    return mol.toSVG(w, h)
  } catch { return '' }
}

function mfFromSmiles(smiles) {
  if (!smiles) return ''
  try {
    const mol = OCL.Molecule.fromSmiles(smiles)
    mol.inventCoordinates()
    return mol.toMolfile()
  } catch { return '' }
}

import { DEMO_PAGE_1_ID, DEMO_PROJECT_ID } from './demoIds.js'
export { DEMO_PAGE_1_ID, DEMO_PROJECT_ID }

// Reacción de la demo (Buchwald-Hartwig): 4-bromoanisol + morfolina → 4-(4-metoxifenil)morfolina.
// Se genera una vez con OpenChemLib.
let demoCanvasCache = null
export function getDemoCanvas() {
  if (demoCanvasCache !== null) return demoCanvasCache
  try {
    const mols = ['COc1ccc(Br)cc1', 'C1COCCN1', 'COc1ccc(N2CCOCC2)cc1'].map(smi => {
      const m = OCL.Molecule.fromSmiles(smi)
      m.inventCoordinates()
      return m
    })
    demoCanvasCache = OCL.Reaction.fromMolecules(mols, 2).toRxn()
  } catch (e) {
    console.error('[demo] No se pudo generar la reacción de demo:', e)
    demoCanvasCache = ''
  }
  return demoCanvasCache
}

// ── NMR JCAMP ─────────────────────────────────────────────────────────────

function buildDemoNMRJcamp() {
  const N = 2000
  const XMIN = 0.0, XMAX = 10.0
  const dx = (XMAX - XMIN) / (N - 1)
  const SIG = 0.008

  const PEAKS = [
    [6.9613, 67], [6.9387, 67],
    [6.8913, 67], [6.8687, 67],
    [3.8817, 44], [3.8700, 89], [3.8583, 44],
    [3.8000, 100],
    [3.1417, 44], [3.1300, 89], [3.1183, 44],
  ]

  const y = []
  for (let i = 0; i < N; i++) {
    const x = XMIN + i * dx
    let v = 0
    for (const [c, h] of PEAKS) {
      const d = x - c
      v += h * Math.exp(-(d * d) / (2 * SIG * SIG))
    }
    y.push(Math.round(v))
  }

  const PER_LINE = 12
  const dataLines = []
  for (let i = 0; i < N; i += PER_LINE) {
    const xStr = (XMIN + i * dx).toFixed(4)
    dataLines.push(`${xStr} ${y.slice(i, i + PER_LINE).join(' ')}`)
  }

  return [
    '##TITLE= 1H NMR of 4-(4-methoxyphenyl)morpholine',
    '##JCAMP-DX= 5.00',
    '##DATA TYPE= NMR SPECTRUM',
    '##ORIGIN= SVNote Demo',
    '##OWNER= SVNote',
    '##$SOLVENT= CDCl3',
    '##$OBSERVEFREQUENCY= 400.13',
    '##XUNITS= PPM',
    '##YUNITS= ARBITRARY UNITS',
    '##XFACTOR= 1.0',
    '##YFACTOR= 1.0',
    `##FIRSTX= ${XMIN}`,
    `##LASTX= ${XMAX}`,
    '##MAXY= 100',
    '##MINY= 0',
    `##NPOINTS= ${N}`,
    '##XYDATA= (X++(Y..Y))',
    ...dataLines,
    '##END=',
  ].join('\n')
}

const DEMO_NMR_JCAMP = buildDemoNMRJcamp()

const DEMO_NMR_FILE = {
  id: 'demo-nmr-file-1',
  name: '1H_NMR_4-methoxyphenylmorpholine.jdx',
  size: DEMO_NMR_JCAMP.length,
  kind: 'jcamp',
  dataUrl: 'data:chemical/x-jcamp-dx;base64,' + btoa(unescape(encodeURIComponent(DEMO_NMR_JCAMP))),
  uploadedAt: '2024-03-15T10:30:00Z',
}

const DEMO_NMR_TEXT = '¹H NMR (400 MHz, CDCl₃): δ 6.95 (d, J = 9.0 Hz, 2H, ArH), 6.88 (d, J = 9.0 Hz, 2H, ArH), 3.87 (t, J = 4.7 Hz, 4H, OCH₂), 3.80 (s, 3H, OCH₃), 3.13 (t, J = 4.7 Hz, 4H, NCH₂). ¹³C NMR (101 MHz, CDCl₃): δ 155.7, 148.8, 115.9, 114.9, 67.1, 55.5, 49.4.'

// ── Tab IDs ────────────────────────────────────────────────────────────────

const T = {
  p1_rxn_rd:     'demo-tab-p1-rxn-rd',
  p1_rxn_scope:  'demo-tab-p1-rxn-scope',
  p1_rxn_notes:  'demo-tab-p1-rxn-notes',
  p1_mol_char:   'demo-tab-p1-mol-char',
  p1_mol_rmn:    'demo-tab-p1-mol-rmn',
  p1_mol_hplc:   'demo-tab-p1-mol-hplc',
  p1_mol_biblio: 'demo-tab-p1-mol-biblio',
}

// ── Pages tree ─────────────────────────────────────────────────────────────

export const demoInitialPages = [
  {
    id: DEMO_PROJECT_ID,
    title: 'Buchwald-Hartwig Project',
    icon: '📁',
    children: [
      {
        id: DEMO_PAGE_1_ID,
        title: 'Síntesis de 4-(4-metoxifenil)morfolina',
        icon: '📄',
        children: [],
      },
    ],
  },
]

// ── Row helper ─────────────────────────────────────────────────────────────

function row(id, name, cas, mw, amount, unit, density, role, isLimiting, obtained, obtainedUnit, solventVol) {
  return {
    id, name, cas, smiles: '', cid: '', mw,
    amount, unit, density: density || '',
    obtained: obtained || '', obtainedUnit: obtainedUnit || 'mg',
    solventVol: solventVol || '',
    isLimiting: Boolean(isLimiting), role, extra: {}
  }
}

const RXNCOLS = ['Temp (°C)', 'Tiempo (h)']

const e1rows = [
  row('r1',  '4-bromoanisol',              '104-90-5',    '187.04', '93.5',  'mg', '',      'reactivo',    true,  '',     'mg', ''),
  row('r2',  'Morfolina',                  '110-91-8',    '87.12',  '52.3',  'mg', '1.007', 'reactivo',    false, '',     'mg', ''),
  row('r3',  'Pd(OAc)₂',                  '3375-31-3',   '224.51', '11.2',  'mg', '',      'catalizador', false, '',     'mg', ''),
  row('r4',  'BINAP',                      '98327-87-8',  '622.68', '31.1',  'mg', '',      'ligando',     false, '',     'mg', ''),
  row('r5',  'Cs₂CO₃',                    '534-17-8',    '325.82', '163.0', 'mg', '',      'base',        false, '',     'mg', ''),
  row('r6',  'Tolueno',                    '108-88-3',    '92.14',  '2',     'mL', '0.867', 'disolvente',  false, '',     'mg', '2'),
  row('r7',  '4-(4-metoxifenil)morfolina', '4727-38-4',   '193.24', '',      'mg', '',      'producto',    false, '23.2', 'mg', ''),
]
const e2rows = [
  row('r1b', '4-bromoanisol',              '104-90-5',    '187.04', '93.5',  'mg', '',      'reactivo',    true,  '',     'mg', ''),
  row('r2b', 'Morfolina',                  '110-91-8',    '87.12',  '52.3',  'mg', '1.007', 'reactivo',    false, '',     'mg', ''),
  row('r3b', 'Pd₂dba₃',                   '51364-51-3',  '915.74', '22.9',  'mg', '',      'catalizador', false, '',     'mg', ''),
  row('r4b', 'XPhos',                      '564483-18-7', '476.67', '23.8',  'mg', '',      'ligando',     false, '',     'mg', ''),
  row('r5b', 'Cs₂CO₃',                    '534-17-8',    '325.82', '163.0', 'mg', '',      'base',        false, '',     'mg', ''),
  row('r6b', 'Tolueno',                    '108-88-3',    '92.14',  '2',     'mL', '0.867', 'disolvente',  false, '',     'mg', '2'),
  row('r7b', '4-(4-metoxifenil)morfolina', '4727-38-4',   '193.24', '',      'mg', '',      'producto',    false, '74.5', 'mg', ''),
]
const e3rows = [
  row('r1c', '4-bromoanisol',              '104-90-5',    '187.04', '93.5',  'mg', '',      'reactivo',    true,  '',     'mg', ''),
  row('r2c', 'Morfolina',                  '110-91-8',    '87.12',  '52.3',  'mg', '1.007', 'reactivo',    false, '',     'mg', ''),
  row('r3c', 'Pd(OAc)₂',                  '3375-31-3',   '224.51', '11.2',  'mg', '',      'catalizador', false, '',     'mg', ''),
  row('r4c', 'XPhos',                      '564483-18-7', '476.67', '23.8',  'mg', '',      'ligando',     false, '',     'mg', ''),
  row('r5c', 'K₃PO₄',                     '7778-53-2',   '212.27', '106.0', 'mg', '',      'base',        false, '',     'mg', ''),
  row('r6c', 'Tolueno',                    '108-88-3',    '92.14',  '2',     'mL', '0.867', 'disolvente',  false, '',     'mg', '2'),
  row('r7c', '4-(4-metoxifenil)morfolina', '4727-38-4',   '193.24', '',      'mg', '',      'producto',    false, '88.0', 'mg', ''),
]

// ── Scope entries ──────────────────────────────────────────────────────────

const SCOPE_RAW = [
  ['s1',  '3a', '91', '', 'R = OMe',           'COc1ccc(N2CCOCC2)cc1'],
  ['s2',  '3b', '85', '', 'R = Me',            'Cc1ccc(N2CCOCC2)cc1'],
  ['s3',  '3c', '78', '', 'R = H',             'C1COCCN1c1ccccc1'],
  ['s4',  '3d', '82', '', 'R = CF₃',           'FC(F)(F)c1ccc(N2CCOCC2)cc1'],
  ['s5',  '3e', '88', '', 'R = COMe',          'CC(=O)c1ccc(N2CCOCC2)cc1'],
  ['s6',  '3f', '73', '', 'R = NO₂',           'O=N(=O)c1ccc(N2CCOCC2)cc1'],
  ['s7',  '3g', '79', '', 'R = CN',            'N#Cc1ccc(N2CCOCC2)cc1'],
  ['s8',  '3h', '45', '', 'R = NMe₂',          'CN(C)c1ccc(N2CCOCC2)cc1'],
  ['s9',  '3i', '76', '', 'R = CF₃ (ArCl)',    'FC(F)(F)c1ccc(N2CCOCC2)cc1'],
  ['s10', '3j', '71', '', 'R = COMe (ArCl)',   'CC(=O)c1ccc(N2CCOCC2)cc1'],
  ['s11', '3k', '83', '', 'R = OMe (meta)',    'COc1cccc(N2CCOCC2)c1'],
  ['s12', '3l', '52', '', 'R = OMe (orto)',    'COc1ccccc1N1CCOCC1'],
  ['s13', '3m', '81', '', 'R = 4-piridilo',    'C1COCCN1c1ccncc1'],
  ['s14', '3n', '68', '', 'R = 2-piridilo',    'C1COCCN1c1ccccn1'],
  ['s15', '3o', '85', '', 'R = 5-pirimidilo',  'C1COCCN1c1cnccn1'],
  ['s16', '3p', '86', '', 'R = CHO',           'O=Cc1ccc(N2CCOCC2)cc1'],
  ['s17', '3q', '65', '', 'R = OMe,Me (orto)', 'COc1cc(N2CCOCC2)ccc1C'],
  ['s18', '3r', '88', '', 'R = Ph',            'C1COCCN1c1ccc(-c2ccccc2)cc1'],
  ['s19', '3s', '93', '', 'R = OMe (ArI)',     'COc1ccc(N2CCOCC2)cc1'],
  ['s20', '3t', '77', '', 'R = F',             'Fc1ccc(N2CCOCC2)cc1'],
]

const SCOPE_ENTRIES = SCOPE_RAW.map(([id, label, yieldVal, ee, conditions, smiles], idx) => {
  const base = {
    id, label, yield: yieldVal, ee, conditions, smiles,
    svg: svgFromSmiles(smiles),
    molfile: mfFromSmiles(smiles),
    charData: {},
    nmrData: { text: '', files: [] },
    notesData: { text: '' },
  }
  if (idx === 0) {
    base.charData = {
      fields: {
        rf: '0.35 (hexano/AcOEt 4:1)',
        hrms_calc: '194.1176 [M+H]⁺',
        hrms_found: '194.1180',
      },
      extraFields: [
        { id: 'ef-scope-1', optKey: 'mp',         label: 'Punto de fusión (mp)', value: '51–53 °C',     placeholder: '' },
        { id: 'ef-scope-2', optKey: 'appearance', label: 'Aspecto',              value: 'Sólido blanco', placeholder: '' },
      ],
    }
    base.nmrData = { text: DEMO_NMR_TEXT, files: [DEMO_NMR_FILE] }
    base.notesData = { text: 'Aislado por cromatografía en columna (SiO₂, hexano/AcOEt 4:1). Sólido blanco tras evaporación del disolvente.' }
  }
  return base
})

// ── Tabs ───────────────────────────────────────────────────────────────────

export const demoTabsByFrag = {
  [`${DEMO_PAGE_1_ID}::-1`]: [
    {
      id: T.p1_rxn_rd,
      type: 'reaction-data',
      data: {
        entries: [
          { id: 'entry-demo-1', name: 'Entrada 1 — Pd/BINAP',          collapsed: false, batchId: '', rows: e1rows, extraCols: RXNCOLS },
          { id: 'entry-demo-2', name: 'Entrada 2 — Pd₂dba₃/XPhos',     collapsed: true,  batchId: '', rows: e2rows, extraCols: RXNCOLS },
          { id: 'entry-demo-3', name: 'Entrada 3 — Pd(OAc)₂/XPhos ✓',  collapsed: true,  batchId: '', rows: e3rows, extraCols: RXNCOLS },
        ],
      },
    },
    {
      id: T.p1_rxn_scope,
      type: 'scope',
      data: {
        entries: SCOPE_ENTRIES,
      },
    },
    {
      id: T.p1_rxn_notes,
      type: 'notes',
      data: {
        text: 'A una solución de 4-bromoanisol (93.5 mg, 0.5 mmol, 1.0 equiv.) y morfolina (52.3 mg, 0.6 mmol, 1.2 equiv.) en tolueno seco (2 mL) bajo atmósfera de N₂ se añadieron Pd(OAc)₂ (11.2 mg, 0.05 mmol, 10 mol%), XPhos (23.8 mg, 0.05 mmol, 10 mol%) y K₃PO₄ (106.0 mg, 0.5 mmol, 1.0 equiv.). La mezcla se agitó a 100 °C durante 16 h. Tras enfriamiento a temperatura ambiente, la mezcla se diluyó con AcOEt (10 mL) y se lavó con agua (3 × 5 mL) y salmuera (5 mL). La fase orgánica se secó sobre MgSO₄ anhidro, se filtró y se evaporó a presión reducida. El crudo se purificó por cromatografía en columna (SiO₂, hexano/AcOEt 4:1) obteniéndose el producto como un sólido blanco (88.0 mg, 91%).',
      },
    },
  ],

  [`${DEMO_PAGE_1_ID}::2`]: [ // 3a, el producto (antes estaba por error en 1a, el reactivo)
    {
      id: T.p1_mol_char,
      type: 'characterization',
      data: {
        fields: {
          rf: '0.35 (hexano/AcOEt 4:1)',
          hrms_calc: '194.1176 [M+H]⁺ (C₁₁H₁₆NO₂)',
          hrms_found: '194.1180',
        },
        extraFields: [
          { id: 'ef1', optKey: 'mp',         label: 'Punto de fusión (mp)', value: '51–53 °C',     placeholder: '' },
          { id: 'ef2', optKey: 'appearance', label: 'Aspecto',              value: 'Sólido blanco', placeholder: '' },
        ],
      },
    },
    {
      id: T.p1_mol_rmn,
      type: 'rmn',
      data: { files: [DEMO_NMR_FILE], nmrText: DEMO_NMR_TEXT },
    },
    {
      id: T.p1_mol_hplc,
      type: 'hplc',
      data: {
        analyses: [{
          id: 'hplc-demo-1',
          name: 'Análisis de pureza — producto final',
          collapsed: false,
          column: 'Agilent Eclipse Plus C18, 150 × 4.6 mm, 5 μm',
          mobilePhase: 'H₂O (0.1% TFA) / MeCN 40:60',
          flow: '1.0 mL/min',
          wavelength: '254 nm',
          temp: '25 °C',
          file: null,
          peaks: [
            { id: 'p1', tr: '4.82', area: '1842350', areaPct: '98.2', extra: { 'Asignación': 'Producto' } },
            { id: 'p2', tr: '6.15', area: '33720',   areaPct: '1.8',  extra: { 'Asignación': '4-bromoanisol (SM)' } },
          ],
          extraPeakCols: ['Asignación'],
        }],
      },
    },
    {
      id: T.p1_mol_biblio,
      type: 'biblio',
      data: {
        refs: [
          {
            id: 'ref-demo-1',
            doi: '10.1021/jo990408i',
            title: 'Simple, Robust, and Convenient Procedure for the Palladium-Catalyzed Amination of Aryl Chlorides and Bromides',
            authors: ['Hartwig, J. F.', 'Kawatsura, M.', 'Hauck, S. I.', 'Shaughnessy, K. H.', 'Alcazar-Roman, L. M.'],
            journal: 'J. Org. Chem.', year: '1999', volume: '64', pages: '5575–5580',
            notes: 'Referencia clave para condiciones Pd/XPhos',
          },
          {
            id: 'ref-demo-2',
            doi: '10.1021/ar9600650',
            title: 'Palladium-Catalyzed Amination of Aryl Halides and Related Reactions',
            authors: ['Wolfe, J. P.', 'Wagaw, S.', 'Marcoux, J.-F.', 'Buchwald, S. L.'],
            journal: 'Acc. Chem. Res.', year: '1998', volume: '31', pages: '805–818',
            notes: 'Revisión general Buchwald-Hartwig',
          },
        ],
      },
    },
  ],
}

export const demoStatusByPage  = { [DEMO_PAGE_1_ID]: 'complete' }
export const demoTagsByPage    = { [DEMO_PAGE_1_ID]: ['buchwald-hartwig', 'pd-catalysis', 'optimización'] }