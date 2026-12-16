#!/usr/bin/env node
/**
 * Archivos de la app: el servidor los manda comprimidos con gzip si el navegador
 * lo pide, con caché de un año para assets/ (llevan un hash en el nombre) y «no-cache» + ETag para
 * index.html (responde 304 si no ha cambiado). Usa una dist/ falsa en una carpeta temporal. Sin navegador.
 *   node scripts/test-estaticos.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import http from 'node:http'
import zlib from 'node:zlib'
import { contador, carpetaTemporal, arrancarServidor, limpiar } from './lib/servidor-prueba.mjs'

const ok = contador()
const dir = carpetaTemporal('svnote-estaticos-')
const dist = path.join(dir.tmp, 'dist')
fs.mkdirSync(path.join(dist, 'assets'), { recursive: true })
const js = 'console.log("hola");\n'.repeat(500)
fs.writeFileSync(path.join(dist, 'index.html'), '<!doctype html><title>SVNote</title>' + '<!-- relleno -->'.repeat(100))
fs.writeFileSync(path.join(dist, 'assets', 'index-abc123.js'), js)
fs.writeFileSync(path.join(dist, 'assets', 'foto-abc123.png'), Buffer.alloc(4000, 7))

function pedir(base, ruta, headers = {}) {
  return new Promise((ok, ko) => {
    http.get(base + ruta, { headers }, res => {
      const trozos = []
      res.on('data', d => trozos.push(d))
      res.on('end', () => ok({ status: res.statusCode, headers: res.headers, body: Buffer.concat(trozos) }))
    }).on('error', ko)
  })
}

const srv = await arrancarServidor(dir, { env: { SVNOTE_DIST: dist } })
try {
  const a = await pedir(srv.base, '/assets/index-abc123.js', { 'Accept-Encoding': 'gzip, deflate' })
  ok(a.status === 200 && a.headers['content-encoding'] === 'gzip', 'un .js pedido con gzip llega comprimido')
  ok(zlib.gunzipSync(a.body).toString() === js, 'y al descomprimirlo es igual al original')
  ok(a.body.length < js.length / 5, `ocupa mucho menos (${a.body.length} de ${js.length} bytes)`)
  ok(/max-age=31536000/.test(a.headers['cache-control']) && /immutable/.test(a.headers['cache-control']), 'assets/ con caché de un año')

  const b = await pedir(srv.base, '/assets/index-abc123.js')
  ok(b.status === 200 && !b.headers['content-encoding'] && b.body.toString() === js, 'sin pedir gzip llega tal cual')

  const p = await pedir(srv.base, '/assets/foto-abc123.png', { 'Accept-Encoding': 'gzip' })
  ok(!p.headers['content-encoding'] && p.body.length === 4000, 'las imágenes no se comprimen (ya lo están)')

  const h = await pedir(srv.base, '/', { 'Accept-Encoding': 'gzip' })
  ok(h.status === 200 && h.headers['cache-control'] === 'no-cache' && h.headers.etag, 'index.html con «no-cache» y ETag')
  const h2 = await pedir(srv.base, '/', { 'If-None-Match': h.headers.etag })
  ok(h2.status === 304 && h2.body.length === 0, 'al recargar sin cambios responde 304 (sin volver a mandarlo)')

  const api = await pedir(srv.base, '/api/session', { 'Accept-Encoding': 'gzip' })
  ok(api.headers['content-type']?.includes('json') && api.headers['cache-control'] === 'no-store', 'la API sigue sin caché')
} finally {
  await srv.parar()
  limpiar(dir.tmp)
}
console.log(`\nOK (${ok.total()} comprobaciones)`)
