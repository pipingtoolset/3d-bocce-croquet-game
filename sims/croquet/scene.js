// Coop's backyard, after his photo: the lawn sits up on a bank held by a dry-stacked rock wall planted with ornamental
// grasses, above a strip of grass, a sidewalk and the street. A weathered picket fence closes the far end and the right
// side; behind the fence are the patio and the slate-blue two-storey house, and on the left the white house with its
// sunroom and a furled blue umbrella. Big shade trees, a croquet cart by the fence, a soft summer afternoon.
//
// Lawn frame (course.js): x across (+x is the left of a player looking up the lawn), z from the start (0) to the turning
// stake end (LAWN.len), y up. The graded lawn and its skirt are drawn by game.js; the skirt meets the yard at y = -0.35.
import { THREE, grassTexture } from '../../lib/stage.js';
import { Batch, matte, box, at, tree, hedge, grassTuft, rock, sidingTexture, shingleTexture, horizonRing, rng, vary, V3, lump, disposeTree } from '../../lib/scenery.js';
import { LAWN, COLORS } from './course.js';

export const MOOD = {
  sunOff: V3(-11, 8.5, -6),   // a lower sun (about 34 degrees up, it was 47): longer shadows, and it rakes across the mounds
  sky: { top: 0x5f88bd, mid: 0xaec6de, horizon: 0xeceee6, ground: 0x5d6c48, sun: { color: 0xfff4dc, size: 120 } },
  fog: [0xdde3df, 45, 240], exposure: 0.98,
  sun: [0xfff0d6, 3.2], hemi: [0xcfe0ff, 0x56603e, 0.52], rim: [0xdde8ff, 0.7],   // a stronger sun over less fill: darker shadows
};
/** Where the camera may go: inside the fences and short of the houses. */
export const CAMERA_BOX = { x0: -7.6, x1: 11, z0: -12, z1: 20.1 };
/** The big street tree's canopy hangs over this corner: the camera stays out of it. */
export const CANOPY = { x: 5.2, z: -2.2 };

const UP = -0.36, LOW = -1.46;                     // the yard round the lawn, and the strip below the rock wall
const WALL = { z0: -7.4, z1: -5.2 }, WALK = { z0: -10.4, z1: -8.6 };
const FENCE = { back: LAWN.len + 5.6, right: -9.6, left: 13 };
const PICKET = 0x6f5b47, TRIM = 0xf2f1ec, SLATE = '#5a697d', WHITE = '#d7dadc';

export function buildYard() {
  const g = new THREE.Group(); g.name = 'croquet-yard';
  const R = rng(77);
  // ---- ground: the upper yard, the rock bank, the strip below, the sidewalk and the street ----
  const lawnTex = (rep) => { const t = grassTexture('#4f8b38', '#4a8434', 8, 0.08); t.repeat.set(...rep); return t; };
  const plane = (w, d, x, y, z, m, rx = -Math.PI / 2) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(w, d), m); o.rotation.x = rx; o.position.set(x, y, z); o.receiveShadow = true; g.add(o); return o; };
  const upper = new THREE.MeshStandardMaterial({ map: lawnTex([30, 22]), roughness: 1 });
  plane(140, 90, 0, UP, (WALL.z1 + 85) / 2 + 0.1, upper);
  { const d = WALL.z1 - WALL.z0, h = UP - LOW, len = Math.hypot(d, h), bank = plane(140, len, 0, (UP + LOW) / 2, (WALL.z0 + WALL.z1) / 2, new THREE.MeshStandardMaterial({ color: 0x5b4734, roughness: 1 }));
    bank.rotation.x = -Math.PI / 2 + Math.atan2(h, d); }
  plane(140, WALL.z0 - WALK.z1 + 0.1, 0, LOW, (WALL.z0 + WALK.z1) / 2, new THREE.MeshStandardMaterial({ map: lawnTex([30, 1]), roughness: 1 }));
  const conc = new THREE.MeshStandardMaterial({ color: 0xbdb9b1, roughness: 0.95 });
  plane(140, WALK.z1 - WALK.z0, 0, LOW + 0.03, (WALK.z0 + WALK.z1) / 2, conc);
  plane(140, 30, 0, LOW - 0.12, WALK.z0 - 15.4, new THREE.MeshStandardMaterial({ color: 0x3f4144, roughness: 0.95 }));
  const wood = new Batch(), near = new Batch(), stoneB = new Batch(), leaves = new Batch(), trunks = new Batch(), tufts = new Batch(), trim = new Batch(), glass = new Batch(), misc = new Batch(), fabric = new Batch();
  for (let x = -69; x < 70; x += 1.52) misc.add(box(0.02, 0.01, WALK.z1 - WALK.z0), at(x, LOW + 0.035, (WALK.z0 + WALK.z1) / 2), 0x8f8b84);   // sidewalk joints
  misc.add(box(140, 0.14, 0.18), at(0, LOW - 0.05, WALK.z0 - 0.09), 0xb4b0a8);                                                          // the curb
  // ---- the rock wall: three rough tiers of boulders up the bank, grasses and low shrubs between them ----
  const tiers = [[WALL.z0 + 0.35, LOW + 0.25, 0.62], [(WALL.z0 + WALL.z1) / 2, (UP + LOW) / 2 + 0.1, 0.55], [WALL.z1 - 0.35, UP - 0.05, 0.5]];
  tiers.forEach(([z, y, s], k) => { for (let x = -24 + k * 0.4; x < 24; x += 0.95 + R() * 0.55) rock(stoneB, { x, y, z: z + (R() - 0.5) * 0.35, s: s * (0.8 + R() * 0.5), seed: 900 + k * 100 + Math.round(x * 10), color: R() < 0.6 ? 0xb3a185 : 0x9d9790 }); });
  for (let i = 0; i < 70; i++) { const x = -23 + R() * 46, t = R(), z = WALL.z0 + t * (WALL.z1 - WALL.z0), y = LOW + t * (UP - LOW);
    if (R() < 0.62) grassTuft(tufts, { x, z, y, h: 0.55 + R() * 0.35, seed: 1200 + i, color: R() < 0.5 ? 0x8e9a5a : 0x6f8a4a });
    else leaves.add(lump(1300 + i, 0.2), at(x, y + 0.12, z, 0, R() * 6, 0, 0.32 + R() * 0.2, 0.2, 0.3 + R() * 0.2), vary(R() < 0.5 ? 0x6b8a3c : 0x93a04a, R, 0.1), { flat: true }); }
  // ---- the picket fence ----
  const pickets = (x0, z0, x1, z1) => {
    const L = Math.hypot(x1 - x0, z1 - z0), n = Math.floor(L / 0.135), ry = Math.atan2(x1 - x0, z1 - z0);
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t, h = 1.22 + (R() - 0.5) * 0.03, c = vary(PICKET, R, 0.12);
      wood.add(box(0.075, h, 0.02), at(x, UP + h / 2, z, 0, ry), c);
      wood.add(new THREE.ConeGeometry(0.053, 0.07, 4), at(x, UP + h + 0.035, z, 0, ry + Math.PI / 4, 0, 1, 1, 0.38), c);
    }
    for (const y of [0.32, 1.0]) wood.add(box(0.035, 0.08, L), at((x0 + x1) / 2, UP + y, (z0 + z1) / 2, 0, ry).multiply(at(0, 0, 0)).multiply(at(-0.04, 0, 0)), vary(PICKET, R, 0.08));
    for (let i = 0; i <= Math.round(L / 2.4); i++) { const t = i / Math.round(L / 2.4); wood.add(box(0.1, 1.42, 0.1), at(x0 + (x1 - x0) * t, UP + 0.71, z0 + (z1 - z0) * t, 0, ry), vary(0x5c4a3a, R, 0.06)); }
  };
  pickets(-16, FENCE.back, FENCE.left, FENCE.back);
  pickets(FENCE.right, WALL.z1 + 0.6, FENCE.right, FENCE.back);
  pickets(FENCE.left, FENCE.back, FENCE.left, 16.5);
  // ---- the slate-blue house beyond the patio ----
  const H1 = { x0: -8.5, x1: 6.6, z0: FENCE.back + 4.6, z1: FENCE.back + 12.4, h: 6.3, roof: 3.1 };
  house(g, { ...H1, siding: SLATE, face: -1, trim, glass, misc, R,
    windows: [[-6.6, 1.55, 1.2, 1.45], [-4.5, 1.55, 1.2, 1.45], [3.2, 1.55, 1.1, 1.45], [5.2, 1.55, 1.1, 1.45],
      [-6.9, 4.6, 1.05, 1.3], [-4.7, 4.6, 1.05, 1.3], [-2.2, 4.6, 1.05, 1.3], [0.6, 4.6, 1.05, 1.3], [3.3, 4.6, 1.05, 1.3], [5.5, 4.6, 1.05, 1.3]],
    doors: [[0.3, 2.3, 2.15]] });
  misc.add(box(H1.x1 - H1.x0 + 1, 0.12, 4.3), at((H1.x0 + H1.x1) / 2, UP + 0.05, FENCE.back + 2.5), 0xb9b5ad);   // the patio
  // patio set: a table, chairs and a big navy umbrella; a grill
  { const tx = -3, tz = FENCE.back + 2.4;
    misc.add(new THREE.CylinderGeometry(0.7, 0.7, 0.05, 20), at(tx, UP + 0.74, tz), 0x2d2f33); misc.add(new THREE.CylinderGeometry(0.05, 0.05, 0.72, 8), at(tx, UP + 0.37, tz), 0x2d2f33);
    for (const a of [0.3, 1.9, 3.4, 5]) { const cx = tx + Math.cos(a) * 1.05, cz = tz + Math.sin(a) * 1.05; misc.add(box(0.48, 0.05, 0.48), at(cx, UP + 0.45, cz, 0, -a), 0x2d2f33); misc.add(box(0.48, 0.5, 0.05), at(cx + Math.cos(a) * 0.24, UP + 0.72, cz + Math.sin(a) * 0.24, 0, -a + Math.PI / 2), 0x2d2f33); }
    misc.add(new THREE.CylinderGeometry(0.025, 0.025, 2.5, 6), at(tx, UP + 1.25, tz), 0xdedede);
    fabric.add(new THREE.ConeGeometry(1.45, 0.5, 8, 1, true), at(tx, UP + 2.45, tz), 0x24365f);
    misc.add(box(0.75, 0.9, 0.55), at(4.4, UP + 0.45, FENCE.back + 1.6), 0x1d1e20); misc.add(new THREE.CylinderGeometry(0.42, 0.42, 0.5, 14, 1, false, 0, Math.PI), at(4.4, UP + 1.05, FENCE.back + 1.6, 0, 0, Math.PI / 2), 0x1d1e20); }
  // ---- the white house on the left, its sunroom facing the lawn ----
  const H2 = { x0: FENCE.left + 1.2, x1: FENCE.left + 12, z0: 3.5, z1: 15.5, h: 4.4, roof: 2.6 };
  house(g, { ...H2, siding: WHITE, face: 1, ridge: 'z', trim, glass, misc, R,
    windows: [[5.2, 1.3, 1.25, 1.8], [6.7, 1.3, 1.25, 1.8], [8.2, 1.3, 1.25, 1.8], [9.7, 1.3, 1.25, 1.8], [12.6, 1.5, 1.1, 1.3], [13.8, 1.5, 1.1, 1.3]],
    doors: [[11.2, 0.95, 2.1]] });
  // its deck steps and the furled blue umbrella
  wood.add(box(2.2, 0.36, 3.4), at(H2.x0 - 1.1, UP + 0.18, 9.6), 0x8b7b6a);
  misc.add(new THREE.CylinderGeometry(0.025, 0.025, 2.3, 6), at(H2.x0 - 1.7, UP + 1.15, 7.2), 0xdedede);
  fabric.add(new THREE.CylinderGeometry(0.06, 0.2, 1.3, 10), at(H2.x0 - 1.7, UP + 1.65, 7.2), 0x2f57a6);
  // a far neighbour beyond the right-hand fence
  house(g, { x0: -27, x1: -16, z0: FENCE.back - 2, z1: FENCE.back + 8, h: 6, roof: 2.8, siding: '#6b7787', face: 1, ridge: 'z', trim, glass, misc, R, windows: [[2, 1.6, 1.1, 1.3], [5, 1.6, 1.1, 1.3], [8, 1.6, 1.1, 1.3], [2, 4.3, 1.1, 1.2], [5, 4.3, 1.1, 1.2], [8, 4.3, 1.1, 1.2]], doors: [] });
  // ---- the croquet cart by the fence: an A-frame stand with the four mallets and balls ----
  { const cx = FENCE.right + 1.3, cz = FENCE.back - 1.2;
    for (const s of [-1, 1]) { near.add(box(0.05, 1.05, 0.05), at(cx + s * 0.35, UP + 0.52, cz - 0.18, 0.2), 0xb08a5a); near.add(box(0.05, 1.05, 0.05), at(cx + s * 0.35, UP + 0.52, cz + 0.18, -0.2), 0xb08a5a); }
    near.add(box(0.8, 0.05, 0.45), at(cx, UP + 0.3, cz), 0xb08a5a); near.add(box(0.8, 0.06, 0.06), at(cx, UP + 1.0, cz), 0xb08a5a);
    near.add(new THREE.CylinderGeometry(0.06, 0.06, 0.1, 12), at(cx - 0.33, UP + 0.08, cz + 0.32, Math.PI / 2), 0x3b3b3b); near.add(new THREE.CylinderGeometry(0.06, 0.06, 0.1, 12), at(cx + 0.33, UP + 0.08, cz + 0.32, Math.PI / 2), 0x3b3b3b);
    COLORS.forEach((c, i) => { const x = cx - 0.27 + i * 0.18;
      near.add(new THREE.CylinderGeometry(0.014, 0.014, 0.9, 6), at(x, UP + 0.72, cz - 0.05, 0.08), 0xc9a063);
      near.add(new THREE.CylinderGeometry(0.045, 0.045, 0.22, 12), at(x, UP + 0.27, cz - 0.02, 0, 0, Math.PI / 2), 0xc9a063);
      near.add(new THREE.CylinderGeometry(0.047, 0.047, 0.03, 12), at(x, UP + 0.27, cz - 0.02, 0, 0, Math.PI / 2), c.hex);
      near.add(new THREE.SphereGeometry(0.046, 12, 8), at(x, UP + 0.37, cz + 0.12), c.hex); }); }
  // ---- trees and planting ----
  const T = { trunk: trunks, leaves };
  tree(T, { x: 9.2, z: -6.4, y: UP, h: 9.6, r: 5.8, seed: 61 });                              // the big street tree, its canopy over the front corner
  tree(T, { x: -13.5, z: FENCE.back + 3.5, y: UP, h: 10.5, r: 5.2, seed: 62 });
  tree(T, { x: 17.5, z: FENCE.back + 6, y: UP, h: 9, r: 4.6, seed: 63, leaf: [0x46703a, 0x557f3e, 0x3c6431] });
  tree(T, { x: -13, z: 3.5, y: UP, h: 6.5, r: 3.2, seed: 64 });
  tree(T, { x: -16, z: -12.8, y: LOW, h: 8.5, r: 4.4, seed: 65 });
  tree(T, { x: 22, z: -12.8, y: LOW, h: 8, r: 4.2, seed: 66 });
  hedge({ leaves }, { x0: H1.x0 + 0.3, z0: H1.z0 - 0.6, x1: -2.2, z1: H1.z0 - 0.6, h: 0.9, w: 0.8, seed: 67 });
  hedge({ leaves }, { x0: 1.6, z0: H1.z0 - 0.6, x1: H1.x1 - 0.2, z1: H1.z0 - 0.6, h: 0.9, w: 0.8, seed: 68 });
  hedge({ leaves }, { x0: FENCE.left - 0.6, z0: 1, x1: FENCE.left - 0.6, z1: 4.5, h: 1.2, seed: 69, leaf: [0x557a35, 0x628a3c] });
  for (let i = 0; i < 16; i++) grassTuft(tufts, { x: FENCE.right + 0.5 + R() * 0.4, z: -2 + i * 1.4, y: UP, h: 0.5, seed: 1500 + i, color: 0x7d9150 });
  // ---- the horizon: rooftops and a tree line ----
  horizonRing(g, { radius: 125, height: 28, y: -3, color: '#4b5d4a', kinds: ['roofs', 'trees'], seed: 81 });
  g.add(wood.build(matte(0.92)), near.build(matte(0.8), { cast: true }), stoneB.build(matte(0.96), { receive: true }), leaves.build(matte(0.86)), trunks.build(matte(0.95)),
    tufts.build(matte(0.9)), trim.build(matte(0.6)), glass.build(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.15, metalness: 0.6 })), misc.build(matte(0.8), { receive: true }), fabric.build(matte(0.9)));
  return { group: g, dispose() { disposeTree(g); } };
}

/**
 * A house: sided walls, a gabled shingle roof, white trim at the corners and eaves, and windows and doors with white
 * frames and dark glass on the face toward the lawn. face: -1 = the face at z0 looks toward -z (the lawn); +1 = the face at
 * x0 looks toward -x. windows/doors: [along the face (m from its start), sill height, width, height].
 */
function house(g, o) {
  const { x0, x1, z0, z1, h, roof, siding, face, trim, glass, misc } = o, ridgeZ = o.ridge === 'z';
  const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const side = sidingTexture(siding, Math.round(w * 7)); side.repeat.set(Math.max(w, d) / 3, h / 3);
  const walls = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ map: side, roughness: 0.85 }));
  walls.position.set(cx, UP + h / 2, cz); walls.receiveShadow = true; g.add(walls);
  // gable roof: two sloped slabs, and the gable ends in siding
  const sh = shingleTexture('#3a3c41', Math.round(d * 5)); sh.repeat.set((ridgeZ ? d : w) / 3, 2);
  const roofM = new THREE.MeshStandardMaterial({ map: sh, roughness: 0.95 }), span = (ridgeZ ? w : d) / 2 + 0.45, slope = Math.atan2(roof, span - 0.45), L = Math.hypot(span, roof * span / (span - 0.45));
  for (const s of [-1, 1]) {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(ridgeZ ? L : w + 0.9, 0.16, ridgeZ ? d + 0.9 : L), roofM);
    if (ridgeZ) { slab.position.set(cx + s * span / 2, UP + h + roof / 2, cz); slab.rotation.z = -s * slope; }
    else { slab.position.set(cx, UP + h + roof / 2, cz + s * span / 2); slab.rotation.x = s * slope; }
    g.add(slab);
  }
  const gable = new THREE.Shape(); const gw = (ridgeZ ? w : d) / 2; gable.moveTo(-gw, 0); gable.lineTo(gw, 0); gable.lineTo(0, roof); gable.closePath();
  const gm = new THREE.MeshStandardMaterial({ map: side, roughness: 0.85 });
  for (const s of [-1, 1]) {
    const gg = new THREE.Mesh(new THREE.ShapeGeometry(gable), gm);
    if (ridgeZ) { gg.position.set(cx, UP + h, cz + s * (d / 2 + 0.001)); if (s < 0) gg.rotation.y = Math.PI; }
    else { gg.position.set(cx + s * (w / 2 + 0.001), UP + h, cz); gg.rotation.y = s * Math.PI / 2; }
    g.add(gg);
  }
  // white trim: corner boards and a fascia under the eaves
  for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) trim.add(box(0.14, h, 0.14), at(x, UP + h / 2, z), TRIM);
  trim.add(box(w + 0.3, 0.2, 0.08), at(cx, UP + h - 0.1, z0 - 0.04), TRIM); trim.add(box(0.08, 0.2, d + 0.3), at(x0 - 0.04, UP + h - 0.1, cz), TRIM);
  // windows and doors on the face toward the lawn
  const put = (u, y, ww, hh, door) => {
    const p = face < 0 ? [x0 + u, z0 - 0.03, 0] : [x0 - 0.03, z0 + u, Math.PI / 2], m = (dx, dy, dz) => at(p[0], UP + y + hh / 2, p[1], 0, p[2]).multiply(at(dx, dy, dz));
    glass.add(box(ww, hh, 0.04), m(0, 0, 0), door ? 0x2e3a44 : 0x34424e);
    for (const s of [-1, 1]) { trim.add(box(0.09, hh + 0.18, 0.07), m(s * (ww / 2 + 0.045), 0, -0.01), TRIM); trim.add(box(ww + 0.18, 0.09, 0.07), m(0, s * (hh / 2 + 0.045), -0.01), TRIM); }
    trim.add(box(0.04, hh, 0.05), m(0, 0, -0.02), TRIM);
    if (!door) { trim.add(box(ww, 0.035, 0.05), m(0, hh * 0.08, -0.02), TRIM); trim.add(box(ww + 0.3, 0.06, 0.12), m(0, -hh / 2 - 0.1, -0.04), TRIM); }
    else misc.add(box(ww + 0.6, 0.18, 0.9), at(p[0], UP + 0.09, p[1] - (face < 0 ? 0.45 : 0)), 0xa9a59d);
  };
  for (const [u, y, ww, hh] of o.windows) put(u, y, ww, hh, false);
  for (const [u, ww, hh] of o.doors) put(u, 0.02, ww, hh, true);
}
