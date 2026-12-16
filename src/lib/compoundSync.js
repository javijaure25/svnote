import { db } from './storage'
import { canonicalSmiles } from './productIndex'

const SYNC_FIELDS = [
  'char_data', 'nmr_data', 'procedure_data', 'hplc_data',
  'ir_data', 'uvvis_data', 'dsc_data', 'tga_data', 'xray_data',
  'biblio_data', 'notes_data',
  'names', // Nombres de PubChem (común e IUPAC), para el Buscador
]

export async function loadCompoundData(userId, smiles) {
  if (!userId || !smiles) return null
  const cs = canonicalSmiles(smiles)
  if (!cs) return null
  const { data, error } = await db
    .from('compound_data')
    .select('*')
    .eq('user_id', userId)
    .eq('canonical_smiles', cs)
    .maybeSingle()
  if (error) { console.error('loadCompoundData:', error); return null }
  return data
}

export async function saveCompoundData(userId, smiles, patch) {
  const cs = canonicalSmiles(smiles)
  if (!userId || !cs) return
  const payload = { user_id: userId, canonical_smiles: cs, updated_at: new Date().toISOString() }
  SYNC_FIELDS.forEach(f => { if (patch[f] !== undefined) payload[f] = patch[f] })
  if (Object.keys(payload).length <= 3) return
  const { error } = await db
    .from('compound_data')
    .upsert(payload, { onConflict: 'user_id,canonical_smiles' })
  if (error) console.error('saveCompoundData:', error)
  return { error }
}
