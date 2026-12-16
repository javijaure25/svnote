/**
 * Crea la carpeta pruebas-instrumentos/ con un archivo de cada tipo de equipo.
 * Son archivos FALSOS (solo el nombre y la estructura cuentan): SVNote no lee su contenido.
 * La carpeta está en .gitignore: no se sube a GitHub.
 * Devuelve [{ ruta, tipo, tab }]: lo que se espera que detecte detectFileType.
 */
import fs from 'node:fs'
import path from 'node:path'
import { makeZip } from '../../server/zip.mjs'

const escribir = (p, data) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, data) }
function zipDeCarpeta(dir, destino) {
  const files = []
  const base = path.dirname(dir)
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else files.push({ name: path.relative(base, p).split(path.sep).join('/'), data: fs.readFileSync(p) }) } }
  walk(dir)
  fs.writeFileSync(destino, makeZip(files))
}

export function crearPruebasInstrumentos(raiz) {
  const R = (...p) => path.join(raiz, ...p)
  // RMN Bruker: carpeta del experimento (acqus + fid + pdata)
  escribir(R('bruker', '10', 'acqus'), '##TITLE= Parameter file\n##$NUC1= <1H>\n##$SFO1= 400.13\n##END=\n')
  escribir(R('bruker', '10', 'fid'), Buffer.alloc(2048, 7))
  escribir(R('bruker', '10', 'pdata', '1', 'procs'), '##$SI= 32768\n##END=\n')
  escribir(R('bruker', '10', 'pdata', '1', '1r'), Buffer.alloc(1024, 3))
  zipDeCarpeta(R('bruker', '10'), R('bruker_1H_10.zip'))
  // RMN Varian/Agilent: carpeta .fid con procpar
  escribir(R('varian', 'muestra_1H.fid', 'procpar'), 'sfrq 1 1 9999 0 0 2 1 0 1 64\n1 399.94\n0\n')
  escribir(R('varian', 'muestra_1H.fid', 'fid'), Buffer.alloc(2048, 5))
  zipDeCarpeta(R('varian', 'muestra_1H.fid'), R('varian_muestra_1H.zip'))
  // JCAMP (suelto y dentro de un .zip)
  const jdx = '##TITLE= 1H NMR\n##JCAMP-DX= 5.01\n##DATA TYPE= NMR SPECTRUM\n##.OBSERVE FREQUENCY= 400.13\n##XYDATA=(X++(Y..Y))\n1 2 3\n##END=\n'
  escribir(R('espectro_13C.jdx'), jdx)
  fs.writeFileSync(R('jcamp_en_zip.zip'), makeZip([{ name: 'espectro.dx', data: jdx }]))
  // IR JASCO
  escribir(R('ir_muestra.jws'), Buffer.from('JWS fake'))
  escribir(R('ir_muestra.txt'), 'TITLE\tmuestra\nXUNITS\t1/CM\n4000\t98.1\n')
  // EM: Thermo .raw y mzML
  escribir(R('hrms_muestra.raw'), Buffer.alloc(512, 1))
  escribir(R('hrms_muestra.mzML'), '<?xml version="1.0"?><indexedmzML></indexedmzML>\n')
  // Mnova, PDF, imagen y otro
  escribir(R('muestra.mnova'), Buffer.from('MNOVA fake'))
  escribir(R('espectros.pdf'), '%PDF-1.4\n%%EOF\n')
  escribir(R('estructura.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  escribir(R('notas.docx'), Buffer.from('PK fake'))
  return [
    { ruta: R('bruker', '10'), carpeta: true, tipo: 'nmr-bruker', tab: 'rmn' },
    { ruta: R('bruker_1H_10.zip'), tipo: 'nmr-bruker', tab: 'rmn' },
    { ruta: R('varian', 'muestra_1H.fid'), carpeta: true, tipo: 'nmr-varian', tab: 'rmn' },
    { ruta: R('varian_muestra_1H.zip'), tipo: 'nmr-varian', tab: 'rmn' },
    { ruta: R('espectro_13C.jdx'), tipo: 'jcamp', tab: 'rmn', grupo: 'nmr' },
    { ruta: R('jcamp_en_zip.zip'), tipo: 'jcamp', tab: 'ir', grupo: 'ir' },
    { ruta: R('ir_muestra.jws'), tipo: 'ir-jasco', tab: 'ir' },
    { ruta: R('ir_muestra.txt'), tipo: 'ir-jasco', tab: 'ir' },
    { ruta: R('hrms_muestra.raw'), tipo: 'thermo-raw', tab: 'ms' },
    { ruta: R('hrms_muestra.mzML'), tipo: 'mzml', tab: 'ms' },
    { ruta: R('muestra.mnova'), tipo: 'mnova', tab: 'rmn' },
    { ruta: R('espectros.pdf'), tipo: 'pdf', tab: 'ms' },
    { ruta: R('estructura.png'), tipo: 'image', tab: 'ir' },
    { ruta: R('notas.docx'), tipo: 'other', tab: 'rmn' },
  ]
}
