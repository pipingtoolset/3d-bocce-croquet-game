import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import * as figure from '../lib/figure.js';
import { Figure, LOOKS, LOOK_ORDER, heightOf } from '../lib/figure.js';
import { readFileSync } from 'node:fs';
import { HERO_CROP, FACE_CROP, MOODS, MOOD_LOOKS, moodStyle } from '../lib/portraits.js';
import { poseStriker } from '../sims/croquet/stance.js';
import { poseThrower, relPose } from '../sims/bocce/game.js';
import { malletMesh } from '../sims/common/kit.js';
import { poseSpectator, REACTIONS } from '../sims/common/react.js';
import { stand } from '../sims/common/kit.js';

const IN = 0.0254;
const headY = id => { const f = new Figure({ look: id }); f.setFK({ root: [0, 0.95, 0], yaw: 0, joints: {} }); f.root.updateMatrixWorld(true); return f.j.head.getWorldPosition(f.root.position.clone()).y; };

test('nine players, each with a card and a name', () => {
  assert.deepEqual(LOOK_ORDER, ['polo', 'shades', 'cap', 'brad', 'jbock', 'haus', 'ari', 'clara', 'luigi']);
  for (const id of LOOK_ORDER) assert.ok(LOOKS[id] && LOOKS[id].name, id);
  assert.equal(LOOKS.brad.name, 'Brad'); assert.equal(LOOKS.jbock.name, 'JBock'); assert.equal(LOOKS.haus.name, 'Haus'); assert.equal(LOOKS.ari.name, 'Ari');
  assert.equal(LOOKS.clara.name, 'Clara'); assert.equal(LOOKS.luigi.name, 'Luigi');
});
test('every player has the art the home screen and the cards ask for, and the numbers that cut a face from it', () => {
  for (const id of LOOK_ORDER) {
    for (const kind of ['card', 'hero']) assert.ok(existsSync(new URL(`../art/players/${id}-${kind}.webp`, import.meta.url)), `art/players/${id}-${kind}.webp`);
    assert.ok(HERO_CROP[id] && HERO_CROP[id].w > 0, `${id}: no hero crop`); assert.ok(FACE_CROP[id] && FACE_CROP[id].r > 0, `${id}: no face crop`);
  }
});
test('heights: Brad 3 in shorter than the tallest, JBock 1 in shorter, Haus the same, Clara 4 in and Luigi 5 in shorter, and the figures are drawn that way', () => {
  const tallest = Math.max(...['polo', 'shades', 'cap'].map(heightOf));
  const close = (a, b, why) => assert.ok(Math.abs(a - b) < 1e-9, `${why}: ${a} vs ${b}`);
  close(tallest - heightOf('brad'), 3 * IN, 'Brad');
  close(tallest - heightOf('jbock'), 1 * IN, 'JBock');
  close(heightOf('haus'), tallest, 'Haus');
  close(tallest - heightOf('ari'), 21 * IN, 'Ari');   // a child: about 4 ft 2 in
  close(tallest - heightOf('clara'), 4 * IN, 'Clara');   // about 5 ft 7 in
  close(tallest - heightOf('luigi'), 5 * IN, 'Luigi');   // about 5 ft 6 in
  const top = headY('polo');
  for (const [id, inches] of [['brad', 3], ['jbock', 1], ['haus', 0], ['ari', 21], ['clara', 4], ['luigi', 5]]) {
    assert.ok(Math.abs((top - headY(id)) - top * inches * IN / 1.8) < 0.002, `${id} head height`);
  }
});
test('builds: Brad is the softest through the middle, Haus the broadest, everyone new in shorts, Haus in sunglasses', () => {
  const b = id => LOOKS[id].body || {};
  assert.ok(b('brad').belly > b('haus').belly && b('brad').belly > (b('jbock').belly || 0));
  assert.ok(b('haus').shoulders > b('jbock').shoulders && b('haus').chest > b('jbock').chest && LOOKS.haus.build > LOOKS.jbock.build);
  for (const id of ['brad', 'jbock', 'haus']) assert.equal(LOOKS[id].shorts, true, id);
  assert.equal(LOOKS.haus.glasses, true); assert.equal(LOOKS.haus.hair, 'buzz');
});

test('Ari is a child: by far the smallest, slim, clean-faced, in a polo and long trousers, and the only junior', () => {
  const L = LOOKS.ari, b = L.body || {};
  assert.ok(heightOf('ari') < heightOf('brad') - 0.4, 'far smaller than the shortest grown-up');
  assert.equal(L.top, 'polo'); assert.ok(!L.shorts); assert.equal(L.stubble, 0); assert.ok(!L.beard); assert.equal(L.glasses, false); assert.equal(L.cap, null);
  assert.ok(b.shoulders < 1 && b.chest < 1 && b.waist < 1 && L.build < 1, 'a slim build');
  assert.ok(L.head[0] > 1.1 && L.head[1] > 1.1, 'a child\'s larger head for the body');
  for (const id of LOOK_ORDER) { assert.equal(!!LOOKS[id].junior, id === 'ari', id); assert.equal(new Figure({ look: id }).junior, id === 'ari', `${id} figure`); }
});
test('the looks given out when nobody picked one (a bot, a seat with no look) are the eight grown-ups, the first six in their old order: a junior is only ever picked', () => {
  assert.deepEqual(figure.AUTO_LOOKS, ['polo', 'shades', 'cap', 'brad', 'jbock', 'haus', 'clara', 'luigi']);
  // Brad's lost turns go by look, and a look nobody picked goes by seat: in every size of game Brad must still be the fourth seat only
  for (let seat = 0; seat < 8; seat++) assert.equal(figure.AUTO_LOOKS[seat % figure.AUTO_LOOKS.length] === 'brad', seat === 3, `seat ${seat}`);
  assert.deepEqual(figure.AUTO_LOOKS, LOOK_ORDER.filter(id => !LOOKS[id].junior));
});
test('bots fill the empty seats with players nobody on the lawn has: no player twice, unless two people picked the same one', () => {
  const { fillLooks, AUTO_LOOKS } = figure, none = n => Array(n).fill(null);
  // nobody picked: every seat keeps the look it has always had, Brad in the fourth
  for (const n of [4, 6, 8]) assert.deepEqual(fillLooks(none(n)), AUTO_LOOKS.slice(0, n));
  // a person as Brad in the first seat: the fourth seat's bot is no longer Brad, and nobody else moved
  assert.deepEqual(fillLooks(['brad', null, null, null, null, null]), ['brad', 'shades', 'cap', 'polo', 'jbock', 'haus']);
  // a person as Shades in the first seat: the second seat's bot gives Shades up
  assert.deepEqual(fillLooks(['shades', null, null, null]), ['shades', 'polo', 'cap', 'brad']);
  // two people who each picked Cap keep him, and no bot is a third
  assert.deepEqual(fillLooks(['cap', 'cap', null, null]), ['cap', 'cap', 'polo', 'brad']);
  // a junior is still only ever picked
  assert.deepEqual(fillLooks(['ari', null, null, null]), ['ari', 'shades', 'cap', 'brad']);
  // every mix of people in an eight-ball game: no bot shares a look with anyone
  const r = (() => { let a = 5; return () => (a = (a * 1103515245 + 12345) % 2147483648) / 2147483648; })();
  for (let k = 0; k < 500; k++) {
    const picked = Array.from({ length: [4, 6, 8][k % 3] }, () => (r() < 0.5 ? null : LOOK_ORDER[Math.floor(r() * LOOK_ORDER.length)]));
    const out = fillLooks(picked), bots = out.filter((_, i) => !picked[i]);
    picked.forEach((look, i) => { if (look) assert.equal(out[i], look); });
    assert.equal(new Set(bots).size, bots.length, `${picked}`);
    for (const b of bots) { assert.ok(!picked.includes(b), `${picked} -> ${out}`); assert.ok(!LOOKS[b].junior); }
  }
});
test('a junior is stood as a full-size player would be, in a frame scaled to them: the same bend in every joint, feet on the turf', () => {
  const V = () => new figure.Figure({ look: 'polo' }).root.position.clone();
  const at = o => o.getWorldPosition(V());
  const bend = (f, a, b, c) => { const u = at(f.j[a]).sub(at(f.j[b])), w = at(f.j[c]).sub(at(f.j[b])); return Math.acos(u.dot(w) / u.length() / w.length()) * 180 / Math.PI; };
  // a stride like the bocce throw's: hips forward and low, the left foot a long step ahead and lifted a little
  const spot = { x: 2, z: -3, ground: 0.1, yaw: 30, pelvis: [0.18, 0.7, 0.2], joints: { pelvis: [30, 0, 0] }, feet: { L: [0.29, 0.5, 0.03], R: [0.07, 0, 0] } };
  const big = new Figure({ look: 'polo' }), kid = new Figure({ look: 'ari' }), k = kid.size;
  const Wb = stand(big, spot), Wk = stand(kid, spot);
  for (const s of ['L', 'R']) assert.ok(Math.abs(bend(big, 'hip' + s, 'knee' + s, 'ankle' + s) - bend(kid, 'hip' + s, 'knee' + s, 'ankle' + s)) < 0.5, `${s} knee`);
  assert.ok(Math.abs(at(kid.j.ankleR).y - (0.1 + 0.078 * k)) < 0.003, `right ankle at ${at(kid.j.ankleR).y.toFixed(3)}`);
  assert.ok(Math.abs(at(kid.j.ankleL).y - (0.1 + (0.078 + 0.03) * k)) < 0.003, 'left foot lifted in proportion');
  assert.ok(Math.abs(at(kid.j.torso).y - (0.1 + 0.7 * k)) < 0.003, 'hips at the same height for their size');
  // every point of the stance is the grown-up's, drawn in toward the spot by the junior's size
  const o = Wb([0, 0, 0]), p = Wb([0.29, 0, 0.5]), q = Wk([0.29, 0, 0.5]);
  assert.ok(q.distanceTo(o.clone().lerp(p, k)) < 1e-9);
  assert.ok(Wk([0, 0, 0]).distanceTo(o) < 1e-9, 'the spot itself does not move');
});

// ---- no spectators: the nine players are the only people built ----
test('looks: only the nine players, no spectator looks and no swimwear', () => {
  assert.equal(/** @type {any} */ (figure).GUESTS, undefined, 'the beach club guests are gone');
  assert.deepEqual(Object.keys(LOOKS).sort(), [...LOOK_ORDER].sort());
  for (const L of Object.values(LOOKS)) { assert.notEqual(L.top, 'swim'); assert.equal(/** @type {any} */ (L).swim, undefined); assert.equal(/** @type {any} */ (L).guest, undefined); }
});
test('figures: a player can still be posed as an onlooker (Brad\'s mishap), every reaction, seated or standing', () => {
  const fig = new Figure({ look: 'polo' });
  assert.equal(/** @type {any} */ (fig).simplify, undefined, 'the crowd-only cheap figure is gone');
  for (const kind of REACTIONS) for (const seat of [null, 0.42]) {
    poseSpectator(fig, { x: 1, z: 2, yaw: 90, ground: 0, seat }, kind, 0.7, 0.3);
    const h = fig.j.head.getWorldPosition(fig.root.position.clone());
    assert.ok(Number.isFinite(h.y) && h.y > (seat ? 0.8 : 1.2) && h.y < 1.9, `${kind} ${seat ? 'seated' : 'standing'}: head at ${h.y.toFixed(2)}`);
  }
});

// ---- Clara and Luigi: what only they wear is built only for them ----
const tally = f => { let meshes = 0, shown = 0, tris = 0; f.root.traverse(o => { if (!o.isMesh) return; meshes++; let v = true; for (let p = o; p; p = p.parent) v = v && p.visible; if (v) { shown++; tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; } }); return [meshes, shown, tris]; };
test('the seven players before Clara and Luigi are built exactly as they were: the same meshes, the same triangles', () => {
  const WAS = { polo: [120, 90, 81954], shades: [120, 89, 76882], cap: [120, 75, 69926], brad: [117, 73, 69110], jbock: [117, 83, 73094], haus: [117, 73, 74356], ari: [120, 77, 75482] };
  for (const id in WAS) { const f = new Figure({ look: id }); assert.deepEqual(tally(f), WAS[id], id);
    for (const part of ['skirt', 'braces', 'braidHair', 'visor', 'flatCap', 'tash', 'earrings']) assert.equal(f.parts[part], undefined, `${id} carries no ${part}`);
    assert.equal(/** @type {any} */ (f).braids, undefined, `${id} has no braids`); assert.equal(f.M.shirt.map, null, `${id}: a plain shirt`); }
});
test('Clara: a grown woman in a visor, braids, a trimmed polo and a pleated skirt; Luigi: an older, stocky man in a flat cap, moustache, check shirt and braces', () => {
  const c = new Figure({ look: 'clara' }), l = new Figure({ look: 'luigi' });
  for (const part of ['skirt', 'braidHair', 'visor', 'earrings']) assert.ok(c.parts[part] && c.parts[part].visible, `Clara's ${part}`);
  for (const part of ['braces', 'flatCap', 'tash']) assert.ok(l.parts[part] && l.parts[part].visible, `Luigi's ${part}`);
  assert.equal(/** @type {any} */ (c).braids.length, 2); assert.ok(l.M.shirt.map, 'the check is woven into the shirt');
  assert.ok(!c.parts.capBack.visible && !l.parts.capBack.visible && !c.parts.hairShort.visible && l.parts.hairShort.visible);
  assert.ok(!LOOKS.clara.junior && !LOOKS.luigi.junior && heightOf('clara') > 1.65 && heightOf('luigi') > 1.65, 'grown-ups');
  assert.ok(LOOKS.luigi.body.belly > 0.03 && LOOKS.luigi.body.waist > 1.1 && LOOKS.clara.body.waist < 0.9, 'stocky; athletic');
  // not much dearer to draw than the players already here (Polo: 90 meshes showing)
  assert.ok(tally(c)[1] <= 92 && tally(l)[1] <= 92, `${tally(c)} / ${tally(l)}`);
});
test('the skirt is bound to the hips and thighs: every point is fully weighted, the waist to the trunk, the hem mostly to the legs', () => {
  const g = new Figure({ look: 'clara' }).parts.skirt.geometry, w = g.attributes.skinWeight, p = g.attributes.position;
  let hem = 0, hemLeg = 0;
  for (let i = 0; i < w.count; i++) {
    const sum = w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i); assert.ok(Math.abs(sum - 1) < 1e-6, `weights at ${i}: ${sum}`);
    if (p.getY(i) < 0.7) { hem++; hemLeg += w.getY(i) + w.getZ(i); }
  }
  assert.ok(hem > 0 && hemLeg / hem > 0.8, 'the hem follows the thighs');
  assert.ok(g.attributes.color, 'the stripe is painted on: one mesh');
});
test('Clara in play: the skirt and braids stay finite and off the turf in the croquet stance and the deepest bocce lunge, and the braids hang down', () => {
  const V = () => new figure.Figure({ look: 'polo' }).root.position.clone();
  const check = (f, why) => {
    f.root.updateMatrixWorld(true);
    for (const b of /** @type {any} */ (f).braids) { const top = b.g.getWorldPosition(V()), tip = b.g.localToWorld(V().set(0, -0.24, 0));
      assert.ok(Number.isFinite(tip.y) && tip.y < top.y - 0.2 && tip.y > 0.5, `${why}: a braid from ${top.y.toFixed(2)} to ${tip.y.toFixed(2)}`); }
    const sk = f.parts.skirt, p = sk.geometry.attributes.position, v = V(); let lo = Infinity;
    for (let i = 0; i < p.count; i += 7) { sk.getVertexPosition(i, v); v.applyMatrix4(sk.matrixWorld); assert.ok(Number.isFinite(v.y), why); lo = Math.min(lo, v.y); }
    assert.ok(lo > 0.25, `${why}: the hem is at ${lo.toFixed(2)} m`);
  };
  const f = new Figure({ look: 'clara' });
  for (const th of [-38, 0, 20]) { poseStriker(f, malletMesh(), { x: 0, z: 3, aim: 20, th }); check(f, `putt at ${th}`); }
  for (const [s, l] of [[1, 0], [0.5, 1]]) { poseThrower(f, { rp: { x: 0, z: 2 }, d: 1, yaw: 0, o: relPose(s, l), pull: s }); check(f, `throw ${s}/${l}`); }
});

// ---- art ----
const size = file => { const b = readFileSync(new URL(`../${file}`, import.meta.url)); assert.equal(b.toString('latin1', 8, 16), 'WEBPVP8 ', `${file}: a plain lossy WebP`); return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff, b.length]; };
test('player art is the size the screens ask for: cards 420 x 560, heroes 600 x 800, and no file is heavy', () => {
  for (const id of LOOK_ORDER) {
    const card = size(`art/players/${id}-card.webp`), hero = size(`art/players/${id}-hero.webp`);
    assert.deepEqual(card.slice(0, 2), [420, 560], `${id} card`); assert.deepEqual(hero.slice(0, 2), [600, 800], `${id} hero`);
    assert.ok(card[2] < 90e3 && hero[2] < 160e3, `${id}: ${card[2]} and ${hero[2]} bytes`);
    const h = HERO_CROP[id], c = FACE_CROP[id];
    assert.ok(h.x >= 0 && h.x + h.w <= 1 && h.y >= 0 && h.y + h.w * 0.75 <= 1, `${id}: the hero frame is inside the picture`);
    assert.ok(c.x - c.r >= 0 && c.x + c.r <= 1 && (c.y - c.r * 0.75) >= 0 && c.y + c.r * 0.75 <= 1, `${id}: the face circle is inside the card`);
  }
});
test('mood faces: a 2 x 2 sheet of squares for the players who have one, and moodStyle cuts each face from it', () => {
  assert.deepEqual(MOODS, ['happy', 'focused', 'shocked', 'laughing']);
  for (const id of MOOD_LOOKS) {
    assert.ok(LOOKS[id], id); const [w, h, bytes] = size(`art/players/${id}-moods.webp`);
    assert.ok(w === h && w / 2 >= 160 && w / 2 <= 200, `${id}: cells of ${w / 2} px`); assert.ok(bytes < 40e3, `${id}: ${bytes} bytes`);
    const seen = new Set();
    for (const m of MOODS) { const s = moodStyle(id, m); assert.equal(s.backgroundImage, `url(art/players/${id}-moods.webp)`); assert.equal(s.backgroundSize, '200% 200%'); assert.match(s.backgroundPosition, /^(0|100)% (0|100)%$/); seen.add(s.backgroundPosition); }
    assert.equal(seen.size, 4, `${id}: four different faces`);
  }
  assert.equal(moodStyle('polo', 'happy').backgroundPosition, '0% 0%'); assert.equal(moodStyle('polo', 'focused').backgroundPosition, '100% 0%');
  assert.equal(moodStyle('polo', 'shocked').backgroundPosition, '0% 100%'); assert.equal(moodStyle('polo', 'laughing').backgroundPosition, '100% 100%');
  // no sheet, no style: the caller keeps the usual face
  for (const id of LOOK_ORDER.filter(l => !MOOD_LOOKS.includes(l))) { assert.equal(moodStyle(id, 'happy'), null, id); assert.ok(!existsSync(new URL(`../art/players/${id}-moods.webp`, import.meta.url)), `${id} has a sheet but is not listed`); }
  assert.equal(moodStyle('polo', 'bored'), null); assert.equal(moodStyle('nobody', 'happy'), null); assert.equal(moodStyle(undefined, undefined), null);
});
