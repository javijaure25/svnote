/**
 * Páginas de ejemplo para las pruebas: una reacción completa con dos
 * ejecuciones, caracterización, procedimiento, notas, un espectro y una imagen.
 */
export const ID_REACCION = '11111111-1111-4111-8111-111111111111'
export const ID_PROYECTO = '22222222-2222-4222-8222-222222222222'

export function paginaEjemplo({ id = ID_REACCION, autor = 'u-marta', parent_id = ID_PROYECTO, batch = 'MFG-001' } = {}) {
  return {
    formato: 'svnote-pagina', version: 1, id, user_id: autor, autor,
    title: 'Acoplamiento de Suzuki', parent_id, position: 1, status: 'complete', tags: ['suzuki', 'pd'],
    batch_id: batch, created_at: '2026-11-02T09:15:00.000Z', updated_at: '2026-12-07T10:40:12.000Z', deleted_at: null,
    canvas: { molfile: '$RXN\n', ketcher_svg: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>' },
    tabs: [
      { id: 't-rxn', frag_idx: -1, tab_type: 'reaction-data', tab_order: 0, deleted_at: null, data: {
        activeRunId: 'r1',
        runs: [
          { id: 'r1', batch, fecha: '2026-12-01', nombre: '', rendimiento: 77, obtenido: 154, notas: 'Primera prueba',
            condiciones: { temp: '80', time: '12', extras: [{ id: 'e1', key: 'atm', label: 'Atmosphere', value: 'N₂' }] },
            tabla: { extraCols: [], rows: [
              { id: 'a', name: 'PhB(OH)2', role: 'reactivo', mw: '121.93', amount: '146', unit: 'mg', isLimiting: false },
              { id: 'b', name: '4-Bromoanisol', role: 'reactivo', mw: '187.04', amount: '187', unit: 'mg', isLimiting: true },
              { id: 'c', name: '4-Metoxibifenilo', role: 'producto', mw: '184.24', obtained: '142', obtainedUnit: 'mg' },
            ] } },
          { id: 'r2', batch: `${batch.split('-')[0]}-002`, fecha: '2026-12-05', nombre: 'Escala', rendimiento: 91, obtenido: 168, notas: '',
            cierre: { fecha: '2026-12-06T10:00:00.000Z', usuario: autor, nombre: 'Marta', hash: 'a'.repeat(64) },
            condiciones: { temp: '100', time: '6', extras: [] },
            tabla: { extraCols: [], rows: [{ id: 'b', name: '4-Bromoanisol', role: 'reactivo', mw: '187.04', amount: '1', unit: 'g', isLimiting: true }] } },
          { id: 'r3', batch: 'X', fecha: '2026-12-06', deleted_at: '2026-12-06T00:00:00Z', tabla: { rows: [] } },
        ],
      } },
      { id: 't-char', frag_idx: 2, tab_type: 'characterization', tab_order: 0, deleted_at: null, data: {
        fields: { rf: '0.35', rf_eluent: 'hexano/AcOEt 4:1', hrms_found: '185.0961' },
        extraFields: [{ id: 'x', optKey: 'mp', label: 'Melting point (mp)', value: '88–90 °C' }],
      } },
      { id: 't-proc', frag_idx: -1, tab_type: 'procedure', tab_order: 1, deleted_at: null, data: { text: 'En un matraz de 25 mL…' } },
      { id: 't-notes', frag_idx: -1, tab_type: 'notes', tab_order: 2, deleted_at: null, data: { text: 'Repetir con K₃PO₄.' } },
      { id: 't-rmn', frag_idx: 2, tab_type: 'rmn', tab_order: 1, deleted_at: null, data: {
        files: [{ id: 'f1', name: '1H.jdx', size: 1200, type: 'chemical/x-jcamp-dx', path: `adjuntos/${id}/1H.jdx`, dataUrl: `/api/adjuntos/${id}/1H.jdx` }],
        solvent: 'CDCl3', frequency: '400',
      } },
      { id: 't-img', frag_idx: -1, tab_type: 'images', tab_order: 3, deleted_at: null, data: {
        images: [{ id: 'i1', name: 'tlc.png', path: `adjuntos/${id}/tlc.png`, dataUrl: `/api/adjuntos/${id}/tlc.png`, caption: 'TLC final' }],
      } },
      { id: 't-borrada', frag_idx: -1, tab_type: 'notes', tab_order: 4, deleted_at: '2026-12-01T00:00:00Z', data: { text: 'NO DEBE SALIR' } },
    ],
  }
}
