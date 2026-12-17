// The phone app's edition (lib/edition.js, `npm run build:app`): croquet only, every file bundled, rooms by the site's
// full address, and a room server that lets the app's pages read its answers and nobody else's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gamesOf, apiBase, SITE, EDITION, GAMES_ON } from '../lib/edition.js';
import { withCors, APP_ORIGINS } from '../netlify/lib/cors.mjs';
import { build } from 'esbuild';
import { defineFor } from '../scripts/edition-define.mjs';

test('the website plays both games on its own site; the app plays croquet and reaches the site by name', () => {
  assert.equal(EDITION, 'web'); assert.deepEqual(GAMES_ON, ['croquet', 'bocce']);
  assert.deepEqual(gamesOf('app'), ['croquet']); assert.equal(apiBase('web'), ''); assert.equal(apiBase('app'), SITE);
  assert.match(SITE, /^https:\/\/[a-z0-9-]+\.netlify\.app$/);
});

test('the app build has every file the game needs, croquet only, rooms at the site, and the website build is unchanged', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sf-app-'));
  try {
    const run = args => execFileSync(process.execPath, ['scripts/build.mjs', ...args], { cwd: new URL('..', import.meta.url), stdio: 'pipe' });
    run(['--app', '--out', join(dir, 'app')]); run(['--out', join(dir, 'web')]);
    for (const f of ['index.html', 'app.js', 'app.css', 'licenses.html', 'manifest.webmanifest', 'art/players/polo-card.webp', 'media/trailer.mp4', 'licenses/THREE-LICENSE.txt'])
      assert.ok(existsSync(join(dir, 'app', f)), `${f} is in the app`);
    const app = readFileSync(join(dir, 'app', 'app.js'), 'utf8'), web = readFileSync(join(dir, 'web', 'app.js'), 'utf8');
    assert.notEqual(app, web, 'the setting changed the app\'s bundle');
    assert.match(readFileSync(join(dir, 'app', 'build.txt'), 'utf8'), /app edition/);
    assert.ok(!/https?:\/\/(?!3d-bocce-croquet-game\.netlify\.app)[a-z0-9.-]+\/[^"'`]*\.(?:js|css)/.test(app), 'no code loaded from another site');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the build setting makes the app croquet only, with the rooms at the site by name', async () => {
  for (const [isApp, games, api] of [[true, ['croquet'], SITE], [false, ['croquet', 'bocce'], '']]) {
    const r = await build({ entryPoints: [new URL('../lib/edition.js', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1')], bundle: true, format: 'esm', write: false, define: defineFor(isApp), logLevel: 'silent' });
    const m = await import(`data:text/javascript;base64,${Buffer.from(r.outputFiles[0].text).toString('base64')}`);
    assert.deepEqual(m.GAMES_ON, games); assert.equal(m.API, api); assert.equal(m.EDITION, isApp ? 'app' : 'web');
  }
});

test('an invite from the app is a link any phone can open: the website\'s, never the app\'s own page', async () => {
  globalThis.localStorage = /** @type {any} */ ({ getItem: () => null, setItem() {}, removeItem() {} });
  const { inviteLink } = await import('../lib/net.js');
  assert.equal(inviteLink('ABCDE', 'app', { origin: 'capacitor://localhost', pathname: '/index.html' }), `${SITE}/?join=ABCDE`);
  assert.equal(inviteLink('ABCDE', 'web', { origin: 'https://3d-bocce-croquet-game.netlify.app', pathname: '/' }), 'https://3d-bocce-croquet-game.netlify.app/?join=ABCDE');
});

test('the room server lets the app\'s pages read its answers and asks nothing new of anyone else', async () => {
  const ok = () => new Response('{"a":1}', { status: 200, headers: { 'Content-Type': 'application/json' } });
  for (const origin of APP_ORIGINS) {
    const pre = await withCors(new Request('https://x/api/room', { method: 'OPTIONS', headers: { origin } }), ok);
    assert.equal(pre.status, 204); assert.equal(pre.headers.get('access-control-allow-origin'), origin); assert.match(pre.headers.get('access-control-allow-headers'), /Content-Type/);
    const r = await withCors(new Request('https://x/api/room', { method: 'POST', headers: { origin }, body: '{}' }), ok);
    assert.equal(r.status, 200); assert.equal(r.headers.get('access-control-allow-origin'), origin); assert.equal(await r.text(), '{"a":1}');
  }
  const other = await withCors(new Request('https://x/api/room', { method: 'POST', headers: { origin: 'https://evil.example' }, body: '{}' }), ok);
  assert.equal(other.headers.get('access-control-allow-origin'), null);
  assert.equal((await withCors(new Request('https://x/api/room', { method: 'OPTIONS', headers: { origin: 'https://evil.example' } }), ok)).status, 403);
  const same = await withCors(new Request('https://x/api/room?code=ABCDE'), ok);
  assert.equal(same.headers.get('access-control-allow-origin'), null, 'the website itself needs no leave');
});
