// A posable 3D athlete. Two ways to drive it, mixable per limb:
//  1. Forward kinematics: joint angles in degrees (what Claude-generated sims use).
//  2. Inverse kinematics: put a hand or foot at a world point, with an elbow or
//     knee pole direction (what the croquet stroke uses to keep both hands on the mallet).
//
// Figure frame: faces +Z, +Y up, +X is the athlete's LEFT. Standing pelvis is
// at y = 0.95 m. Total height is about 1.80 m.
//
// Joint angle conventions (degrees, rest = standing, arms hanging):
//  pelvis/spine/chest: [flex forward +, twist toward own left +, side bend toward own right +]
//  neck/head:          [nod down +, turn left +, tilt right +]
//  shoulderL/R:        [flex (arm forward/up, 90 = horizontal, 180 = overhead), abduct (out to the side), twist]
//  elbowL/R:           [flex 0 straight .. 150]
//  wristL/R:           [flex palm-side +, deviation, twist]
//  hipL/R:             [flex (thigh forward), abduct (out), twist]
//  kneeL/R:            [flex 0 straight .. 150]
//  ankleL/R:           [toes up +]
import { THREE, mat, mesh } from './stage.js';

const D2R = Math.PI / 180;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export const DIMS = { pelvisY: 0.95, hipX: 0.09, hipY: -0.04, spineY: 0.09, chestY: 0.22, neckY: 0.25, headY: 0.07,
  shX: 0.19, shY: 0.19, upper: 0.335, fore: 0.265, hand: 0.085, thigh: 0.45, shin: 0.44, ankleH: 0.075 };

export const JOINTS = ['pelvis', 'spine', 'chest', 'neck', 'head', 'shoulderL', 'shoulderR', 'elbowL', 'elbowR', 'wristL', 'wristR', 'hipL', 'hipR', 'kneeL', 'kneeR', 'ankleL', 'ankleR'];



// ---- characters: the looks a player picks on the start page (colours as hex; parts shown or hidden per look) ----
// hair: 'quiff' (short sides, lifted top) | 'short' | 'long' (wavy, to the shoulders); cap: null | 'back'; top: 'polo' | 'tee';
// belt: 'buckle' | 'band' | null (tee worn untucked); cuffs: jogger cuffs at the ankle; shoe: side 'panel' | 'stripes' | null;
// stubble and blush: 0..1 painted on the face (beard: 'goatee' keeps it to the chin and lip); head: [wide, tall, deep] face shape;
// build: arm thickness; size: overall height (1 = the 1.80 m figure); body: trunk and leg shape (waist and chest width, depth,
// belly in metres, shoulder width, leg thickness); shorts: legs bare below mid-thigh. Heights in inches are set with tall() below.
// junior: a child. Stood and equipped to their own size: a stance in proportion (stand() in sims/common/kit.js), a mallet to match.
// Parts only some players wear are built only for them (a figure keeps its look for a whole match), so nobody else carries them:
// hair: 'braids' (a braided crown and two long braids, one over the left shoulder, one down the back); cap: 'visor' | 'flat';
// skirt: a pleated skirt over shorts, a stripe at the hem; socks; trim: a band in the collar colour at the sleeve ends;
// sleeve: 'roll' (long sleeves rolled to the elbow); plaid: a check woven into the shirt; braces; tash: a moustache;
// earrings; eyes, nose, brows: sizes (1 = as everyone else); lip: lip colour; body.bust.
const BASE_H = 1.8, IN = 0.0254;
/** Size factor for a player `inches` shorter than the 1.80 m figure (the tallest players, Polo, Shades, Cap and Haus). */
const tall = (inches = 0) => (BASE_H - inches * IN) / BASE_H;
export const LOOKS = {
  polo: { id: 'polo', name: 'Polo', tag: 'Yellow polo, light jeans, white trainers', hair: 'quiff', cap: null, glasses: false, top: 'polo', belt: 'buckle', cuffs: false, shoe: 'panel', laces: true,
    stubble: 0.85, blush: 0.3, head: [1, 1, 1], build: 1,
    colors: { skin: 0xe9b896, shirt: 0xf4cd2c, collar: 0xe3b81d, pants: 0x8db3dd, belt: 0x16171a, shoe: 0xf4f5f7, sole: 0xf4f5f7, accent: 0x1f2f5c, lace: 0xffffff, hair: 0x5c3b27, brow: 0x3e291c, iris: 0x5b3a22, cap: 0x18191c } },
  shades: { id: 'shades', name: 'Shades', tag: 'Red tee, sunglasses, long hair', hair: 'long', cap: null, glasses: true, top: 'tee', belt: null, cuffs: true, shoe: null, laces: true,
    stubble: 0.7, blush: 0.25, head: [0.98, 1.03, 1], build: 1.14,
    colors: { skin: 0xe0a57f, shirt: 0xe3262b, collar: 0xe3262b, pants: 0x1b1c20, belt: 0x1b1c20, shoe: 0x1d1e22, sole: 0xf2f2f2, accent: 0x1d1e22, lace: 0xffffff, hair: 0x9c6c3d, brow: 0x6e4c2c, iris: 0x4a3524, cap: 0x18191c } },
  cap: { id: 'cap', name: 'Cap', tag: 'Backwards cap, blue tee, grey trousers', hair: 'short', cap: 'back', glasses: false, top: 'tee', belt: 'band', cuffs: false, shoe: 'stripes', laces: true,
    stubble: 0, blush: 0.7, head: [1.06, 0.98, 1.02], build: 1,
    colors: { skin: 0xf1c3a5, shirt: 0x2c40d2, collar: 0x2c40d2, pants: 0x7b8494, belt: 0x17181b, shoe: 0x66789b, sole: 0xdfe3ea, accent: 0xc3cee3, lace: 0xc3cee3, hair: 0xd2652a, brow: 0xbb5820, iris: 0x4d6a86, cap: 0x17181b } },
  // Brad: the ginger. Pudgy and soft through the middle, 3 in shorter than the tallest players, a round, flushed face, cap on backwards.
  brad: { id: 'brad', name: 'Brad', tag: 'Backwards navy cap, light blue tee, grey shorts, boat shoes', hair: 'short', cap: 'back', glasses: false, top: 'tee', belt: null, cuffs: false, shoe: null, laces: true, shorts: true,
    stubble: 0.12, blush: 0.8, head: [1.09, 0.98, 1.06], build: 1.14, size: tall(3), body: { waist: 1.13, chest: 1.05, depth: 1.12, belly: 0.05, shoulders: 0.98, legs: 1.1 },
    colors: { skin: 0xf2c2a2, shirt: 0x9cc4ea, collar: 0x9cc4ea, pants: 0x7b8494, belt: 0x5a3b22, shoe: 0x2b3552, sole: 0xf1ede4, accent: 0x2b3552, lace: 0xc9a46a, hair: 0xb9642e, brow: 0xa85a2b, iris: 0x5d8fc2, cap: 0x2b3552 } },
  // JBock: 1 in shorter, fit and lean, in training kit.
  jbock: { id: 'jbock', name: 'JBock', tag: 'Orange training tee, navy shorts, running shoes', hair: 'quiff', cap: null, glasses: false, top: 'tee', belt: null, cuffs: false, shoe: 'stripes', laces: true, shorts: true,
    stubble: 0.45, blush: 0.35, head: [0.98, 1.02, 1], build: 1.08, size: tall(1), body: { waist: 0.96, chest: 1.05, depth: 1, belly: 0, shoulders: 1.04, legs: 1.02 },
    colors: { skin: 0xebb994, shirt: 0xf27a24, collar: 0xf27a24, pants: 0x1f2a46, belt: 0x1f2a46, shoe: 0xf4f5f7, sole: 0xf4f5f7, accent: 0xf27a24, lace: 0xffffff, hair: 0x5b3b24, brow: 0x47301f, iris: 0x6f7446, cap: 0x18191c } },
  // Haus: as tall as the tallest, broad and bulky rather than cut, buzzed hair, a light goatee, sunglasses, grey shorts.
  haus: { id: 'haus', name: 'Haus', tag: 'Navy tee, light grey shorts, tennis shoes, sunglasses', hair: 'buzz', cap: null, glasses: true, top: 'tee', belt: null, cuffs: false, shoe: 'panel', laces: true, shorts: true,
    stubble: 0.8, beard: 'goatee', blush: 0.45, head: [1.04, 1, 1.02], build: 1.26, size: tall(0), body: { waist: 1.1, chest: 1.17, depth: 1.12, belly: 0.018, shoulders: 1.12, legs: 1.13 },
    colors: { skin: 0xecb998, shirt: 0x323e58, collar: 0x323e58, pants: 0xbfc2c6, belt: 0x323e58, shoe: 0xf3f4f6, sole: 0xf3f4f6, accent: 0xc7cbd2, lace: 0xffffff, hair: 0x8f7258, brow: 0x86684c, iris: 0x6e9fc8, cap: 0x18191c } },
  // Ari: a child, 21 in shorter than the tallest (about 4 ft 2 in). Slim, short sandy hair, a red polo worn untucked over grey
  // track pants.
  ari: { id: 'ari', name: 'Ari', tag: 'Red polo, grey track pants, white trainers', hair: 'short', cap: null, glasses: false, top: 'polo', belt: null, cuffs: false, shoe: 'panel', laces: true, junior: true,
    stubble: 0, blush: 0.75, head: [1.2, 1.18, 1.2], build: 0.9, size: tall(21), body: { waist: 0.9, chest: 0.9, depth: 0.92, belly: 0, shoulders: 0.88, legs: 0.92 },
    colors: { skin: 0xf2c6a8, shirt: 0xee4130, collar: 0xee4130, pants: 0x55575c, belt: 0x55575c, shoe: 0xf4f5f7, sole: 0xf4f5f7, accent: 0xd5d9e0, lace: 0xffffff, hair: 0xb08f5e, brow: 0x93764b, iris: 0x5a4632, cap: 0x18191c } },
  // Clara: made up, not a friend. An athletic young woman, 4 in shorter than the tallest (about 5 ft 7 in): brown skin, dark hair in
  // two braids under a white sun visor, a pale yellow polo with a navy collar and sleeve bands, a navy pleated skirt, gold hoops.
  clara: { id: 'clara', name: 'Clara', tag: 'White visor, two braids, yellow polo, navy pleated skirt', hair: 'braids', cap: 'visor', glasses: false, top: 'polo', belt: 'band', cuffs: false, shoe: 'stripes', laces: true,
    skirt: true, socks: true, trim: true, earrings: true, eyes: 1.16, lip: 0xb4574f,
    stubble: 0, blush: 0.45, head: [0.97, 1.02, 0.99], build: 0.88, size: tall(4), body: { waist: 0.84, chest: 0.9, depth: 0.92, belly: 0, bust: 0.014, shoulders: 0.93, legs: 0.97 },
    colors: { skin: 0xb9774f, shirt: 0xf6e89c, collar: 0x25366c, pants: 0x25366c, belt: 0x25366c, shoe: 0xf4f5f7, sole: 0xf4f5f7, accent: 0x25366c, lace: 0xffffff, hair: 0x2b1b15, brow: 0x2b1b15, iris: 0x4a2c18, cap: 0xf7f7f3 } },
  // Luigi: made up, not a friend. An older man, 5 in shorter than the tallest (about 5 ft 6 in) and stocky: grey hair and a big grey
  // moustache under a tan flat cap, a cream check shirt with the sleeves rolled, brown braces and trousers, dark leather shoes.
  luigi: { id: 'luigi', name: 'Luigi', tag: 'Tan flat cap, grey moustache, check shirt, brown braces', hair: 'short', cap: 'flat', glasses: false, top: 'polo', belt: 'buckle', cuffs: false, shoe: null, laces: true,
    sleeve: 'roll', plaid: true, braces: true, tash: true, nose: 1.32, brows: 1.45,
    stubble: 0, blush: 0.7, head: [1.08, 0.98, 1.05], build: 1.16, size: tall(5), body: { waist: 1.14, chest: 1.08, depth: 1.14, belly: 0.04, shoulders: 1, legs: 1.06 },
    colors: { skin: 0xdc9f7c, shirt: 0xefe4c6, collar: 0xefe4c6, pants: 0x7a5a3c, belt: 0x6f4628, shoe: 0x3d2a20, sole: 0x2a1d17, accent: 0x3d2a20, lace: 0x2a1d17, hair: 0xb4b1ab, brow: 0x9b9892, iris: 0x5a3d25, cap: 0xb7a17d } },
};
const lookOf = id => LOOKS[id];
/** Standing height of a look, in metres (the figure is drawn to scale). */
export const heightOf = id => BASE_H * ((lookOf(id) && lookOf(id).size) || 1);
export const LOOK_ORDER = ['polo', 'shades', 'cap', 'brad', 'jbock', 'haus', 'ari', 'clara', 'luigi'];
/** The looks given out when nobody picked one (a bot, a seat with no look of its own): the grown-ups, the first six in the order they
 *  have always had (Brad is the fourth: his lost turns go by look, so that seat must not move). A junior is only ever picked. */
export const AUTO_LOOKS = LOOK_ORDER.filter(id => !LOOKS[id].junior);
/**
 * The look of every bot in a match, with nobody on the lawn twice (Matthew, 2026-12-22). picked: one entry a seat, the look
 * of the person in it, or null for a seat a bot plays. A bot keeps the look its seat has always had (AUTO_LOOKS by seat)
 * unless a person, or a bot in a lower seat, already has it; then it takes the first grown-up nobody has. Two people who
 * each picked the same player both keep it. With eight grown-ups and at most eight seats there is always one left.
 * Every phone works this out from the same seats and looks, so they agree on which seat, if any, is Brad's.
 * @param {(string|null)[]} picked @returns {string[]} the look in every seat
 */
export function fillLooks(picked) {
  const out = picked.slice(), used = new Set(picked.filter(Boolean)), own = seat => AUTO_LOOKS[seat % AUTO_LOOKS.length];
  // first the bots whose own look is free, so that a look moves seat only when it has to
  picked.forEach((look, seat) => { if (!look && !used.has(own(seat))) { out[seat] = own(seat); used.add(own(seat)); } });
  picked.forEach((look, seat) => { if (!out[seat]) { out[seat] = AUTO_LOOKS.find(id => !used.has(id)) || own(seat); used.add(out[seat]); } });
  return out;
}
const HEAD_SCALE = 1.3; // the head is drawn large, like the character art the players follow
// how much of each colour glows on its own, so the outfit reads as itself on the shaded side too (flat, like the drawing it follows)
const GLOW = { skin: 0.28, face: 0.28, glove: 0.28, shirt: 0.3, collar: 0.3, pants: 0.3, cap: 0.3, hair: 0.3, brow: 0.2, shoe: 0.18, sole: 0.18, accent: 0.18, lace: 0.25 };
const ROUGH = { shoe: 0.42, sole: 0.42, accent: 0.42, skin: 0.62, face: 0.62, glove: 0.62, hair: 0.7, brow: 0.7, iris: 0.3 };
const palette = L => ({ ...L.colors, glove: L.colors.skin, face: L.colors.skin }); // no glove on any character; the face has its own material (it is painted)
/** Drop the triangles whose centre drop(x, y, z) picks (an open collar, a panel cut from a shoe). */
function cut(g, drop) {
  const p = g.attributes.position, s = g.index.array, out = [];
  for (let i = 0; i < s.length; i += 3) { const a = s[i], b = s[i + 1], c = s[i + 2];
    if (!drop((p.getX(a) + p.getX(b) + p.getX(c)) / 3, (p.getY(a) + p.getY(b) + p.getY(c)) / 3, (p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3)) out.push(a, b, c); }
  g.setIndex(out); return g;
}
let CURRENT = 'polo';
/** The look every new figure is built with (the player's pick). */
export function setLook(id) { if (LOOKS[id]) CURRENT = id; return CURRENT; }
export function getLook() { return CURRENT; }

const BONES = ['pelvis', 'spine', 'chest', 'neck', 'head', 'shoulderL', 'elbowL', 'wristL', 'shoulderR', 'elbowR', 'wristR', 'hipL', 'kneeL', 'ankleL', 'hipR', 'kneeR', 'ankleR'];
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
/** Smooth curve through ring keys [[y, ...values]] (ascending y): the values at height y. */
function ringAt(keys, y) {
  let i = 0; while (i < keys.length - 2 && y > keys[i + 1][0]) i++;
  const k0 = keys[Math.max(0, i - 1)], k1 = keys[i], k2 = keys[i + 1], k3 = keys[Math.min(keys.length - 1, i + 2)];
  const t = Math.min(1, Math.max(0, (y - k1[0]) / (k2[0] - k1[0]))), out = [y];
  for (let c = 1; c < 4; c++) {
    const a = k0[c] ?? k0[2], b = k1[c] ?? k1[2], e = k2[c] ?? k2[2], g = k3[c] ?? k3[2];
    const v = 0.5 * (2 * b + (e - a) * t + (2 * a - 5 * b + 4 * e - g) * t * t + (3 * b - a - 3 * e + g) * t * t * t);
    out.push(Math.max(0.004, Math.min(Math.max(b, e) * 1.08, v)));
  }
  return out;
}
/**
 * A skinned tube standing on the Y axis in the rest pose. keys: [[y, half-width, half-depth front, half-depth back]].
 * weights(y) -> [[bone, weight], [bone, weight]]. inflate grows it outward (clothing over skin). n > 2 squares the section off.
 */
function skinTube(keys, { x0 = 0, z0 = 0, y0, y1, weights, inflate = 0, segs = 24, n = 2, capTop = false, capBottom = false, uv = null }) {
  // uv: [times round, metres a repeat up]: a woven cloth. The tube then has a seam (one more column, its two edges sharing a normal).
  const rings = Math.max(2, Math.ceil((y1 - y0) / 0.012)), pos = [], si = [], sw = [], idx = [], uvs = [], C = uv ? segs + 1 : segs;
  const push = (x, y, z, q = 0) => { pos.push(x, y, z); const w = weights(y); si.push(w[0][0], w[1][0], 0, 0); sw.push(w[0][1], w[1][1], 0, 0); if (uv) uvs.push(q / segs * uv[0], y / uv[1]); };
  for (let i = 0; i <= rings; i++) {
    const y = y0 + (y1 - y0) * i / rings, k = ringAt(keys, y);
    for (let q = 0; q < C; q++) {
      const a = (q % segs) / segs * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), e = 2 / n;
      push(x0 + (k[1] + inflate) * Math.sign(c) * Math.abs(c) ** e, y, z0 + ((s >= 0 ? k[2] : k[3]) + inflate) * Math.sign(s) * Math.abs(s) ** e, q);
    }
  }
  for (let i = 0; i < rings; i++) for (let q = 0; q < segs; q++) { const a = i * C + q, b = i * C + (uv ? q + 1 : (q + 1) % segs), c = a + C, e = b + C; idx.push(a, c, b, b, c, e); }
  if (capBottom) { const c = pos.length / 3; push(x0, y0 - 0.004, z0); for (let q = 0; q < segs; q++) idx.push(c, q, (q + 1) % segs); }
  if (capTop) { const c = pos.length / 3, o = rings * C; push(x0, y1 + 0.004, z0); for (let q = 0; q < segs; q++) idx.push(c, o + (q + 1) % segs, o + q); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  g.setIndex(idx); g.computeVertexNormals();
  if (uv) { g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); const nm = g.attributes.normal, a = new THREE.Vector3(), b = new THREE.Vector3();
    for (let i = 0; i <= rings; i++) { a.fromBufferAttribute(nm, i * C).add(b.fromBufferAttribute(nm, i * C + segs)).normalize(); nm.setXYZ(i * C, a.x, a.y, a.z); nm.setXYZ(i * C + segs, a.x, a.y, a.z); } }
  return g;
}
/** Several shapes as one mesh's geometry: [[geometry, Matrix4], ...] (a braid, a cap: one draw each, however many lobes). */
function fuse(parts) {
  const pos = [], nor = [], idx = []; let base = 0;
  for (const [g0, m] of parts) {
    const g = g0.clone(); if (m) g.applyMatrix4(m); if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
    pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); for (const i of g.index.array) idx.push(i + base); base += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); out.setIndex(idx);
  return out;
}
/** Where a shape goes in fuse(): a place, a size on each axis and a turn (radians, XYZ). */
const put = (x, y, z, sx = 1, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(sx, sy, sz));
/** A point on the skull (the head's own frame) in the direction (x, y, z), a shell `scale` out from the skin. */
function onSkull(x, y, z, scale = 1) { const l = Math.hypot(x, y, z), R = 0.105 * scale; return [x / l * 0.9 * R, 0.1 + y / l * 1.07 * R, z / l * R * (z < 0 ? 1.07 : 1)]; }
/** A check woven into a shirt: light, with a broad darker band each way and a fine line between. It shades the shirt colour. */
function plaidTexture() {
  const N = 64, d = new Uint8Array(N * N * 4), band = i => (i < 14 ? 0.84 : 1), line = i => (i >= 37 && i < 40 ? 0.74 : 1);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const k = band(x) * band(y) * line(x) * line(y), o = (y * N + x) * 4;
    d[o] = 255 * Math.min(1, k * 1.01); d[o + 1] = 255 * k; d[o + 2] = 255 * k * (k < 1 ? 0.9 : 1); d[o + 3] = 255; }
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
/** The skull, in the head joint's frame (crown up, face toward +Z). scale > 1 makes a shell over it; keep(dir) trims the shell (cap edge);
 *  field(dir) sinks the shell under the skin where it is negative, so its edge (a hairline) is a smooth line. */
function headGeometry(scale = 1, keep, field) {
  const g = new THREE.SphereGeometry(1, 64, 48), p = g.attributes.position, dir = new THREE.Vector3();
  const dirs = [];
  for (let i = 0; i < p.count; i++) {
    dir.fromBufferAttribute(p, i).normalize(); dirs.push(dir.clone());
    const R = 0.105 * (field ? mix(0.9, scale, sstep(-0.09, 0.09, field(dir))) : scale);
    let x = dir.x * 0.9 * R, y = dir.y * 1.07 * R, z = dir.z * R; const dn = Math.max(0, -dir.y);
    x *= 1 - 0.22 * dn * dn; y *= 1 - 0.09 * dn;                        // the jaw narrows a little to a short, broad chin
    if (dir.z > 0) { z *= 1 + 0.05 * dn; y *= 1 + 0.07 * dn * dir.z; }  // chin a little forward and down
    else { z *= 1 - 0.16 * dn; if (dir.y > -0.2) z *= 1.07; }           // nape tucks in; the back of the skull is fuller
    if (dir.z > 0.5) z *= 1 - 0.05 * (dir.z - 0.5) / 0.5;               // the face is flatter than a ball
    if (dir.z > 0 && scale === 1) {
      for (const s of [-1, 1]) z -= 0.0075 * Math.exp(-((x - s * 0.034) ** 2 + (y - 0.012) ** 2) / (2 * 0.013 ** 2)); // eye sockets
      z += 0.0045 * Math.exp(-((y - 0.034) ** 2) / (2 * 0.008 ** 2)) * sstep(0.08, 0.05, Math.abs(x));                // brow
      z += 0.0175 * Math.exp(-(x * x) / (2 * 0.0105 ** 2)) * Math.exp(-((y + 0.012) ** 2) / (2 * (y > -0.012 ? 0.022 : 0.008) ** 2)); // nose: a ridge that ends at its tip
    }
    p.setXYZ(i, x, y + 0.1, z);
  }
  g.userData.dirs = dirs;
  if (keep) { const src = g.index.array, out = []; for (let i = 0; i < src.length; i += 3) if (keep(dirs[src[i]]) && keep(dirs[src[i + 1]]) && keep(dirs[src[i + 2]])) out.push(src[i], src[i + 1], src[i + 2]); g.setIndex(out); }
  g.computeVertexNormals();
  return g;
}
/** A trainer: a rounded block shaped along its length (heel at -Z, toe at +Z). */
function shoeGeometry(seg = 7) {
  const g = new RoundedBox(0.098, 0.085, 0.275, 0.03, seg), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i); const z = p.getZ(i), t = (z + 0.1375) / 0.275;
    if (y > 0) y *= mix(1.05, 0.28, sstep(0.3, 0.95, t));               // the upper falls away from the ankle to a low toe
    x *= 0.86 + 0.2 * Math.max(0, Math.sin(Math.PI * Math.min(1, Math.max(0, t) * 1.12))) ** 0.8;  // narrow heel, wide at the ball, rounded toe
    if (t > 0.8) y += (t - 0.8) * 0.035;                                 // toe spring
    p.setXY(i, x, y);
  }
  g.computeVertexNormals();
  return g;
}

export class Figure {
  constructor(opts = {}) {
    // Every sim uses the player's chosen character (LOOKS; opts.look overrides, e.g. a friend's stroke replayed).
    // The parts of every look are built once and shown or hidden by applyLook(), so a figure can change look in place.
    const L0 = lookOf(opts.look) || LOOKS[CURRENT];
    opts = { ...opts, cap: true, glove: opts.glove || 'L', shorts: !!L0.shorts || !!L0.skirt };   // a skirt is worn over shorts
    const skirted = !!L0.skirt, loose = opts.shorts && !skirted, cloth = L0.plaid ? { uv: [14, 0.075] } : {};
    // body shape and height are fixed when the figure is made (a figure keeps its look for a whole match)
    const BD = { waist: 1, chest: 1, depth: 1, belly: 0, bust: 0, shoulders: 1, legs: 1, ...(L0.body || {}) };
    this.size = L0.size || 1;
    this.junior = !!L0.junior;
    const c = this.colors = palette(L0);
    const M = this.M = {};
    // matte cloth, slightly softer skin, a faint sheen on the shoes
    for (const k in c) M[k] = mat(c[k], { rough: ROUGH[k] ?? 0.92 });
    for (const k in GLOW) { M[k].emissive = new THREE.Color(c[k]); M[k].emissiveIntensity = GLOW[k]; }
    M.face.vertexColors = true; // stubble and a flush on the cheeks are painted on the skull (paintFace)
    M.eye = mat(0x14100e, { rough: 0.3 }); M.mouth = mat(0x4f1a18, { rough: 0.6 }); M.lip = mat(L0.lip || 0xc27467, { rough: 0.6 }); M.lens = mat(0x0b0c10, { rough: 0.12, metal: 0.4 });
    M.white = mat(0xf6f3ed, { rough: 0.45 }); M.white.emissive = new THREE.Color(0xf6f3ed); M.white.emissiveIntensity = 0.3;
    M.metal = mat(0xd5d8de, { rough: 0.35, metal: 0.1 });
    const P = this.parts = {};
    const d = DIMS;
    const G = () => new THREE.Group();
    const BALL = new THREE.SphereGeometry(1, 20, 14);
    const blob = (parent, m, x, y, z, rx, ry, rz, tx = 0, tz = 0) => { const o = mesh(BALL, m); o.scale.set(rx, ry, rz); o.position.set(x, y, z); o.rotation.set(tx, 0, tz); parent.add(o); return o; };
    const j = this.j = {};
    this.fingers = {};
    for (const k of ['shirt', 'pants', 'collar', 'cap', 'mouth', 'lip', 'white']) M[k].side = THREE.DoubleSide; // cloth is a shell: its inside shows at hems and collars
    // ---- skeleton: the same joints, in the same places, as ever (every motion and contact point depends on them) ----
    this.root = G(); this.root.name = 'figure';
    j.torso = G(); j.torso.position.y = d.pelvisY; j.torso.rotation.order = 'YXZ'; this.root.add(j.torso);
    j.pelvis = G(); j.torso.add(j.pelvis); j.pelvis.rotation.order = 'XZY';
    j.spine = G(); j.spine.position.y = d.spineY; j.spine.rotation.order = 'XZY'; j.pelvis.add(j.spine);
    j.chest = G(); j.chest.position.y = d.chestY; j.chest.rotation.order = 'XZY'; j.spine.add(j.chest);
    j.neck = G(); j.neck.position.y = d.neckY; j.chest.add(j.neck);
    j.head = G(); j.head.position.y = d.headY; j.neck.add(j.head);
    for (const side of ['L', 'R']) {
      const s = side === 'L' ? 1 : -1;
      const sh = j['shoulder' + side] = G(); sh.position.set(s * d.shX * BD.shoulders, d.shY, -0.01); sh.rotation.order = 'ZXY'; j.chest.add(sh);
      const el = j['elbow' + side] = G(); el.position.y = -d.upper; sh.add(el);
      const wr = j['wrist' + side] = G(); wr.position.y = -d.fore; el.add(wr);
      const hip = j['hip' + side] = G(); hip.position.set(s * d.hipX, d.hipY, 0); hip.rotation.order = 'ZXY'; j.pelvis.add(hip);
      const kn = j['knee' + side] = G(); kn.position.y = -d.thigh; hip.add(kn);
      const an = j['ankle' + side] = G(); an.position.y = -d.shin; kn.add(an);
    }
    this.root.updateMatrixWorld(true);
    // ---- body: one continuous skin per region, bound to the joints so it bends smoothly instead of hinging ----
    const skeleton = this.skeleton = new THREE.Skeleton(BONES.map(n => j[n]));
    const B = Object.fromEntries(BONES.map((n, i) => [n, i]));
    const skin = (geo, m) => { const o = new THREE.SkinnedMesh(geo, m); o.castShadow = true; o.frustumCulled = false; this.root.add(o); o.bind(skeleton, new THREE.Matrix4()); return o; };
    const two = (a, b, w) => [[a, 1 - w], [b, w]]; // a below, b above
    const Y = { pelvis: d.pelvisY, spine: d.pelvisY + d.spineY, chest: d.pelvisY + d.spineY + d.chestY }; Y.neck = Y.chest + d.neckY; Y.head = Y.neck + d.headY; Y.sh = Y.chest + d.shY; Y.hip = Y.pelvis + d.hipY;
    const torsoW = y => y < Y.spine + 0.05 ? two(B.pelvis, B.spine, sstep(Y.spine - 0.05, Y.spine + 0.05, y))
      : y < Y.chest + 0.07 ? two(B.spine, B.chest, sstep(Y.chest - 0.07, Y.chest + 0.07, y))
      : y < Y.neck + 0.03 ? two(B.chest, B.neck, sstep(Y.neck - 0.03, Y.neck + 0.03, y)) : two(B.neck, B.head, sstep(Y.head - 0.02, Y.head + 0.02, y));
    // rings up the trunk: [height, half-width, half-depth in front, half-depth behind]
    const TORSO0 = [[0.85, 0.07, 0.07, 0.075], [0.875, 0.135, 0.1, 0.108], [0.92, 0.166, 0.105, 0.126], [0.98, 0.163, 0.1, 0.116], [1.05, 0.148, 0.093, 0.096], [1.12, 0.146, 0.096, 0.094], [1.2, 0.158, 0.106, 0.1],
      [1.3, 0.178, 0.118, 0.108], [1.38, 0.19, 0.12, 0.11], [1.43, 0.192, 0.108, 0.106], [1.465, 0.19, 0.094, 0.1], [1.49, 0.168, 0.084, 0.092], [1.505, 0.126, 0.076, 0.084], [1.535, 0.068, 0.062, 0.068], [1.56, 0.06, 0.058, 0.062], [1.61, 0.057, 0.057, 0.06]];
    // this player's trunk: wider at the waist or the chest, deeper, and a belly that rounds out the front of the shirt
    const TORSO = TORSO0.map(([y, w, f, b]) => {
      const t = sstep(1.5, 1.45, y), wm = mix(BD.waist, BD.chest, sstep(1.16, 1.34, y)), bl = BD.belly * Math.exp(-(((y - 1.1) / 0.13) ** 2));
      return [y, w * (1 + (wm - 1) * t), f * (1 + (BD.depth - 1) * t) + bl * t + BD.bust * Math.exp(-(((y - 1.33) / 0.06) ** 2)), b * (1 + (BD.depth - 1) * t) + 0.35 * bl * t];
    });
    const trunk = (y0, y1, m, o = {}) => skin(skinTube(TORSO, { y0, y1, weights: torsoW, n: 2.5, segs: 40, ...o }), m);
    // rings along an arm, measured from the shoulder joint (wrist at the bottom), and a leg from the hip joint
    const ARM = [[-0.6, 0.027, 0.024], [-0.52, 0.034, 0.03], [-0.42, 0.046, 0.042], [-0.37, 0.044, 0.04], [-0.335, 0.042, 0.04], [-0.27, 0.048, 0.046], [-0.17, 0.054, 0.052], [-0.07, 0.058, 0.058], [0, 0.061, 0.063], [0.022, 0.0575, 0.0594], [0.04, 0.0485, 0.05], [0.052, 0.035, 0.036], [0.059, 0.0208, 0.0215], [0.0622, 0.0074, 0.0076]]; // the top is a ball centred on the joint, so it looks the same however the arm turns
    const LEG = [[-0.89, 0.036, 0.04, 0.04], [-0.84, 0.038, 0.042, 0.042], [-0.72, 0.05, 0.05, 0.056], [-0.6, 0.058, 0.054, 0.07], [-0.52, 0.055, 0.056, 0.06], [-0.45, 0.058, 0.064, 0.058], [-0.38, 0.062, 0.068, 0.064],
      [-0.25, 0.078, 0.08, 0.084], [-0.1, 0.09, 0.09, 0.096], [0, 0.092, 0.092, 0.1], [0.05, 0.085, 0.085, 0.096]];
    const hemC = loose ? 0.965 : 1.02;
    // where the front of the shirt is at (x, height), and a small patch of cloth or skin laid on it (it rides on the chest)
    const frontZ = (x, y, infl = 0.007) => { const k = ringAt(TORSO, y), a = Math.min(1, Math.abs(x) / (k[1] + infl)); return (k[2] + infl) * (1 - a ** 2.5) ** 0.4; };
    const patch = (c4, m, lift, parent, n = 6) => { // corners [top inner, top outer, bottom outer, bottom inner] as [x, height]
      const pos = [], idx = [];
      for (let i = 0; i <= n; i++) for (let k = 0; k <= n; k++) { const u = i / n, v = k / n, x = mix(mix(c4[0][0], c4[1][0], u), mix(c4[3][0], c4[2][0], u), v), y = mix(mix(c4[0][1], c4[1][1], u), mix(c4[3][1], c4[2][1], u), v); pos.push(x, y - Y.chest, frontZ(x, y) + lift); }
      for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) { const a = i * (n + 1) + k, b = a + 1, e = a + n + 1; idx.push(a, b, e, b, e + 1, e); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
      const o = mesh(g, m); parent.add(o); return o;
    };
    trunk(1.46, 1.61, M.skin);                                                  // neck and collar bones
    // polo: a collar band round the neck, open at the throat, its two points lying on the chest, a V of skin between them and two buttons
    P.collar = skin(cut(skinTube(TORSO, { y0: 1.497, y1: 1.553, weights: torsoW, n: 2.5, segs: 40, inflate: 0.012 }), (x, y, z) => z > 0 && Math.abs(x) < 0.03), M.collar);
    P.polo = G(); j.chest.add(P.polo);
    patch([[-0.036, 1.516], [0.036, 1.516], [0.001, 1.442], [-0.001, 1.442]], M.skin, 0.003, P.polo);
    for (const s of [-1, 1]) patch([[s * 0.03, 1.545], [s * 0.07, 1.53], [s * 0.05, 1.436], [s * 0.004, 1.452]], M.collar, 0.008, P.polo);
    for (const y of [1.418, 1.385]) blob(P.polo, M.collar, 0, y - Y.chest, frontZ(0, y) + 0.002, 0.0055, 0.0055, 0.003);
    trunk(hemC, 1.512, M.shirt, { inflate: loose ? 0.012 : 0.007, ...cloth });      // shirt: worn loose over shorts, tucked into trousers or a skirt
    P.hem = trunk(0.972, 1.04, M.shirt, { inflate: 0.0135 });                   // a tee worn untucked hangs over the waistband
    if (opts.shorts) trunk(0.955, 1.03, M.pants, { inflate: 0.008 }); // the legs of the shorts meet in the middle below this
    else trunk(0.85, 1.03, M.pants, { inflate: 0.006, capBottom: true });           // seat of the trousers or shorts
    if (!opts.shorts) trunk(1.0, 1.035, M.belt, { inflate: 0.011 }); // belt
    P.buckle = mesh(new RoundedBox(0.034, 0.027, 0.008, 0.003, 2), M.metal); P.buckle.position.set(0, 1.0175 - Y.pelvis, frontZ(0, 1.0175, 0.011) + 0.002); j.pelvis.add(P.buckle);
    if (L0.plaid) M.shirt.map = M.shirt.emissiveMap = plaidTexture();
    if (L0.top === 'polo' && L0.trim) {   // the polo's placket in the collar colour, two white buttons on it
      patch([[-0.013, 1.452], [0.013, 1.452], [0.013, 1.372], [-0.013, 1.372]], M.collar, 0.0045, P.polo, 4);
      for (const y of [1.428, 1.396]) blob(P.polo, M.white, 0, y - Y.chest, frontZ(0, y) + 0.005, 0.0055, 0.0055, 0.003);
    }
    if (L0.plaid) {   // a shirt, not a polo: an undershirt in the open neck and dark buttons down the chest
      patch([[-0.03, 1.49], [0.03, 1.49], [0.001, 1.442], [-0.001, 1.442]], M.white, 0.0045, P.polo, 4);
      for (const y of [1.418, 1.362, 1.306]) blob(P.polo, M.accent, 0, y - Y.chest, frontZ(0, y) + 0.003, 0.0058, 0.0058, 0.003);
    }
    if (skirted) {
      // a pleated skirt from a high waist to mid-thigh, flaring, with a white stripe near the hem (painted on, so it is one mesh).
      // It hangs from the hips and each side follows its own thigh, so it opens with a stride and never shows the leg through it.
      const PLEATS = 20, C = PLEATS * 4, e = 2 / 2.3, cloth0 = new THREE.Color(c.pants), white = new THREE.Color(0xf6f3ed);
      const FLARE = [[0.69, 0.258, 0.2, 0.21], [0.77, 0.242, 0.183, 0.195], [0.85, 0.22, 0.16, 0.175], [0.93, 0.19, 0.135, 0.15], [1.0, 0.15, 0.11, 0.115], [1.08, 0.1, 0.07, 0.07]];
      const ROWS = [[1.078, 0], [1.05, 0], [1.02, 0], [0.99, 0], [0.95, 0], [0.91, 0], [0.87, 0], [0.83, 0], [0.79, 0], [0.755, 0], [0.74, 0], [0.74, 1], [0.716, 1], [0.716, 0], [0.69, 0]];
      const pos = [], col = [], si = [], sw = [], idx = [];
      ROWS.forEach(([y, stripe]) => {
        const k = ringAt(FLARE, y), t = ringAt(TORSO, y), deep = sstep(1.03, 0.75, y), hang = y >= 0.99 ? 0 : 0.88 * sstep(0.99, 0.8, y), tw = torsoW(y);
        for (let q = 0; q < C; q++) {
          const a = q / C * Math.PI * 2, cs = Math.cos(a), sn = Math.sin(a), fold = 1 + 0.075 * deep * (q % 4) / 3;   // knife pleats, deeper toward the hem
          const x = Math.max(k[1], t[1] + 0.013) * fold * Math.sign(cs) * Math.abs(cs) ** e, z = (sn >= 0 ? Math.max(k[2], t[2] + 0.013) : Math.max(k[3], t[3] + 0.013)) * fold * Math.sign(sn) * Math.abs(sn) ** e;
          pos.push(x, y, z); const cl = stripe ? white : cloth0; col.push(cl.r, cl.g, cl.b);
          const left = sstep(-0.17, 0.17, x);
          if (hang) { si.push(B.pelvis, B.hipL, B.hipR, 0); sw.push(1 - hang, hang * left, hang * (1 - left), 0); } else { si.push(tw[0][0], tw[1][0], 0, 0); sw.push(tw[0][1], tw[1][1], 0, 0); }
        }
      });
      for (let i = 0; i < ROWS.length - 1; i++) for (let q = 0; q < C; q++) { const a = i * C + q, b = i * C + (q + 1) % C, c2 = a + C, e2 = b + C; idx.push(a, b, c2, b, e2, c2); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4)); g.setIndex(idx); g.computeVertexNormals();
      M.skirt = mat(0xffffff, { rough: 0.92 }); M.skirt.vertexColors = true; M.skirt.side = THREE.DoubleSide; M.skirt.emissive = new THREE.Color(c.pants); M.skirt.emissiveIntensity = GLOW.pants;
      P.skirt = skin(g, M.skirt);
    }
    if (L0.braces) {
      // braces: two straps from the waistband up the chest, over the shoulders and down to cross in the middle of the back.
      // They are cut to the shirt and bound to the trunk's joints, so they lie on it however he bends.
      const backZ = (x, y, infl = 0.007) => { const k = ringAt(TORSO, y), a = Math.min(1, Math.abs(x) / (k[1] + infl)); return -(k[3] + infl) * (1 - a ** 2.5) ** 0.4; };
      const pos = [], si = [], sw = [], idx = [], HW = 0.017, LIFT = 0.006, TOPX = 0.098;
      for (const s of [-1, 1]) {
        const path = [];   // [x, height, where: 1 on the chest, -1 on the back, or the z itself over the shoulder]
        for (let i = 0; i <= 14; i++) { const u = i / 14; path.push([s * mix(0.08, TOPX, u), mix(1.034, 1.492, u), 1]); }
        path.push([s * TOPX, 1.512, [0.05]], [s * TOPX, 1.521, [0.022]], [s * TOPX, 1.522, [-0.012]], [s * TOPX, 1.512, [-0.045]]);
        for (let i = 0; i <= 14; i++) { const u = i / 14; path.push([s * Math.max(0.013, mix(TOPX, 0.013, u / 0.6)), mix(1.49, 1.034, u), -1]); }
        const base = pos.length / 3;
        path.forEach(([x, y, where]) => { for (const o of [-HW, HW]) {
          const z = where === 1 ? frontZ(x + o, y) + LIFT : where === -1 ? backZ(x + o, y) - LIFT : where[0], w = torsoW(y);
          pos.push(x + o, y + (typeof where === 'number' ? 0 : LIFT), z); si.push(w[0][0], w[1][0], 0, 0); sw.push(w[0][1], w[1][1], 0, 0); } });
        for (let i = 0; i < path.length - 1; i++) { const a = base + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4)); g.setIndex(idx); g.computeVertexNormals();
      M.belt.side = THREE.DoubleSide; P.braces = skin(g, M.belt);
    }
    P.cuffs = []; P.laces = []; P.panels = []; P.stripes = [];
    const bw = L0.build || 1; // a heavier build thickens the arms above the wrist
    const fineShoe = shoeGeometry(14);
    const panelG = cut(fineShoe.clone(), (x, y, z) => !(z < -0.095 || (z > 0.112 && y < 0) || (Math.abs(x) > 0.03 && y < 0.014 && y > -0.032 && z > -0.045 + y * 1.2 && z < 0.04 + y * 1.2)));
    const stripeG = cut(fineShoe.clone(), (x, y, z) => !(Math.abs(x) > 0.03 && y < 0.02 && y > -0.03 && z > -0.05 && z < 0.058 && (z + 0.05) % 0.036 < 0.018));
    for (const side of ['L', 'R']) {
      const s = side === 'L' ? 1 : -1, sh = 'shoulder' + side, el = 'elbow' + side, wr = 'wrist' + side, hp = 'hip' + side, kn = 'knee' + side, an = 'ankle' + side;
      const armW = y => { y -= Y.sh; return y > -d.upper + 0.05 ? two(B[sh], B.chest, 0) : y > -d.upper - d.fore + 0.03 ? two(B[el], B[sh], sstep(-d.upper - 0.05, -d.upper + 0.05, y)) : two(B[wr], B[el], sstep(-d.upper - d.fore - 0.03, -d.upper - d.fore + 0.03, y)); };
      const arm = (y0, y1, m, o = {}) => skin(skinTube(ARM.map(k => { const f = 1 + (bw - 1) * sstep(-0.58, -0.45, k[0]) * sstep(0.02, -0.1, k[0]); return [k[0] + Y.sh, k[1] * f, k[2] * f]; }), { x0: s * d.shX * BD.shoulders, z0: -0.01, y0: Y.sh + y0, y1: Y.sh + y1, weights: armW, segs: 24, ...o }), m);
      arm(-0.6, -0.12, M.skin);
      if (L0.sleeve === 'roll') { arm(-0.3, 0.0622, M.shirt, { inflate: 0.007, capTop: true, uv: [6, 0.075] }); arm(-0.318, -0.262, M.shirt, { inflate: 0.0165, uv: [6, 0.075] }); } // a long sleeve rolled to the elbow
      else arm(-0.165, 0.0622, M.shirt, { inflate: 0.007, capTop: true }); // short sleeve to above the elbow
      if (L0.trim) arm(-0.182, -0.15, M.collar, { inflate: 0.0092 });   // a band at the end of the sleeve
      const legW = y => { y -= Y.hip; return y > -d.thigh + 0.07 ? two(B[hp], B.pelvis, sstep(-0.1, 0.05, y)) : y > -d.thigh - d.shin + 0.03 ? two(B[kn], B[hp], sstep(-d.thigh - 0.07, -d.thigh + 0.07, y)) : two(B[an], B[kn], sstep(-d.thigh - d.shin - 0.03, -d.thigh - d.shin + 0.03, y)); };
      const leg = (y0, y1, m, o = {}) => skin(skinTube(LEG.map(k => { const f = 1 + (BD.legs - 1) * sstep(-0.86, -0.6, k[0]); return [k[0] + Y.hip, k[1] * f, k[2] * f, k[3] * f]; }), { x0: s * d.hipX, y0: Y.hip + y0, y1: Y.hip + y1, weights: legW, segs: 28, ...o }), m);
      if (skirted) { leg(-0.89, -0.1, M.skin); leg(-0.17, 0.05, M.pants, { inflate: 0.008 }); }   // short shorts, out of sight under the skirt
      else if (opts.shorts) { leg(-0.89, -0.2, M.skin); leg(-0.27, 0.05, M.pants, { inflate: 0.021, x0: s * (d.hipX - 0.008) }); } // shorts hang loose to mid-thigh
      else { leg(-0.89, -0.83, M.skin); leg(-0.865, 0.05, M.pants, { inflate: 0.008 }); P.cuffs.push(leg(-0.85, -0.8, M.pants, { inflate: 0.017 })); }
      if (L0.socks) leg(-0.89, -0.775, M.lace, { inflate: 0.005 });   // ankle socks
      // hand: a palm, four fingers in a relaxed curl and a thumb. Palm faces +Z; the thumb is on the side it always was.
      const hm = opts.glove === side ? M.glove : M.skin, wrist = j[wr];
      const palm = mesh(new RoundedBox(0.074, 0.064, 0.028, 0.012, 4), hm); palm.position.set(0, -0.04, 0); wrist.add(palm);
      blob(wrist, hm, 0, -0.004, 0, 0.0265, 0.014, 0.0235); // closes the end of the forearm
      const fingers = this.fingers[side] = { k1: [], k2: [], thumb: null, s };
      [0.92, 1, 0.97, 0.82].forEach((len, i) => {
        const k1 = G(); k1.position.set((i - 1.5) * 0.0182 * -s, -0.07, 0); k1.rotation.x = -0.4; wrist.add(k1); fingers.k1.push(k1);
        const p1 = mesh(new THREE.CapsuleGeometry(0.0086, 0.022 * len, 6, 12), hm); p1.position.y = -0.012 * len; k1.add(p1);
        const k2 = G(); k2.position.y = -0.027 * len; k2.rotation.x = -0.7; k1.add(k2); fingers.k2.push(k2);
        const p2 = mesh(new THREE.CapsuleGeometry(0.008, 0.02 * len, 6, 12), hm); p2.position.y = -0.011 * len; k2.add(p2);
      });
      { const t1 = G(); t1.position.set(-s * 0.034, -0.026, 0.008); t1.rotation.set(-0.45, 0, -s * 0.6); wrist.add(t1); fingers.thumb = t1;
        const tp = mesh(new THREE.CapsuleGeometry(0.0098, 0.03, 6, 12), hm); tp.position.y = -0.019; t1.add(tp); }
      // shoe: a trainer shape (low toe, raised heel collar, wider at the ball of the foot) on a dark sole
      const shoeG = shoeGeometry(), ankle = j[an];
      const shoe = mesh(shoeG, M.shoe); shoe.position.set(0, -0.036, 0.066); ankle.add(shoe);
      const sole = mesh(shoeG, M.sole); sole.scale.set(1.045, 0.2, 1.02); sole.position.set(0, -0.0745, 0.066); ankle.add(sole);
      // trim: a heel, toe and side panel (trainers) or three side stripes (slip-ons), and laces across the top
      const panel = mesh(panelG, M.accent); panel.scale.setScalar(1.035); panel.position.copy(shoe.position); ankle.add(panel); P.panels.push(panel);
      const stripe = mesh(stripeG, M.accent); stripe.scale.setScalar(1.035); stripe.position.copy(shoe.position); ankle.add(stripe); P.stripes.push(stripe);
      for (let i = 0; i < 4; i++) { const zl = -0.014 + i * 0.021, yl = 0.0425 * mix(1.05, 0.28, sstep(0.3, 0.95, (zl + 0.1375) / 0.275));
        const lace = mesh(new RoundedBox(0.042, 0.006, 0.008, 0.0025, 2), M.lace); lace.position.set(0, -0.036 + yl + 0.001, 0.066 + zl); lace.rotation.x = 0.25; ankle.add(lace); P.laces.push(lace); }
    }
    // ---- head: a sculpted skull with a jaw, brow and eye sockets, drawn large like the character art; hair, cap and glasses follow its shape ----
    const H = this.headVis = G(); H.position.y = -0.022; j.head.add(H); // a little low on the neck: the larger head wants a shorter neck
    this.skull = mesh(headGeometry(1), M.face); H.add(this.skull);
    for (const s of [-1, 1]) { const e = blob(H, M.skin, s * 0.093, 0.099, -0.006, 0.0075, 0.024, 0.015); e.rotation.y = s * 0.3; }
    // short hair: tight at the sides and nape, hairline high on the forehead
    P.hairShort = mesh(headGeometry(1.04, null, dir => dir.y - mix(-0.42, 0.58, sstep(-0.25, 0.75, dir.z))), M.hair); H.add(P.hairShort);
    // buzz cut: a thin shell close to the scalp, the same hairline
    P.buzz = mesh(headGeometry(1.012, null, dir => dir.y - mix(-0.4, 0.6, sstep(-0.25, 0.75, dir.z))), M.hair); H.add(P.buzz);
    // quiff: chunky locks lifted up and back off the forehead, fuller over the crown
    P.quiff = G(); H.add(P.quiff);
    blob(P.quiff, M.hair, 0.003, 0.19, 0.004, 0.083, 0.027, 0.09, -0.06, 0.03);
    [-0.064, -0.039, -0.013, 0.014, 0.04, 0.065].forEach((x, i) => { const y = 0.207 - 6.5 * x * x;   // combed ridges, front to back, each lifting at the forehead
      blob(P.quiff, M.hair, x, y, 0.012, 0.019, 0.011, 0.058, -0.2, -x * 5);
      blob(P.quiff, M.hair, x * 0.92 + 0.004, y + 0.001 + 0.003 * Math.sin(i * 2.3), 0.064 - Math.abs(x) * 0.3, 0.023, 0.012, 0.024, -0.75, 0.3); });
    // long hair: parted in the middle, swept back off the forehead, falling in waves past the jaw and flicking out at the ends
    P.hairLong = G(); H.add(P.hairLong);
    P.hairLong.add(mesh(headGeometry(1.1, null, dir => dir.y - mix(-0.9, 0.6, sstep(-0.5, 0.8, dir.z))), M.hair));
    { const back = mesh(new THREE.CapsuleGeometry(0.06, 0.13, 8, 20), M.hair); back.scale.set(1.6, 1, 0.7); back.position.set(0, 0.02, -0.07); P.hairLong.add(back);
      const lock = (pts, r, sx = 0.8) => { const cv = new THREE.CatmullRomCurve3(pts.map(p => V(p[0] / sx, p[1], p[2]))); const o = mesh(new THREE.TubeGeometry(cv, 28, r, 14, false), M.hair); o.scale.x = sx; P.hairLong.add(o);
        for (const e of [pts[0], pts[pts.length - 1]]) blob(P.hairLong, M.hair, e[0], e[1], e[2], r * sx, r, r); };
      for (const s of [-1, 1]) {
        blob(P.hairLong, M.hair, s * 0.04, 0.197, 0.012, 0.052, 0.022, 0.09, -0.12, -s * 0.32);
        lock([[s * 0.078, 0.185, 0.03], [s * 0.098, 0.14, 0.022], [s * 0.094, 0.09, 0.012], [s * 0.108, 0.04, 0.0], [s * 0.1, -0.01, -0.012], [s * 0.118, -0.052, -0.02]], 0.036);
        lock([[s * 0.07, 0.17, -0.04], [s * 0.1, 0.11, -0.04], [s * 0.094, 0.05, -0.05], [s * 0.11, -0.005, -0.055], [s * 0.1, -0.058, -0.06]], 0.042);
      } }
    // cap worn backwards: the crown tipped back, the strap across the forehead with hair showing through the arch above it, the brim over the nape
    P.capBack = G(); P.capBack.position.y = 0.1; P.capBack.rotation.x = -0.3; H.add(P.capBack);
    { const crown = mesh(headGeometry(1.09, dir => dir.y > 0.2), M.cap); crown.position.y = -0.1; crown.scale.y = 1.06; P.capBack.add(crown);
      const strap = mesh(headGeometry(1.135, dir => dir.y > 0.2 && dir.y < 0.36 && Math.abs(Math.atan2(dir.x, dir.z)) < 0.85), M.cap); strap.position.y = -0.1; P.capBack.add(strap);
      blob(P.capBack, M.hair, 0, 0.058, 0.0903, 0.034, 0.026, 0.011, -0.52);
      blob(P.capBack, M.cap, 0, 0.134, 0, 0.009, 0.004, 0.009);
      const turn = G(); turn.rotation.y = Math.PI; P.capBack.add(turn);
      const brim = mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.008, 32, 1, false, -Math.PI / 2, Math.PI), M.cap); brim.scale.set(1, 1, 0.9); brim.position.set(0, 0.028, 0.085); brim.rotation.x = 0.18; turn.add(brim); }
    const ns = L0.nose || 1, ey = L0.eyes || 1, bs = L0.brows || 1;   // a bigger nose, bigger eyes, heavier brows: 1 for most
    blob(H, M.skin, 0, 0.0885, 0.1065, 0.0125 * ns, 0.0095 * ns, 0.0105 * ns);
    for (const s of [-1, 1]) blob(H, M.skin, s * 0.0105 * ns, 0.0865, 0.1015, 0.0065 * ns, 0.006 * ns, 0.007 * ns);
    // face: eyes with whites and a coloured iris, a lash line, brows, and an open smile showing the teeth
    for (const s of [-1, 1]) {
      blob(H, M.white, s * 0.0345, 0.113, 0.087, 0.016 * ey, 0.0105 * ey, 0.0058);
      blob(H, M.iris, s * 0.034, 0.1125, 0.0905, 0.0074 * ey, 0.0074 * ey, 0.0032);
      blob(H, M.eye, s * 0.034, 0.1125, 0.0925, 0.0037 * ey, 0.0037 * ey, 0.002);
      blob(H, M.white, s * 0.034 + 0.0025, 0.1152, 0.0938, 0.0013, 0.0013, 0.0008);
      const lid = mesh(new THREE.TorusGeometry(0.0165, 0.0014, 6, 18, 2.3), M.eye); lid.rotation.z = (Math.PI - 2.3) / 2; lid.scale.set(ey, 0.66 * ey, 1); lid.position.set(s * 0.0345, 0.113, 0.0905); H.add(lid);
      const brow = mesh(new THREE.CapsuleGeometry(0.005, 0.024, 4, 10), M.brow); brow.scale.set(0.85 * bs, 1, 0.6 * bs); brow.rotation.z = Math.PI / 2 - s * 0.2; brow.position.set(s * 0.036, 0.1375, 0.096); H.add(brow);
    }
    { const mouth = G(); mouth.position.set(0, 0.0705, 0.0995); mouth.rotation.x = 0.3; H.add(mouth);
      const arc = (wd, top, bot, m, z) => { const sh = new THREE.Shape(); sh.moveTo(-wd, 0); sh.quadraticCurveTo(0, top * 2, wd, 0); sh.bezierCurveTo(wd * 0.8, bot * 1.333, -wd * 0.8, bot * 1.333, -wd, 0);
        const g = new THREE.ShapeGeometry(sh, 18), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, z - 5 * p.getX(i) ** 2); g.computeVertexNormals(); mouth.add(mesh(g, m)); };
      arc(0.034, -0.0035, -0.024, M.mouth, 0); arc(0.031, -0.004, -0.014, M.white, 0.0009); arc(0.024, -0.0242, -0.03, M.lip, 0.0006); }
    // sunglasses: two dark square lenses under a heavy top bar, and the arms back over the ears
    P.glasses = G(); H.add(P.glasses);
    for (const s of [-1, 1]) {
      const lens = mesh(new RoundedBox(0.058, 0.038, 0.009, 0.009, 3), M.lens); lens.position.set(s * 0.038, 0.1125, 0.0985); lens.rotation.y = s * 0.22; P.glasses.add(lens);
    }
    { const bar = mesh(new THREE.BoxGeometry(0.036, 0.008, 0.007), M.lens); bar.position.set(0, 0.1245, 0.1035); P.glasses.add(bar); }
    const LOBE = new THREE.SphereGeometry(1, 12, 8);
    if (L0.hair === 'braids') {
      // braids: hair drawn tight to the scalp, a braid over each side of the crown, and two long braids from behind the ears.
      // The left one falls in front of the shoulder and hangs as the head moves; the right one lies down the back (hang()).
      const bits = [[headGeometry(1.05, null, dir => dir.y - mix(-0.5, 0.56, sstep(-0.3, 0.75, dir.z))), null]];
      for (const s of [-1, 1]) for (let i = 0; i < 12; i++) { const t = i / 11, u = 1 - t;   // front of the crown, over the side, down behind the ear
        const pt = onSkull(s * (u * u * 0.2 + 2 * u * t * 0.75 + t * t * 0.78), u * u * 0.78 + 2 * u * t * 0.85 + t * t * 0.0, u * u * 0.62 + 2 * u * t * 0.05 - t * t * 0.62, 1.06);
        bits.push([LOBE, put(pt[0], pt[1], pt[2], 0.021, 0.015, 0.021, 0, (i % 2 ? 0.6 : -0.6), 0)]); }
      P.braidHair = mesh(fuse(bits), M.hair); H.add(P.braidHair);
      const rope = pts => {   // plaited: lobes crossing left and right down a curve, thinning to a tie and a loose end
        const cv = new THREE.CatmullRomCurve3(pts.map(p => V(...p))), lobes = [], n = 13;
        for (let i = 0; i < n; i++) { const u = i / (n - 1) * 0.84, p = cv.getPoint(u), r = 0.0215 * (1 - 0.22 * u), side = i % 2 ? 1 : -1;
          lobes.push([LOBE, put(p.x + side * 0.008, p.y, p.z, r * 1.05, r * 1.2, r, 0, 0, side * 0.55)]); }
        const end = cv.getPoint(0.95), tie = cv.getPoint(0.875);
        lobes.push([LOBE, put(end.x, end.y, end.z, 0.013, 0.03, 0.013)]);
        const band = mesh(LOBE, M.collar); band.position.copy(tie); band.scale.set(0.016, 0.009, 0.016);
        return [mesh(fuse(lobes), M.hair), band];
      };
      this.braids = [1, -1].map(s => { const g = G(); g.position.set(s * 0.09, 0.05, -0.03); H.add(g);
        g.add(...rope(s > 0 ? [[0, 0, 0], [0.01, -0.03, 0.035], [0.004, -0.075, 0.105], [-0.006, -0.14, 0.14], [-0.014, -0.24, 0.142]]
          : [[0, 0, 0], [0, -0.04, -0.03], [0.012, -0.1, -0.065], [0.02, -0.17, -0.075], [0.024, -0.25, -0.072]]));
        return { g, front: s > 0 }; });
    }
    if (L0.cap === 'visor') {   // a sun visor: a band round the head and a broad brim, the crown open
      P.visor = mesh(fuse([[headGeometry(1.09, dir => dir.y > 0.36 && dir.y < 0.63), null],
        [new THREE.CylinderGeometry(0.105, 0.105, 0.007, 28, 1, false, -Math.PI / 2, Math.PI), put(0, 0.15, 0.068, 1, 1, 1.05, 0.2)]]), M.cap); H.add(P.visor);
    }
    if (L0.cap === 'flat') {   // a flat cap: a wide, low crown pulled forward over a short peak, a button on top
      const g = new THREE.SphereGeometry(1, 32, 18), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); let y = p.getY(i); if (y < 0) y *= 0.2;
        p.setXYZ(i, x * 0.122, y * 0.056 - 0.014 * Math.max(0, z) ** 2, z * 0.142); }
      g.computeVertexNormals();
      P.flatCap = mesh(fuse([[g, put(0, 0.181, 0.012, 1, 1, 1, 0.1)], [LOBE, put(0, 0.236, 0.006, 0.009, 0.005, 0.009)],
        [new THREE.CylinderGeometry(0.098, 0.098, 0.008, 28, 1, false, -Math.PI / 2, Math.PI), put(0, 0.166, 0.078, 1, 1, 0.9, 0.3)]]), M.cap); H.add(P.flatCap);
    }
    if (L0.tash) {   // a big moustache: two thick wings from under the nose, round the lip, thinning to a lifted tip
      const lobes = [];
      for (const s of [-1, 1]) for (let i = 0; i < 6; i++) { const t = i / 5, x = s * (0.007 + t * 0.047);
        lobes.push([LOBE, put(x, 0.0785 - 0.009 * Math.sin(t * Math.PI * 0.9) + 0.004 * t * t, 0.1095 - 4.2 * x * x, 0.0135 * (1 - 0.3 * t), 0.0118 * (1 - 0.5 * t), 0.0105 * (1 - 0.3 * t), 0, s * 0.5 * t, -s * 0.3)]); }
      P.tash = mesh(fuse(lobes), M.hair); H.add(P.tash);
    }
    if (L0.earrings) {   // gold hoops
      M.gold = mat(0xe3b341, { rough: 0.35, metal: 0.55 }); M.gold.emissive = new THREE.Color(0xe3b341); M.gold.emissiveIntensity = 0.2;
      const hoop = new THREE.TorusGeometry(0.0115, 0.0021, 6, 16);
      P.earrings = mesh(fuse([-1, 1].map(s => [hoop, put(s * 0.0985, 0.066, -0.004, 1, 1, 1, 0, s * 0.7, 0)])), M.gold); H.add(P.earrings);
    }
    this.applyLook(L0.id);
    // drawn to the player's height: everything scales about the feet (ik() measures limbs in this scale)
    this.root.scale.setScalar(this.size);
    this.setGrip('L', 0.3); this.setGrip('R', 0.3);
    this.root.traverse(o => { if (o.isMesh) { o.castShadow = true; } });
    this.tmp = { q: new THREE.Quaternion(), m: new THREE.Matrix4() };
  }

  /** Dress the figure as one of LOOKS: colours, face and which parts show. (Arm build is set when the figure is made.) */
  applyLook(id) {
    const L = lookOf(id) || LOOKS[CURRENT]; this.look = L.id;
    const c = palette(L);
    for (const k in c) { const m = this.M[k]; if (!m) continue; m.color.setHex(c[k]); if (k in GLOW) m.emissive.setHex(c[k]); }
    const P = this.parts, hd = L.head || [1, 1, 1], show = (list, on) => { for (const o of list) o.visible = on; };
    this.headVis.scale.set(HEAD_SCALE * hd[0], HEAD_SCALE * hd[1], HEAD_SCALE * hd[2]);
    P.hairShort.visible = L.hair === 'short' || L.hair === 'quiff'; P.buzz.visible = L.hair === 'buzz'; P.quiff.visible = L.hair === 'quiff' && !L.cap; P.hairLong.visible = L.hair === 'long';
    P.capBack.visible = L.cap === 'back'; P.glasses.visible = !!L.glasses;
    if (P.braidHair) P.braidHair.visible = L.hair === 'braids'; if (this.braids) for (const b of this.braids) b.g.visible = L.hair === 'braids';
    if (P.visor) P.visor.visible = L.cap === 'visor'; if (P.flatCap) P.flatCap.visible = L.cap === 'flat'; if (P.tash) P.tash.visible = !!L.tash;
    P.collar.visible = P.polo.visible = L.top === 'polo';
    P.buckle.visible = L.belt === 'buckle'; P.hem.visible = !L.belt;
    show(P.cuffs, !!L.cuffs); show(P.laces, !!L.laces); show(P.panels, L.shoe === 'panel'); show(P.stripes, L.shoe === 'stripes');
    this.paintFace(L);
    return L;
  }

  /** Paint the skull: stubble along the jaw, upper lip and up to the sideburns, and a flush on the cheeks (multiplied into the skin colour). */
  paintFace(L) {
    const g = this.skull.geometry, dirs = g.userData.dirs, st = L.stubble || 0, bl = L.blush || 0; let col = g.attributes.color;
    if (!col) { col = new THREE.Float32BufferAttribute(new Float32Array(dirs.length * 3), 3); g.setAttribute('color', col); }
    for (let i = 0; i < dirs.length; i++) {
      const d = dirs[i], ax = Math.abs(d.x); let r = 1, gr = 1, b = 1;
      if (d.z > -0.5) {
        // beard shadow: under the nose, round the mouth, along the jaw and up in front of the ears, leaving the cheeks clear
        const edge = mix(mix(-0.13, -0.3, sstep(0.14, 0.42, ax)), 0.12, sstep(0.56, 0.86, ax));
        let w = st * sstep(edge + 0.05, edge - 0.07, d.y) * sstep(-0.5, -0.05, d.z);
        if (L.beard === 'goatee') w *= Math.exp(-(ax * ax) / 0.045) * sstep(-0.05, 0.35, d.z);   // only the chin and the lip
        r = mix(1, 0.5, w); gr = mix(1, 0.42, w); b = mix(1, 0.39, w);
        if (d.z > 0) {
          const k = bl * Math.exp(-((ax - 0.5) ** 2 + (d.y + 0.1) ** 2) / 0.035); gr *= 1 - 0.27 * k; b *= 1 - 0.27 * k;                 // a flush on the cheeks
          const n = 0.2 * Math.exp(-(ax * ax) / 0.02 - ((d.y + 0.2) ** 2) / 0.0025); r *= 1 - n * 0.8; gr *= 1 - n; b *= 1 - n;      // the shadow under the nose
        }
      }
      col.setXYZ(i, r, gr, b);
    }
    col.needsUpdate = true;
  }

  /** Close a hand: 0 = open and flat, 0.3 = relaxed, 0.5 = around a ball, 1 = a fist around a handle. */
  setGrip(side, c) {
    const h = this.fingers[side]; if (!h || h.c === c) return; h.c = c;
    h.k1.forEach((k, i) => { k.rotation.x = -(0.12 + 1.3 * c) - i * 0.06 * c; });
    h.k2.forEach(k => { k.rotation.x = -(0.15 + 1.45 * c); });
    h.thumb.rotation.set(-(0.2 + 0.85 * c), 0, -h.s * (0.75 - 0.5 * c));
  }

  /**
   * Let long braids fall as the body moves (only a figure with braids has any). The one in front of the shoulder hangs from the
   * head, straight down once she leans over a ball. The one down the back lies along the back while she stands, and swings
   * forward off it to hang by the shoulder as she leans (it would sink into her back if it stayed).
   */
  hang() {
    if (!this.braids) return;
    const j = this.j, hq = j.head.getWorldQuaternion(new THREE.Quaternion()), cq = j.chest.getWorldQuaternion(new THREE.Quaternion());
    const up = V(0, 1, 0), x = V(1, 0, 0).applyQuaternion(hq); x.y = 0; if (x.lengthSq() < 1e-6) x.set(1, 0, 0).applyQuaternion(cq).setY(0); x.normalize();
    const z = V().crossVectors(x, up), cu = V(0, 1, 0).applyQuaternion(cq), lean = Math.max(0, Math.atan2(cu.dot(z), cu.y));   // how far the chest tips forward
    const tipped = th => new THREE.Quaternion().setFromRotationMatrix(this.tmp.m.makeBasis(x, up.clone().multiplyScalar(Math.cos(th)).addScaledVector(z, Math.sin(th)), z.clone().multiplyScalar(Math.cos(th)).addScaledVector(up, -Math.sin(th))));
    for (const b of this.braids) {
      const q = b.front ? tipped(Math.min(30 * D2R, lean * 0.8)) : cq.clone().slerp(tipped(-24 * D2R), sstep(8 * D2R, 28 * D2R, lean));
      b.g.quaternion.copy(b.g.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(q)); b.g.updateMatrixWorld(true);
    }
  }

  /** Reset every joint to the standing rest pose. */
  rest() { for (const n of JOINTS) { const g = this.j[n === 'pelvis' ? 'torso' : n]; g.quaternion.identity(); } this.j.pelvis.quaternion.identity(); this.j.torso.position.set(0, DIMS.pelvisY, 0); }

  /** pose: {root:[x,y,z] pelvis position (optional), yaw: deg, joints:{name:[a,b,c]}} */
  setFK(pose) {
    const j = this.j;
    // yaw turns the athlete about their own vertical axis, wherever they stand (not about the world origin)
    if (pose.root) { this.root.position.set(pose.root[0], 0, pose.root[2]); j.torso.position.set(0, pose.root[1], 0); }
    this.root.rotation.y = (pose.yaw || 0) * D2R;
    const g = (n, i) => (pose.joints && pose.joints[n] && pose.joints[n][i]) || 0;
    const trunk = (grp, n) => grp.rotation.set(g(n, 0) * D2R, g(n, 1) * D2R, g(n, 2) * D2R);
    trunk(j.torso, 'pelvis'); j.pelvis.rotation.set(0, 0, 0); trunk(j.spine, 'spine'); trunk(j.chest, 'chest');
    j.neck.rotation.set(g('neck', 0) * D2R, g('neck', 1) * D2R, g('neck', 2) * D2R);
    j.head.rotation.set(g('head', 0) * D2R, g('head', 1) * D2R, g('head', 2) * D2R);
    for (const side of ['L', 'R']) {
      const s = side === 'L' ? 1 : -1;
      j['shoulder' + side].rotation.set(-g('shoulder' + side, 0) * D2R, s * g('shoulder' + side, 2) * D2R, s * g('shoulder' + side, 1) * D2R);
      j['elbow' + side].rotation.set(-g('elbow' + side, 0) * D2R, 0, 0);
      j['wrist' + side].rotation.set(-g('wrist' + side, 0) * D2R, s * g('wrist' + side, 2) * D2R, s * g('wrist' + side, 1) * D2R);
      j['hip' + side].rotation.set(-g('hip' + side, 0) * D2R, s * g('hip' + side, 2) * D2R, s * g('hip' + side, 1) * D2R);
      j['knee' + side].rotation.set(g('knee' + side, 0) * D2R, 0, 0);
      j['ankle' + side].rotation.set(-g('ankle' + side, 0) * D2R, 0, 0);
    }
    this.root.updateMatrixWorld(true);
    this.hang();
  }

  worldPos(name, out = V()) { return this.j[name].getWorldPosition(out); }

  /** Orient a bone group so its -Y axis points from its origin to `to` (world), with +Z toward `hint`. */
  aimBone(group, from, to, hint) {
    const y = V().subVectors(from, to).normalize();
    let z = hint.clone().sub(y.clone().multiplyScalar(hint.dot(y)));
    if (z.lengthSq() < 1e-8) z = V(0, 0, 1).sub(y.clone().multiplyScalar(y.z));
    z.normalize(); const x = V().crossVectors(y, z);
    const m = this.tmp.m.makeBasis(x, y, z);
    const wq = new THREE.Quaternion().setFromRotationMatrix(m);
    const pq = group.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
    group.quaternion.copy(pq.multiply(wq));
    group.updateMatrixWorld(true);
  }

  /** Two-bone IK. side 'L'|'R', limb 'arm'|'leg'. pole: world direction the elbow/knee should point. Returns reach ratio. */
  ik(limbName, side, target, pole) {
    const arm = limbName === 'arm';
    const A = this.j[(arm ? 'shoulder' : 'hip') + side], B = this.j[(arm ? 'elbow' : 'knee') + side], C = this.j[(arm ? 'wrist' : 'ankle') + side];
    const k = this.size || 1, a = (arm ? DIMS.upper : DIMS.thigh) * k, b = (arm ? DIMS.fore : DIMS.shin) * k;   // limb lengths as drawn
    this.root.updateMatrixWorld(true);
    const S = A.getWorldPosition(V());
    const toT = V().subVectors(target, S); let dist = toT.length();
    const ratio = dist / (a + b);
    // allow a few percent of stretch so contact points never separate
    let ka = 1; if (dist > (a + b) * 0.999) { ka = Math.min(dist / ((a + b) * 0.999), 1.06); }
    const la = a * ka, lb = b * ka;
    dist = Math.min(Math.max(dist, Math.abs(la - lb) + 1e-4), (la + lb) * 0.9999);
    const u = toT.normalize();
    let w = pole.clone().sub(u.clone().multiplyScalar(pole.dot(u)));
    if (w.lengthSq() < 1e-8) w = V(0, 0, 1); w.normalize();
    const cosA = (la * la + dist * dist - lb * lb) / (2 * la * dist), sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
    const E = S.clone().add(u.clone().multiplyScalar(la * cosA)).add(w.clone().multiplyScalar(la * sinA));
    const T = S.clone().add(u.clone().multiplyScalar(dist));
    B.position.y = -la / k; C.position.y = -lb / k;
    this.aimBone(A, S, E, w);
    this.aimBone(B, E, T, w);
    return ratio;
  }

  /** Set a group's world orientation from a basis (x,y,z world vectors). */
  setWorldBasis(group, x, y, z) {
    const wq = new THREE.Quaternion().setFromRotationMatrix(this.tmp.m.makeBasis(x, y, z));
    const pq = group.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
    group.quaternion.copy(pq.multiply(wq)); group.updateMatrixWorld(true);
  }

  /** Turn neck + head so the face looks at a world point. */
  lookAt(target, neckShare = 0.4) {
    const j = this.j; this.root.updateMatrixWorld(true);
    j.neck.quaternion.identity(); j.head.quaternion.identity(); j.neck.updateMatrixWorld(true);
    const hp = j.head.getWorldPosition(V()).add(V(0, 0.1, 0));
    const cq = j.chest.getWorldQuaternion(new THREE.Quaternion());
    const up = V(0, 1, 0).applyQuaternion(cq);
    const z = V().subVectors(target, hp).normalize();
    const x = V().crossVectors(up, z).normalize(); const y = V().crossVectors(z, x);
    const D = new THREE.Quaternion().setFromRotationMatrix(this.tmp.m.makeBasis(x, y, z));
    const L = cq.clone().invert().multiply(D);
    j.neck.quaternion.identity().slerp(L, neckShare);
    j.head.quaternion.copy(j.neck.quaternion.clone().invert().multiply(L));
    this.root.updateMatrixWorld(true);
    this.hang();
  }
}

/** Box with rounded edges (for shoes and club heads). */
export class RoundedBox extends THREE.BufferGeometry {
  constructor(w, h, d, r = Math.min(w, h, d) * 0.3, seg = 3) {
    super();
    const g = new THREE.BoxGeometry(w, h, d, seg * 2, seg * 2, seg * 2);
    const p = g.attributes.position, v = new THREE.Vector3(), hw = w / 2 - r, hh = h / 2 - r, hd = d / 2 - r;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const c = new THREE.Vector3(Math.max(-hw, Math.min(hw, v.x)), Math.max(-hh, Math.min(hh, v.y)), Math.max(-hd, Math.min(hd, v.z)));
      const n = v.clone().sub(c); if (n.lengthSq() > 0) n.normalize().multiplyScalar(r);
      p.setXYZ(i, c.x + n.x, c.y + n.y, c.z + n.z);
    }
    g.computeVertexNormals(); this.copy(g);
  }
}
