// Local development server (not part of the site: the build does not copy it). It serves the repository as files and
// answers /api/room with the real room function over a store kept in memory, so online rooms work on one computer with
// nothing to sign in to. Rooms are gone when it stops.
//   node scripts/dev-server.mjs [port]        (default 8888; this computer only)
// Then open http://127.0.0.1:8888/ and, for a second phone, the same address in a private window.
import { createServer } from 'node:http';
import { readFile, realpath, stat } from 'node:fs/promises';
import { extname, isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handle } from '../netlify/functions/room.mjs';
import { handleCount } from '../netlify/functions/count.mjs';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8',
  '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.mp4': 'video/mp4' };

/** The rooms, in memory: the same three calls the Netlify Blobs store answers (see blobsAdapter in room.mjs). */
function memStore() {
  const m = new Map(); let n = 0;
  return {
    async read(code) { const r = m.get(code); return r ? { room: structuredClone(r.room), etag: r.etag } : null; },
    async write(code, room, etag) {
      const cur = m.get(code);
      if (etag === null ? cur : !cur || cur.etag !== etag) return false;
      m.set(code, { room: structuredClone(room), etag: `e${++n}` }); return true;
    },
    async remove(code) { m.delete(code); },
  };
}

/** Whether a path, already resolved, lies inside root with no hidden part (.git, .env, .superpowers) on the way to it. */
function inside(root, file) {
  const rel = relative(root, file);
  return !!rel && !isAbsolute(rel) && rel.split(/[\\/]/).every(part => part && part !== '..' && !part.startsWith('.'));
}
/**
 * The file a request path names, or null when it is not served: a path that does not decode, one written with a backslash
 * or a control character (Windows reads a backslash as a folder separator, so it would slip past a check made on '/'),
 * anything outside root or hidden, and any kind of file the site does not use.
 * @param {string} root @param {string} pathname the path as it came in the request, still percent-encoded
 */
export function fileFor(root, pathname) {
  let path; try { path = decodeURIComponent(pathname); } catch { return null; }
  if ([...path].some(ch => ch === '\\' || ch.charCodeAt(0) < 32)) return null;
  if (path.endsWith('/')) path += 'index.html';
  const file = resolve(root, `.${path}`);
  return inside(root, file) && TYPES[extname(file).toLowerCase()] ? file : null;
}
/** A browser on this computer asked for this computer by name. Any other name is another site pointed here (DNS rebinding). */
export const hostOk = (host, port) => host === `127.0.0.1:${port}` || host === `localhost:${port}`;

const plain = (res, status, text) => { res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(text); };

/** The server, not yet listening. root: the folder it serves (the repository). */
export function devServer(root = ROOT) {
  const store = memStore(), put = async key => { console.log(`count ${key}`); };   // counts are only shown here, never kept
  const home = realpath(root);   // links and short names resolved, to compare with a file's real place
  return createServer(async (req, res) => {
  try {
    const port = req.socket.localPort, host = req.headers.host || '';
    if (!hostOk(host, port)) return plain(res, 403, 'Not served under that name.');
    const url = new URL(req.url || '/', `http://127.0.0.1:${port}`);
    if (url.pathname === '/api/room' || url.pathname === '/api/count') {
      // a page from another site may not use the rooms: a browser names the page's site in Origin
      const origin = req.headers.origin;
      if (origin !== undefined && origin !== `http://${host}`) return plain(res, 403, 'Not served to that site.');
      const chunks = []; for await (const c of req) chunks.push(c);
      const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : Buffer.concat(chunks);
      const asked = new Request(url, { method: req.method, body });
      const out = url.pathname === '/api/count' ? await handleCount(asked, put) : await handle(asked, store, Date.now(), put);
      res.writeHead(out.status, Object.fromEntries(out.headers)); res.end(out.status === 204 ? undefined : await out.text()); return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return plain(res, 405, 'Use GET.');
    // only the site's own kinds of file, inside the repository, and nothing hidden
    const file = fileFor(root, url.pathname);
    if (!file) return plain(res, 403, 'Not served.');
    const info = await stat(file).catch(() => null);
    if (!info || !info.isFile()) return plain(res, 404, 'Not found.');
    // the same test on where the file really is: a folder link, or a Windows short name, can lead somewhere else
    if (!inside(await home, await realpath(file))) return plain(res, 403, 'Not served.');
    res.writeHead(200, { 'Content-Type': TYPES[extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.end(req.method === 'HEAD' ? undefined : await readFile(file));
  } catch (err) {
    console.error(err); if (!res.headersSent) plain(res, 500, 'Server error.'); else res.end();
  }
  });
}

// run as a program (not loaded by a test): listen on this computer only
if (process.argv[1] && resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  const port = Number(process.argv[2]) || 8888;
  devServer().listen(port, '127.0.0.1', () => console.log(`BackYard Bocce & Croquet dev server: http://127.0.0.1:${port}/  (rooms are kept in memory)`));
}
