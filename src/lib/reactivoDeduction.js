import OCL from 'openchemlib'

/**
 * Finds the first substructure match of `fragmentMol` inside `moleculeMol`.
 * Mutates `fragmentMol`'s isFragment flag temporarily (and restores it) instead of
 * re-parsing it from SMILES, because re-parsing reassigns atom indices and breaks
 * any index correspondence the caller relies on (e.g. reusing a product molecule's
 * atom indices across two different searches).
 * @returns number[] mapping fragmentMol atom idx -> moleculeMol atom idx (-1 if unmatched), or null if no match
 */
function getFirstMatch(fragmentMol, moleculeMol) {
  fragmentMol.setFragment(true)
  try {
    const searcher = new OCL.SSSearcher()
    searcher.setFragment(fragmentMol)
    searcher.setMolecule(moleculeMol)
    if (!searcher.isFragmentInMolecule()) return null
    const count = searcher.findFragmentInMolecule({ countMode: 'firstMatch' })
    if (count === 0) return null
    return searcher.getMatchList()[0]
  } finally {
    fragmentMol.setFragment(false)
  }
}

/**
 * Finds the "anchor": a mapped atom (mapped via `matchList`, fragment idx -> moleculeMol idx)
 * whose neighbor in moleculeMol is NOT part of the mapped set. That neighbor is where a new
 * substituent (not present in the fragment) starts.
 * @returns { anchorFragIdx, anchorMolIdx, firstNewAtom } or null if no such atom exists
 */
function findAnchor(matchList, moleculeMol) {
  moleculeMol.ensureHelperArrays(OCL.Molecule.cHelperNeighbours)
  const mappedSet = new Set(matchList.filter(x => x >= 0))
  for (let fragIdx = 0; fragIdx < matchList.length; fragIdx++) {
    const molIdx = matchList[fragIdx]
    if (molIdx < 0) continue
    const nConn = moleculeMol.getConnAtoms(molIdx)
    for (let c = 0; c < nConn; c++) {
      const neighbor = moleculeMol.getConnAtom(molIdx, c)
      if (!mappedSet.has(neighbor)) {
        return { anchorFragIdx: fragIdx, anchorMolIdx: molIdx, firstNewAtom: neighbor }
      }
    }
  }
  return null
}

/**
 * Deduces the scope-analog reactant that would yield `scopeProductSmiles`, given that
 * `mainReactantSmiles` is known to yield `mainProductSmiles` under the same reaction.
 *
 * Approach: locate the "extra" substituent introduced in scopeProduct relative to
 * mainProduct (via substructure matching), extract it as a substituent fragment, then
 * find the equivalent attachment atom in mainReactant and graft the substituent there.
 *
 * @returns { success: true, smiles } | { success: false, reason }
 */
export function deduceReactant(mainReactantSmiles, mainProductSmiles, scopeProductSmiles) {
  try {
    let reactantMol, productMol, scopeMol
    try {
      reactantMol = OCL.Molecule.fromSmiles(mainReactantSmiles)
      productMol = OCL.Molecule.fromSmiles(mainProductSmiles)
      scopeMol = OCL.Molecule.fromSmiles(scopeProductSmiles)
    } catch (e) {
      return { success: false, reason: `could not parse input SMILES: ${e.message}` }
    }

    // Step 1: locate mainProduct's scaffold inside scopeProduct.
    let match1
    try {
      match1 = getFirstMatch(productMol, scopeMol)
    } catch (e) {
      return { success: false, reason: `substructure search (product in scope product) failed: ${e.message}` }
    }
    if (!match1) {
      return { success: false, reason: 'scaffold not found in scope product' }
    }

    // Step 2: find the anchor atom in scopeProduct where the new substituent attaches.
    let anchor
    try {
      anchor = findAnchor(match1, scopeMol)
    } catch (e) {
      return { success: false, reason: `anchor detection in scope product failed: ${e.message}` }
    }
    if (!anchor) {
      return { success: false, reason: 'no new substituent found relative to main product' }
    }
    const { anchorFragIdx, anchorMolIdx: anchorScopeIdx, firstNewAtom } = anchor

    // Step 3: extract the new substituent as its own fragment (with a wildcard atom
    // representing the anchor / connection point, per getSubstituent's contract).
    let substituentMol, subCount
    try {
      substituentMol = new OCL.Molecule(0, 0)
      subCount = scopeMol.getSubstituent(anchorScopeIdx, firstNewAtom, null, substituentMol, null)
    } catch (e) {
      return { success: false, reason: `substituent extraction failed: ${e.message}` }
    }
    if (subCount === -1) {
      return { success: false, reason: 'anchor atom and substituent share a ring — cannot extract as a simple substituent' }
    }

    // Step 4: locate mainReactant's scaffold inside mainProduct. NOTE: this is the
    // reverse direction of a naive "setFragment(mainProductMol), setMolecule(mainReactantMol)"
    // approach — that direction generally CANNOT match, because mainProductMol has more atoms
    // than mainReactantMol (the reaction adds atoms), and a fragment can't be bigger than the
    // molecule it's searched in. mainReactantMol is the smaller/contained scaffold, so it must
    // be the fragment and mainProductMol the molecule.
    let match3
    try {
      match3 = getFirstMatch(reactantMol, productMol)
    } catch (e) {
      return { success: false, reason: `substructure search (reactant in product) failed: ${e.message}` }
    }
    if (!match3) {
      return { success: false, reason: 'main reactant scaffold not found in main product' }
    }

    // Step 5: invert match3 to find which mainReactant atom corresponds to the product atom
    // at anchorFragIdx (match1 and match3 share the same mainProductMol atom indexing).
    let anchorReactantIdx = -1
    for (let r = 0; r < match3.length; r++) {
      if (match3[r] === anchorFragIdx) { anchorReactantIdx = r; break }
    }
    if (anchorReactantIdx === -1) {
      return { success: false, reason: 'anchor atom not found in main reactant — site not present in reactant' }
    }

    // Step 6: graft the substituent onto a fresh copy of mainReactant at the equivalent atom.
    // addSubstituent connects the substituent's real atoms (skipping its wildcard atom) to
    // connectionAtom; any implicit H there is consumed automatically by valence recalculation,
    // so there's no need to manually strip an explicit H first.
    let resultMol
    try {
      resultMol = OCL.Molecule.fromSmiles(mainReactantSmiles)
      resultMol.addSubstituent(substituentMol, anchorReactantIdx)
    } catch (e) {
      return { success: false, reason: `substituent grafting failed: ${e.message}` }
    }

    return { success: true, smiles: resultMol.toSmiles() }
  } catch (e) {
    return { success: false, reason: `unexpected error: ${e.message}` }
  }
}
