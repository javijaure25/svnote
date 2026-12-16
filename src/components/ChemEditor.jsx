import { useState } from 'react'
import { Editor } from 'ketcher-react'
import { StandaloneStructServiceProvider } from 'ketcher-standalone'
import { X, Check } from 'lucide-react'
// El CSS de Ketcher, como texto y aislado (sus variables no pisan las de la app)
import ketcherCss from 'ketcher-react/dist/index.css?inline'
import { installKetcherStyles, KETCHER_SCOPE } from '../lib/ketcherStyles'
import '../styles/chemeditor.css'
import { normalizeRxn, buildRxnFromMolfile, countAtoms } from '../lib/chemistry'
import { notify } from '../lib/ui'
import { useT } from '../store/useT'
import { tr, trf } from '../i18n.js'

const structServiceProvider = new StandaloneStructServiceProvider()
installKetcherStyles(ketcherCss)

/**
 * Editor de Ketcher. Opcional:
 *   title     — título de la barra
 *   loadButton — botón «Cargar estructura» (archivo .mol/.sdf/.smi)
 *   actions   — [{ key, label, primary }] en lugar de «Guardar»; onAction(key, molfile)
 */
export default function ChemEditor({ initialMolfile, onSave, onClose, title, loadButton = false, actions = null, onAction }) {
  const _ = useT()
  const [ketcher, setKetcher] = useState(null)

  const handleInit = async (k) => {
    setKetcher(k)
    window.ketcher = k   // para las pruebas en el navegador (test-editor.mjs)
    if (initialMolfile) {
      try {
        await k.setMolecule(initialMolfile)
      } catch (e) {
        console.warn('No se pudo cargar el molfile:', e)
      }
    }
  }

  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')

  /**
   * Lo que hay dibujado, listo para guardar: { molfile, svg }.
   * - Con flecha (reacción): RXN. Ketcher no deja sacar un .MOL si hay flechas («cannot be saved as
   *   *.MOL due to reaction arrows»), así que el dibujo completo se saca del KET sin flechas ni «+»
   *   (para contar átomos y para montar el RXN con OpenChemLib) y, si no se puede, se usa getRxn().
   * - Sin flecha: molfile.
   * Si algo falla, lanza el error (el editor NO se cierra y no se guarda nada).
   */
  const exportDrawing = async (k) => {
    let molfile = ''
    if (k.containsReaction()) {
      const ket = JSON.parse(await k.getKet())
      const nodes = ket.root?.nodes || []
      const arrows = nodes.filter(n => n.type === 'arrow')
      // Dibujo completo sin flechas ni «+», como molfile (lo convierte Indigo, el de Ketcher)
      let fullMol = ''
      try {
        const sinFlechas = { ...ket, root: { ...ket.root, nodes: nodes.filter(n => n.type !== 'arrow' && n.type !== 'plus') } }
        const res = await k.indigo.convert(JSON.stringify(sinFlechas), { outputFormat: 'chemical/x-mdl-molfile' })
        fullMol = typeof res === 'string' ? res : (res?.struct || '')
      } catch (e) { console.warn('[ChemEditor] No se pudo sacar el dibujo sin flechas:', e) }

      // 1) Una flecha: el RXN se monta con OpenChemLib a partir de la X del centro de la flecha
      //    (Indigo, en getRxn(), junta moléculas si no hay «+» entre ellas)
      const pos = arrows.length === 1 ? arrows[0].data?.pos : null
      if (fullMol && pos?.length >= 2) {
        try {
          const built = buildRxnFromMolfile(fullMol, (pos[0].x + pos[1].x) / 2)
          if (built) molfile = built.text
        } catch (e) { console.warn('[ChemEditor] No se pudo montar el RXN con OpenChemLib:', e) }
      }
      // 2) Si no: la exportación RXN de Ketcher, separando lo que venga junto
      if (!molfile) {
        const { text, splitCount } = normalizeRxn(await k.getRxn())
        molfile = text
        if (splitCount > 0) notify(trf("{n} molecule{s} that were joined have been separated (a «+» was missing between them).", { n: splitCount, s: splitCount === 1 ? '' : 's' }))
      }
      // Ningún átomo debe perderse por el camino
      const lost = fullMol ? countAtoms(fullMol) - countAtoms(molfile) : 0
      if (lost > 0) notify(trf("Warning: {n} atom(s) of the drawing were lost when saving the reaction. Check the structure or separate the molecules with «+».", { n: lost }), { type: 'warning' })
    } else {
      molfile = await k.getMolfile()
    }
    if (!molfile || !molfile.trim()) throw new Error(tr('The drawing could not be exported.'))

    let svg = ''
    try {
      const blob = await k.generateImage(molfile, { outputFormat: 'svg' })
      svg = await blob.text()
    } catch (e) { console.warn('[ChemEditor] No se pudo generar el SVG con Ketcher:', e) }
    return { molfile, svg }
  }

  const handleSave = async () => {
    if (!ketcher) { onClose(); return }
    setSaving(true)
    setSaveError('')
    try {
      const { molfile, svg } = await exportDrawing(ketcher)
      await onSave(molfile, svg)       // si onSave falla, tampoco se cierra
    } catch (e) {
      console.error('[ChemEditor] Error al guardar:', e)
      const msg = trf('The structure could not be saved: {error}', { error: e?.message || String(e) })
      setSaveError(msg)
      notify(msg, { type: 'error' })
    } finally {
      setSaving(false)
    }
  }

  // «Cargar estructura»: un .mol / .sdf / .smi del disco
  const loadFromFile = () => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.mol,.sdf,.sd,.smi,.smiles,.txt,.rxn,.ket'
    input.onchange = async () => {
      const f = input.files?.[0]
      if (!f || !ketcher) return
      try {
        const text = (await f.text()).trim()
        await ketcher.setMolecule(/\.(smi|smiles|txt)$/i.test(f.name) ? text.split(/\s+/)[0] : text)
      } catch (e) {
        notify(trf("Could not load «{name}»: {error}", { name: f.name, error: e.message || e }), { type: 'error' })
      }
    }
    input.click()
  }

  const runAction = async (key) => {
    if (!ketcher) return
    try { onAction?.(key, await ketcher.getMolfile()) } catch (e) { console.error('[ChemEditor] acción:', e) }
  }

  return (
    <div className={`chem-editor-overlay ${KETCHER_SCOPE}`}>
      <div className="chem-editor-header">
        <div className="chem-editor-title">{title || _('Chemical editor')}</div>
        <div className="chem-editor-actions">
          {loadButton && (
            <button className="btn-secondary" onClick={loadFromFile}>{tr("Load structure")}</button>
          )}
          <button className="btn-secondary" onClick={onClose}>
            <X size={14} /> {_('Cancel')}
          </button>
          {actions
            ? actions.map(a => (
                <button key={a.key} className={a.primary ? 'btn-primary' : 'btn-secondary'} onClick={() => runAction(a.key)}>
                  {a.label}
                </button>
              ))
            : (
              <button className="btn-primary" onClick={handleSave} disabled={saving}>
                <Check size={14} /> {saving ? _('Saving…') : _('Save')}
              </button>
            )}
        </div>
      </div>
      {saveError && <div className="chem-editor-error" role="alert">{saveError}</div>}
      <div className="chem-editor-tip">
        {tr("Tip: Use the")} <strong>{_('Functional Groups')}</strong> {tr("panel in Ketcher to draw abbreviated groups (CF₃, Ts, Ac, Bn, Boc…)")}
      </div>
      <div className="chem-editor-canvas">
        <Editor
          staticResourcesUrl=""
          structServiceProvider={structServiceProvider}
          onInit={handleInit}
          errorHandler={(msg) => console.warn('Ketcher:', msg)}
        />
      </div>
    </div>
  )
}