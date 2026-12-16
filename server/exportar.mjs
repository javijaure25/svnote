/**
 * Exportar los datos de una persona.
 * - bundle: sus páginas (completas) de los proyectos elegidos (o todas), para que la app
 *   haga el PDF, el Word, el Excel y el .svn.
 * - zip: todas sus páginas en JSON, los adjuntos como archivos, un LEEME y un índice.
 */
import fs from 'node:fs'
import path from 'node:path'
import { autorDe } from './laboratorio.mjs'
import { safeSegment } from './almacen.mjs'
import { makeZip } from './zip.mjs'
import { texto, registrarTextos } from './textos.mjs'

registrarTextos('es', {
  leeme: `SVNote · Exportación de los datos de {nombre}
Laboratorio: {lab}
Fecha: {fecha}
Páginas: {n} · Adjuntos: {a}

Contenido
- indice.json: lista de las páginas (título, batch, archivo y adjuntos).
- paginas/<id>.svnote.json: cada página entera (estructura, ejecuciones, caracterización,
  procedimiento, notas…), en el mismo formato que la carpeta datos/paginas/ de SVNote.
- adjuntos/<id>/: los archivos de cada página (espectros, imágenes, PDF…).
- inventario.json y catalogo.json: su inventario y su catálogo de reactivos.

Para conservarlo: guarda este .zip tal cual; los JSON se abren con cualquier editor.

Para importarlo en otra instalación de SVNote: con el servidor parado, copia
paginas/ dentro de datos/paginas/ y adjuntos/ dentro de datos/adjuntos/. Al arrancar,
el administrador puede reasignar esas páginas a una persona de su laboratorio
(/admin → Usuarios → Reasignar), porque el autor es el de esta instalación.
`,
})
registrarTextos('en', {
  leeme: `SVNote · Export of the data of {nombre}
Lab: {lab}
Date: {fecha}
Pages: {n} · Attachments: {a}

Contents
- indice.json: list of the pages (title, batch, file and attachments).
- paginas/<id>.svnote.json: each whole page (structure, runs, characterization,
  procedure, notes…), in the same format as SVNote's datos/paginas/ folder.
- adjuntos/<id>/: the files of each page (spectra, images, PDF…).
- inventario.json and catalogo.json: their inventory and reagent catalog.

To keep it: store this .zip as it is; the JSON files open with any editor.

To import it into another SVNote installation: with the server stopped, copy
paginas/ into datos/paginas/ and adjuntos/ into datos/adjuntos/. After starting it,
the administrator can reassign those pages to someone in the lab
(/admin → Users → Reassign), because the author belongs to this installation.
`,
})

export function createExportar({ almacen, auth, laboratorio }) {
  const { state, adjuntosDir } = almacen

  const nombreDe = (u) => u?.perfil?.full_name || u?.email?.split('@')[0] || ''

  function raiz(p) {
    const seen = new Set()
    let cur = p
    while (cur?.parent_id && state.pages.has(cur.parent_id) && !seen.has(cur.id)) { seen.add(cur.id); cur = state.pages.get(cur.parent_id) }
    return cur
  }

  /** Las páginas (no borradas) de esta persona en esos proyectos (null = todas) */
  function paginasDe(persona, proyectos) {
    const solo = proyectos?.length ? new Set(proyectos) : null
    return [...state.pages.values()].filter(p => !p.deleted_at && autorDe(p) === persona.id && (!solo || solo.has(raiz(p).id)))
  }

  function bundle(persona, proyectos) {
    const personas = Object.fromEntries(auth.users().map(u => [u.id, { nombre: nombreDe(u), baja: !!u.baja }]))
    return {
      formato: 'svnote-exportacion', version: 1,
      persona: { id: persona.id, nombre: nombreDe(persona), email: persona.email },
      laboratorio: laboratorio.get().nombre,
      generado: new Date().toISOString(),
      personas,
      paginas: paginasDe(persona, proyectos),
      inventario: state.inventario.contenedores.filter(c => c.user_id === persona.id),
      catalogo: state.catalogo.reactivos.filter(c => c.user_id === persona.id),
    }
  }

  function listarArchivos(dir, base = '') {
    if (!fs.existsSync(dir)) return []
    const out = []
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name.endsWith('.tmp')) continue
      const rel = base ? `${base}/${e.name}` : e.name
      if (e.isDirectory()) out.push(...listarArchivos(path.join(dir, e.name), rel))
      else out.push(rel)
    }
    return out
  }

  function zip(persona, proyectos, lang = 'es') {
    const b = bundle(persona, proyectos)
    const files = []
    const indice = []
    let nAdj = 0
    for (const p of b.paginas) {
      const archivo = `paginas/${safeSegment(p.id)}.svnote.json`
      files.push({ name: archivo, data: JSON.stringify(p, null, 2) + '\n' })
      const adj = listarArchivos(path.join(adjuntosDir, safeSegment(p.id)))
      for (const rel of adj) files.push({ name: `adjuntos/${safeSegment(p.id)}/${rel}`, data: fs.readFileSync(path.join(adjuntosDir, safeSegment(p.id), ...rel.split('/'))) })
      nAdj += adj.length
      indice.push({ id: p.id, titulo: p.title || '', batch: p.batch_id || '', proyecto: raiz(p).title || '', archivo, adjuntos: adj.map(a => `adjuntos/${safeSegment(p.id)}/${a}`) })
    }
    files.push({ name: 'inventario.json', data: JSON.stringify(b.inventario, null, 2) + '\n' })
    files.push({ name: 'catalogo.json', data: JSON.stringify(b.catalogo, null, 2) + '\n' })
    files.unshift({ name: 'indice.json', data: JSON.stringify({ formato: b.formato, version: 1, persona: b.persona, laboratorio: b.laboratorio, generado: b.generado, paginas: indice }, null, 2) + '\n' })
    const leeme = texto('leeme', lang, { nombre: b.persona.nombre, lab: b.laboratorio, fecha: b.generado.slice(0, 10), n: b.paginas.length, a: nAdj })
    files.unshift({ name: lang === 'en' ? 'README.txt' : 'LEEME.txt', data: leeme.replace(/\n/g, '\r\n') })
    return { buffer: makeZip(files), nombre: `SVNote - ${b.persona.nombre} - ${b.generado.slice(0, 10)}.zip` }
  }

  return { bundle, zip, paginasDe }
}
