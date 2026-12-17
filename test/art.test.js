// Every picture the game asks for is in the repository, is the kind of file its name says, and is small enough for a phone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { COURTS } from '../sims/common/courts.js';
import { LOOK_ORDER } from '../lib/figure.js';
import { MOOD_LOOKS } from '../lib/portraits.js';

const file = p => readFileSync(new URL(`../${p}`, import.meta.url));
const webp = (p, max) => { const b = file(p); assert.equal(b.toString('latin1', 0, 4), 'RIFF', p); assert.equal(b.toString('latin1', 8, 12), 'WEBP', p); assert.ok(b.length < max, `${p}: ${b.length} bytes`); };
const read = p => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('every court has its picture on its card in the New game sheet', () => {
  const css = read('app.css');
  for (const g of Object.keys(COURTS)) for (const c of COURTS[g]) {
    webp(`art/courts/${g}-${c.id}.webp`, 40e3);
    assert.match(css, new RegExp(`\\[data-court="${g}-${c.id}"\\] \\.court-swatch\\{background:#[0-9a-f]{6} url\\(art/courts/${g}-${c.id}\\.webp\\)`), `${g}-${c.id} swatch`);
  }
});
test('every player has a mood sheet', () => {
  assert.deepEqual([...MOOD_LOOKS].sort(), [...LOOK_ORDER].sort());
});
test('the pictures on the menu screens, the home backdrop, the dogs and the WICKET! burst are all there and asked for', () => {
  const code = ['ui/shop.js', 'ui/leaders.js', 'ui/social.js', 'app.js'].map(read).join('\n');
  for (const name of ['clubhouse', 'empty-record', 'invite', 'waiting']) { webp(`art/screens/${name}.webp`, 140e3); assert.ok(code.includes(`picture('${name}')`), `${name} is shown`); }
  webp('art/screens/dogs.webp', 80e3); assert.ok(read('sims/croquet/game.js').includes("image: 'art/screens/dogs.webp'"));
  webp('art/home/backdrop.webp', 200e3); assert.ok(read('app.css').includes('url(art/home/backdrop.webp)'));
  for (const f of ['ui/menu.css', 'ui/screens.css']) assert.ok(!/url\((?!['"]?data:)/.test(read(f)), `${f}: a url there resolves from ui/, so pictures go in app.css`);
  webp('art/callouts/wicket.webp', 80e3); assert.ok(read('sims/croquet/game.js').includes("hud.callout('wicket')"));
  for (const name of readdirSync(new URL('../art/screens/', import.meta.url))) assert.match(name, /\.webp$/, `art/screens/${name}`);
});
test('the site icons and the link-preview picture are there; the store art stays out of the build', () => {
  for (const [p, size] of [['icons/icon-512.png', 512], ['icons/icon-192.png', 192], ['icons/apple-touch-icon.png', 180], ['icons/favicon-32.png', 32]]) {
    const b = file(p); assert.equal(b.toString('latin1', 1, 4), 'PNG', p); assert.equal(b.readUInt32BE(16), size, `${p} width`); assert.equal(b.readUInt32BE(20), size, `${p} height`);
  }
  const og = file('og.jpg'); assert.equal(og[0], 0xff); assert.equal(og[1], 0xd8); assert.ok(og.length < 300e3);
  assert.ok(existsSync(new URL('../store/app-icon-1024.png', import.meta.url)));
  assert.ok(!read('scripts/build.mjs').includes("'store'"), 'the build does not copy store/');
});
