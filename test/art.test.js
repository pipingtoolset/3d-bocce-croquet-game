// Every picture the game asks for is in the repository, is the kind of file its name says, and is small enough for a phone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { COURTS } from '../sims/common/courts.js';
import { LOOK_ORDER } from '../lib/figure.js';
import { MALLETS, GRIPS, PATTERNS } from '../lib/profile.js';
import { MOOD_LOOKS, CROQUET_ART, artOf, HERO_CROP, FACE_CROP } from '../lib/portraits.js';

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
  for (const name of ['clubhouse', 'empty-record', 'invite', 'waiting']) { webp(`art/screens/${name}.webp`, 140e3); assert.ok(code.includes(`picture('${name}')`) || code.includes(`'${name}' :`), `${name} is shown`); }
  webp('art/screens/dogs.webp', 80e3); assert.ok(read('sims/croquet/game.js').includes("image: 'art/screens/dogs.webp'"));
  webp('art/home/backdrop.webp', 200e3); assert.ok(read('app.css').includes('url(art/home/backdrop.webp)'));
  for (const f of ['ui/menu.css', 'ui/screens.css']) assert.ok(!/url\((?!['"]?data:)/.test(read(f)), `${f}: a url there resolves from ui/, so pictures go in app.css`);
  webp('art/callouts/wicket.webp', 80e3); assert.ok(read('sims/croquet/game.js').includes("'wicket'") && read('sims/croquet/game.js').includes('hud.callout(burst)'));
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

test('every player has a card and a hero, and the three who hold a bocce ball have a second pair with a mallet for croquet', () => {
  for (const look of LOOK_ORDER) for (const game of ['croquet', 'bocce']) {
    const id = artOf(look, game);
    assert.equal(id, game === 'croquet' && CROQUET_ART.includes(look) ? `${look}-croquet` : look);
    webp(`art/players/${id}-hero.webp`, 150e3); webp(`art/players/${id}-card.webp`, 90e3);
    assert.ok(HERO_CROP[id] && FACE_CROP[id], `${id} has its crops`);
  }
  assert.deepEqual(CROQUET_ART, ['brad', 'haus', 'luigi']);
});
test('the pictures of sets 3 and 4 are all there and asked for', () => {
  const app = read('app.js'), croquet = read('sims/croquet/game.js'), bocce = read('sims/bocce/game.js');
  // across the top of a card or a banner
  for (const name of ['lobby-host', 'finding-match', 'reconnecting', 'room-closed', 'room-full', 'update-ready', 'player-left']) { webp(`art/screens/${name}.webp`, 140e3); assert.ok(app.includes(`'${name}'`), `${name} is shown`); }
  webp('art/screens/equipment.webp', 140e3); assert.ok(read('ui/equipment.js').includes("picture('equipment')"));
  webp('art/screens/good-game.webp', 140e3); assert.ok(croquet.includes("'good-game'"));
  // the bursts: croquet's and bocce's
  for (const name of ['hit', 'far-stake', 'home-stake', 'partners', 'your-turn']) { webp(`art/callouts/${name}.webp`, 80e3); assert.ok(croquet.includes(`'${name}'`), `${name} burst`); }
  for (const name of ['point', 'kiss', 'out']) { webp(`art/callouts/${name}.webp`, 80e3); assert.ok(bocce.includes(`'${name}'`), `${name} burst`); }
  // the teaching pictures: the four hit choices and How to play
  for (const name of ['foot-on', 'no-foot', 'mallet-head', 'play-here', 'wicket-clear', 'wicket-jaws', 'off-lawn']) { webp(`art/teach/${name}.webp`, 50e3); assert.ok(croquet.includes(name), `${name} is shown`); }
  for (const name of ['bocce-pallino', 'bocce-point', 'bocce-loft']) { webp(`art/teach/${name}.webp`, 50e3); assert.ok(bocce.includes(`'${name}'`), `${name} is shown`); }
  // the Play screen's tiles
  for (const name of ['croquet', 'bocce', 'practice', 'join']) { webp(`art/tiles/${name}.webp`, 30e3); assert.ok(app.includes(`'${name}');`), `${name} tile`); }
  // the win clips: small enough for a phone, each with its poster
  for (const g of ['croquet', 'bocce']) {
    const clip = file(`media/win-${g}.mp4`); assert.equal(clip.toString('latin1', 4, 8), 'ftyp'); assert.ok(clip.length < 1.5e6, `win-${g}.mp4: ${clip.length} bytes`);
    const poster = file(`media/win-${g}.jpg`); assert.equal(poster[0], 0xff); assert.equal(poster[1], 0xd8);
    assert.ok((g === 'croquet' ? croquet : bocce).includes(`media/win-${g}.mp4`));
  }
});

test('set 5: every ready-made mallet, grip and bocce pattern has its picture, and Equipment shows them', () => {
  const eq = read('ui/equipment.js');
  for (const [list, kind] of [[MALLETS, 'mallet'], [GRIPS, 'grip'], [PATTERNS, 'bocce']]) {
    for (const it of list) webp(`art/gear/${kind}-${it.id}.webp`, 12e3);
    assert.ok(eq.includes('gearPicture(`' + kind + '-${x.id}`'), `${kind} pictures are shown`);
  }
  assert.equal(readdirSync(new URL('../art/gear/', import.meta.url)).length, MALLETS.length + GRIPS.length + PATTERNS.length, 'nothing in art/gear goes unused');
  // every pattern that can be picked is one the 3D ball can wear
  const kit = read('sims/common/kit.js');
  for (const p of PATTERNS) if (p.id !== 'plain') assert.ok(kit.includes(`pattern === '${p.id}'`), `${p.id} is drawn on the ball`);
});
