// serve.mjs — shows the stand-alone app in a browser while it's being built.
//
//   npm run serve            then open http://localhost:8080/app/
//   npm run serve -- --phone also lets a phone on the same Wi-Fi open it
//
// It serves this folder as it is, with no build step, the way GitHub Pages
// will. It needs no packages: only Node itself. A phone reached over the
// home network gets plain http, where browsers allow the camera file box but
// not installing the app or the Share menu; those are tried once the app
// is on GitHub Pages (https).

import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, extname, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const scannerFolder = join(dirname(fileURLToPath(import.meta.url)), '..');
const port = 8080;
const forPhone = process.argv.includes('--phone');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.onnx': 'application/octet-stream',
  '.webmanifest': 'application/manifest+json',
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
};

// Only the app and the engine are served: never test photos or anything else in the folder.
const SERVED_FOLDERS = ['/app/', '/engine/src/'];

const server = createServer(async (request, response) => {
  let path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  if (path === '/' || path === '/app') {
    response.writeHead(302, { Location: '/app/' });
    response.end();
    return;
  }
  if (path.endsWith('/')) path += 'index.html';
  const safePath = normalize(path);
  if (!SERVED_FOLDERS.some((folder) => safePath.startsWith(folder))) {
    response.writeHead(404);
    response.end('Not found');
    return;
  }
  const file = join(scannerFolder, safePath);
  try {
    if (!(await stat(file)).isFile()) throw new Error('not a file');
    const contents = await readFile(file);
    response.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    response.end(contents);
  } catch {
    response.writeHead(404);
    response.end('Not found');
  }
});

server.listen(port, forPhone ? '0.0.0.0' : '127.0.0.1', () => {
  console.log(`Tutti Score Scanner: http://localhost:${port}/app/`);
  if (forPhone) console.log('On a phone on the same Wi-Fi: http://<this computer\'s address>:8080/app/');
});
