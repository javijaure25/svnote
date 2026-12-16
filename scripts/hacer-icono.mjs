/**
 * Convierte public/favicon.svg en un .ico con varios tamaños (16, 32, 48, 64, 128 y 256),
 * el mismo icono que se ve en la pestaña del navegador.
 * Dibuja el SVG con el Chrome/Edge del equipo (sin librerías nuevas) y guarda cada tamaño en PNG
 * dentro del .ico (formato que Windows acepta desde Vista).
 * Uso: node scripts/hacer-icono.mjs [salida]   (por defecto scripts/portable/svnote.ico)
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { abrirNavegador } from './lib/navegador.mjs'

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const salida = path.resolve(process.argv[2] || path.join(raiz, 'scripts/portable/svnote.ico'))
const TAMANOS = [16, 32, 48, 64, 128, 256]

const svg = fs.readFileSync(path.join(raiz, 'public/favicon.svg'), 'utf8')
const nav = await abrirNavegador()
if (!nav) { console.error('Hace falta Chrome o Edge para dibujar el icono.'); process.exit(1) }
let pngs
try {
  const t = await nav.pestana()
  const datos = 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64')
  pngs = await t.evaluar(`(async () => {
    const img = new Image(); img.src = ${JSON.stringify(datos)}; await img.decode()
    return ${JSON.stringify(TAMANOS)}.map(n => {
      const c = document.createElement('canvas'); c.width = c.height = n
      const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, n, n)
      return c.toDataURL('image/png').split(',')[1]
    })
  })()`)
} finally { await nav.cerrar() }

const imagenes = pngs.map(b => Buffer.from(b, 'base64'))
const cabecera = Buffer.alloc(6)
cabecera.writeUInt16LE(0, 0); cabecera.writeUInt16LE(1, 2); cabecera.writeUInt16LE(imagenes.length, 4)
let desplazamiento = 6 + 16 * imagenes.length
const entradas = imagenes.map((png, i) => {
  const e = Buffer.alloc(16), n = TAMANOS[i]
  e.writeUInt8(n >= 256 ? 0 : n, 0); e.writeUInt8(n >= 256 ? 0 : n, 1) // 0 = 256
  e.writeUInt8(0, 2); e.writeUInt8(0, 3); e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6)
  e.writeUInt32LE(png.length, 8); e.writeUInt32LE(desplazamiento, 12)
  desplazamiento += png.length
  return e
})
fs.mkdirSync(path.dirname(salida), { recursive: true })
fs.writeFileSync(salida, Buffer.concat([cabecera, ...entradas, ...imagenes]))
console.log(`Icono guardado: ${path.relative(raiz, salida)} (${TAMANOS.join(', ')} px)`)
