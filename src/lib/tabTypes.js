// Tipos de pestaña: grupo, nombre y descripción. Son CLAVES en inglés: se traducen al
// pintarlas (tabTypeLabel, AddTabMenu) con el idioma de quien usa la app.
import { tr } from '../i18n.js'
export const TAB_GROUPS = [
  {
    label: 'Analysis',
    items: [
      { type: 'rmn',   label: 'NMR',     desc: '¹H, ¹³C, spectra' },
      { type: 'hplc',  label: 'HPLC',    desc: 'Chromatogram, purity' },
      { type: 'ir',    label: 'IR',      desc: 'Infrared spectrum' },
      { type: 'uvvis', label: 'UV-Vis',  desc: 'UV-visible absorption' },
      { type: 'ms',    label: 'MS',      desc: 'Mass spectrometry' },
      { type: 'gc',    label: 'GC',      desc: 'Gas chromatography' },
      { type: 'gpc',   label: 'GPC',     desc: 'Size-exclusion chromatography (SEC)' },
      { type: 'dsc',   label: 'DSC',     desc: 'Differential calorimetry' },
      { type: 'tga',   label: 'TGA',     desc: 'Thermogravimetric analysis' },
      { type: 'xray',  label: 'X-ray', desc: 'Crystallographic data' },
      { type: 'cv',    label: 'CV',      desc: 'Cyclic voltammetry' },
      { type: 'tlc',   label: 'TLC',     desc: 'Thin-layer chromatography' },
    ],
  },
  {
    label: 'Reaction',
    items: [
      { type: 'reaction-data',    label: 'Reaction data', desc: 'Imports the drawing with MW, CAS and density' },
      { type: 'characterization', label: 'Characterization',   desc: 'Rf, m.p., HRMS, spectral data' },
      { type: 'scope',            label: 'Scope',             desc: 'Product grid' },
      { type: 'optimization',     label: 'Optimization',      desc: 'Screening table with yields' },
      { type: 'table',            label: 'Table',             desc: 'Blank table' },
      { type: 'kinetics',         label: 'Kinetics',          desc: 'Kinetic data and fit' },
    ],
  },
  {
    label: 'Documentation',
    items: [
      { type: 'notes',      label: 'Notes',          desc: 'Free text' },
      { type: 'procedure',  label: 'Procedure',  desc: 'Experimental procedure' },
      { type: 'biblio',     label: 'Bibliography',   desc: 'References' },
      { type: 'properties', label: 'Properties',    desc: 'Calculated with OpenChemLib' },
      { type: 'tasks',      label: 'Tasks',         desc: 'To-do list' },
      { type: 'images',     label: 'Images',       desc: 'Photos: crystals, TLC, setup' },
    ],
  },
]

/** Nombre de un tipo de pestaña, ya traducido (para la barra de pestañas). */
export function tabTypeLabel(type) {
  for (const g of TAB_GROUPS) for (const it of g.items) if (it.type === type) return tr(it.label)
  return type
}
