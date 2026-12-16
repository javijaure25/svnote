# Third-party notices

SVNote is released under the GNU Affero General Public License v3.0 or later
(AGPL-3.0-or-later; see `LICENSE`). It uses the open-source
packages below; each keeps its own license. All of them are permissive and
compatible with the AGPL v3.

## Main dependencies

| Package | License | Copyright / Project |
|---|---|---|
| react, react-dom 18 | MIT | Meta Platforms, Inc. and affiliates |
| ketcher-react, ketcher-standalone, ketcher-core 3.12 | Apache-2.0 | EPAM Systems — https://github.com/epam/ketcher |
| indigo-ketcher 1.40 | Apache-2.0 | EPAM Systems — https://github.com/epam/Indigo |
| openchemlib 9 | BSD-3-Clause | Actelion / Idorsia, Michaël Zasso — https://github.com/cheminfo/openchemlib-js |
| recharts 2 | MIT | recharts group |
| xlsx (SheetJS CE) 0.18.5 | Apache-2.0 | SheetJS LLC |
| lucide-react | ISC | Lucide Contributors |
| html2canvas 1.4 | MIT | Niklas von Hertzen |
| @dnd-kit/core, sortable, utilities | MIT | Claudéric Demers |
| Node.js (`node.exe` in the portable build) | MIT (+ bundled third-party licenses) | OpenJS Foundation and Node.js contributors |

## All runtime packages, by license (334 in total)

Counted with `node scripts/licencias.mjs` on 2026-12-16.

| License | Packages |
|---|---|
| MIT | 261 |
| ISC | 45 |
| Apache-2.0 | 14 (adler-32, cfb, codepage, crc-32, frac, indigo-ketcher, intersection-observer, ketcher-core, ketcher-react, ketcher-standalone, ssf, wmf, word, xlsx) |
| BSD-3-Clause | 8 (d3-ease, fast-uri, hoist-non-react-statics, immutable 3.7.6, openchemlib, react-transition-group, rw, source-map) |
| 0BSD | 1 (tslib) |
| Apache-2.0 (in its LICENSE file; not declared in package.json) | 1 (eve-raphael) |
| BSD | 1 (font-face-observer) |
| BSD-2-Clause | 1 (webidl-conversions) |
| MIT AND ISC | 1 (victory-vendor) |
| Unlicense | 1 (robust-predicates) |

The full license text of each package is in its folder under `node_modules/`.
Apache-2.0 packages: their license and NOTICE files must travel with any copy
that redistributes them (the compiled app includes them).

## Data services

SVNote can query PubChem (NCBI), CrossRef and OPSIN (EMBL-EBI) for names and
references. These are public web services, not bundled software; their terms
of use apply to the data returned.
