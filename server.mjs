// A read-only, loopback-only static server. The port is part of the storage origin.
import { createServer } from 'node:http'
import { createReadStream, statSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join, extname } from 'node:path'
const port = 18180,
  host = '127.0.0.1'
const root = fileURLToPath(new URL('./dist/', import.meta.url))
if (!existsSync(join(root, 'index.html')))
  throw Error('Missing dist/index.html. Extract the complete archive before launch.')
const types = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
  '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
}
const server = createServer((req, res) => {
  const path = req.url.split('?')[0]
  const file = path === '/' ? 'index.html' : path.slice(1)
  if (
    req.headers.host !== host + ':' + port ||
    !['GET', 'HEAD'].includes(req.method) ||
    !/^(?:[A-Za-z0-9_-]+\/)*[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(file)
  ) {
    res.writeHead(400).end()
    return
  }
  const mime = types[extname(file)]
  const full = join(root, file)
  const info = statSync(full, { throwIfNoEntry: false })
  if (!mime || !info?.isFile()) {
    res.writeHead(404).end()
    return
  }
  res.writeHead(200, {
    'Content-Type': mime,
    'Content-Length': info.size,
    'Cache-Control': 'no-cache',
    'Content-Security-Policy':
      "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
    'X-Content-Type-Options': 'nosniff',
  })
  if (req.method === 'HEAD') res.end()
  else
    createReadStream(full)
      .on('error', () => res.destroy())
      .pipe(res)
})
server.on('error', (error) => {
  console.error(
    error.code === 'EADDRINUSE'
      ? 'Port 18180 already in use. Check the first game window or close the other program.'
      : error.message,
  )
  process.exitCode = 1
})
server.listen(port, host, async () => {
  const url = 'http://' + host + ':' + port + '/'
  console.log('VIETNAM QUEST  |  ' + url + '\nKeep this window open. Close it after the event to stop.')
  if (process.argv.includes('--open') && process.platform === 'win32') {
    const { spawn } = await import('node:child_process')
    spawn('explorer.exe', [url], { detached: true, stdio: 'ignore' })
      .on('error', () => console.log('Please open the address above in Edge.'))
      .unref()
  }
})
