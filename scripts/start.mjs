#!/usr/bin/env node
/**
 * npm start → arranca el servidor local de datos (server/index.mjs, puerto 3001) y Vite.
 * La app queda en la MISMA dirección de siempre: http://localhost:5173/ (en el navegador).
 *
 *   npm start                     → solo este PC
 *   npm start -- --host 0.0.0.0   → también desde la red del laboratorio (servidor y Vite)
 *
 * Sin librerías: solo child_process (de Node) para lanzar los dos procesos.
 */
import { spawn } from 'node:child_process'
import path from 'node:path'

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..')
const args = process.argv.slice(2)
const hostIdx = args.findIndex(a => a === '--host' || a.startsWith('--host='))
const host = hostIdx < 0 ? null : (args[hostIdx].includes('=') ? args[hostIdx].split('=')[1] : (args[hostIdx + 1] || '0.0.0.0'))

const children = []
function run(name, cmdArgs, extraEnv = {}) {
  const child = spawn(process.execPath, cmdArgs, { cwd: ROOT, stdio: ['inherit', 'pipe', 'pipe'], env: { ...process.env, ...extraEnv } })
  const prefix = (line) => (line.trim() ? `[${name}] ${line}` : line)
  const pipe = (stream, out) => {
    let buf = ''
    stream.on('data', (d) => {
      buf += d.toString()
      const lines = buf.split(/\r?\n/)
      buf = lines.pop()
      for (const l of lines) out.write(prefix(l) + '\n')
    })
  }
  pipe(child.stdout, process.stdout)
  pipe(child.stderr, process.stderr)
  child.on('exit', (code) => {
    console.log(`[${name}] terminado (código ${code ?? 0})`)
    // Si uno se cae, se cierra todo (para no dejar la app sin datos)
    shutdown(code ?? 0)
  })
  children.push(child)
  return child
}

let closing = false
function shutdown(code = 0) {
  if (closing) return
  closing = true
  for (const c of children) if (!c.killed) c.kill('SIGINT')
  setTimeout(() => process.exit(code), 800)
}
process.on('SIGINT', () => shutdown(0))
process.on('SIGTERM', () => shutdown(0))

const serverArgs = [path.join(ROOT, 'server', 'index.mjs')]
if (host) serverArgs.push('--host', host)
run('datos', serverArgs)

const viteArgs = [path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js')]
if (host) viteArgs.push('--host', host)
run('app', viteArgs)
