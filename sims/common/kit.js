// Drawing helpers the two games share: balls, the aim line, standing a figure on the lawn, a mallet, labels and a game clock.
import { THREE, mat, mesh } from '../../lib/stage.js';

const D2R = Math.PI / 180;
export const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, u) => a + (b - a) * u;
export const ease = u => u * u * (3 - 2 * u);
/** Unit vector on the lawn for a heading in degrees: 0 looks up the lawn (+z), positive turns toward +x. */
export const heading = deg => ({ x: Math.sin(deg * D2R), z: Math.cos(deg * D2R) });
export const headingOf = (dx, dz) => Math.atan2(dx, dz) / D2R;

export function ballMesh(r, color) {
  const m = mesh(new THREE.SphereGeometry(r, 28, 20), mat(color, { rough: 0.32 }), { cast: true });
  m.material.emissive = new THREE.Color(color); m.material.emissiveIntensity = 0.12;
  return m;
}

/** @type {Map<string, any>} one texture for each pattern and colour, shared by every ball that wears it */
const patternTextures = new Map();
/**
 * Paint a pattern on a ball (the bocce ball picked in Equipment): white marks over the ball's own colour. Looks only.
 * pattern: 'stripe' | 'rings' | 'cross' | 'dots'; anything else, or a place with no canvas (the tests), leaves the ball plain.
 */
export function patternBall(ball, pattern, color) {
  if (!['stripe', 'rings', 'cross', 'dots', 'diamonds'].includes(pattern) || typeof document === 'undefined') return ball;
  const key = `${pattern}:${color}`;
  let tex = patternTextures.get(key);
  if (!tex) {
    // the picture wraps round the ball: x is the way round it, y from pole to pole
    const W = 256, H = 128, c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d'); if (!g) return ball;
    g.fillStyle = color; g.fillRect(0, 0, W, H); g.fillStyle = '#f6f3ed';
    const band = (y, h) => g.fillRect(0, y - h / 2, W, h);
    if (pattern === 'stripe') band(H / 2, 26);
    if (pattern === 'rings') { band(H * 0.3, 9); band(H * 0.7, 9); }
    if (pattern === 'cross') { band(H / 2, 10); for (const x of [W * 0.25, W * 0.75]) g.fillRect(x - 5, 0, 10, H); }
    if (pattern === 'dots') for (const [y, off] of [[H * 0.3, 0], [H * 0.5, 0.5], [H * 0.7, 0]]) for (let i = 0; i < 6; i++) { g.beginPath(); g.ellipse(((i + off) / 6) * W + 8, y, 9, 7, 0, 0, Math.PI * 2); g.fill(); }
    if (pattern === 'diamonds') for (let i = 0; i < 12; i++) { const x = ((i + 0.5) / 12) * W; g.beginPath(); g.moveTo(x, H / 2 - 13); g.lineTo(x + 8, H / 2); g.lineTo(x, H / 2 + 13); g.lineTo(x - 8, H / 2); g.closePath(); g.fill(); }
    tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; patternTextures.set(key, tex);
  }
  ball.material.map = tex; ball.material.color.set(0xffffff); ball.material.needsUpdate = true;
  return ball;
}

/** A row of pale dots on the turf from a point along a heading: where the stroke is pointed and about how far it will go. */
export class AimLine {
  constructor(scene, n = 26) {
    this.n = n; this.group = new THREE.Group(); scene.add(this.group);
    const g = new THREE.CircleGeometry(0.035, 12); g.rotateX(-Math.PI / 2);
    this.m = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false });
    this.dots = Array.from({ length: n }, () => { const d = new THREE.Mesh(g, this.m); this.group.add(d); return d; });
    this.end = new THREE.Mesh(new THREE.RingGeometry(0.09, 0.13, 24).rotateX(-Math.PI / 2), this.m); this.group.add(this.end);
  }
  /** from (x, z) along unit (ux, uz) for len metres; h(x, z) gives the turf height. strong: the player is pulling. */
  set(x, z, ux, uz, len, h = () => 0, strong = false) {
    this.group.visible = true; this.m.opacity = strong ? 0.95 : 0.5;
    const step = Math.max(0.18, len / this.n);
    this.dots.forEach((d, i) => { const s = 0.25 + i * step; d.visible = s < len; d.position.set(x + ux * s, h(x + ux * s, z + uz * s) + 0.012, z + uz * s); });
    this.end.position.set(x + ux * len, h(x + ux * len, z + uz * len) + 0.014, z + uz * len);
  }
  /** Dots spaced evenly along a path of points on the lawn (a stroke that banks off a curb), the ring at its end. */
  path(pts, h = () => 0, strong = false) {
    this.group.visible = true; this.m.opacity = strong ? 0.95 : 0.5;
    const seg = [], cum = [0];
    for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z); seg.push(d); cum.push(cum[i - 1] + d); }
    const len = cum[cum.length - 1], step = Math.max(0.18, len / this.n);
    const at = s => { let i = 1; while (i < cum.length - 1 && cum[i] < s) i++; const u = seg[i - 1] ? (s - cum[i - 1]) / seg[i - 1] : 0, a = pts[i - 1], b = pts[i] || a;
      return { x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u }; };
    this.dots.forEach((d, i) => { const s = 0.25 + i * step; d.visible = s < len; if (!d.visible) return; const p = at(s); d.position.set(p.x, h(p.x, p.z) + 0.012, p.z); });
    const e = pts[pts.length - 1]; this.end.position.set(e.x, h(e.x, e.z) + 0.014, e.z);
  }
  hide() { this.group.visible = false; }
}

/** How big a figure's stance is next to a full-size player's: a junior's is in proportion to them, everyone else's is 1. */
export const reach = fig => (fig.junior ? fig.size : 1);
/**
 * Stand a figure on the lawn. The stance is given in the figure's own frame (it faces +z, its left is +x, origin on the turf):
 *   pelvis [x, y, z], joints (degrees, see lib/figure.js), feet { L: [x, z, lift], R: [x, z, lift] } planted by leg IK,
 *   hands { L: [x, y, z], R: [x, y, z] } reached by arm IK (optional).
 * Stances are written for a full-size player. A junior takes the same stance drawn to their size about the spot (x, z): every
 * point of it, and the points the returned W() gives, are that much nearer the spot and the turf, so every joint bends the same.
 */
export function stand(fig, { x, z, ground = 0, yaw = 0, pelvis, joints, feet, hands }) {
  const c = Math.cos(yaw * D2R), s = Math.sin(yaw * D2R), k = reach(fig);
  const W = p => V3(x + p[0] * c * k + p[2] * s * k, ground + p[1] * k, z - p[0] * s * k + p[2] * c * k);
  const root = W(pelvis);
  fig.setFK({ root: [root.x, pelvis[1], root.z], yaw, joints });
  fig.root.position.y = ground; fig.root.updateMatrixWorld(true);
  const fwd = V3(s, 0, c), left = V3(c, 0, -s), up = V3(0, 1, 0);
  if (feet) for (const side of ['L', 'R']) {
    const f = feet[side]; if (!f) continue;
    fig.ik('leg', side, W([f[0], 0.078 + (f[2] || 0), f[1]]), fwd);
    fig.setWorldBasis(fig.j['ankle' + side], left, up, fwd);
  }
  if (hands) for (const side of ['L', 'R']) {
    const h = hands[side]; if (!h) continue;
    const pole = left.clone().multiplyScalar(side === 'L' ? 0.7 : -0.7).add(V3(0, -0.5, 0)).addScaledVector(fwd, -0.25);
    fig.ik('arm', side, W(h), pole);
  }
  fig.root.updateMatrixWorld(true);
  return W;
}

/** A croquet mallet. Its origin is the centre of the head; the shaft runs up +y; the head lies along z (the swing). */
export function malletMesh(length = 0.9, color = 0xc9a063) {
  const g = new THREE.Group();
  const shaft = mesh(new THREE.CylinderGeometry(0.013, 0.013, length, 12), mat(color, { rough: 0.6 })); shaft.position.y = length / 2; shaft.userData.part = 'shaft'; g.add(shaft);
  const grip = mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.26, 12), mat(0x2b2b2e, { rough: 0.9 })); grip.position.y = length - 0.13; grip.userData.part = 'grip'; g.add(grip);
  const head = mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.23, 20), mat(0x8a5a2b, { rough: 0.55 })); head.rotation.x = Math.PI / 2; head.userData.part = 'head'; g.add(head);
  for (const s of [-1, 1]) { const band = mesh(new THREE.CylinderGeometry(0.0375, 0.0375, 0.018, 20), mat(0xe8e2d2, { rough: 0.5 })); band.rotation.x = Math.PI / 2; band.position.z = s * 0.1; band.userData.part = 'bands'; g.add(band); }
  return g;
}
/** The mallet's stock colours, and a player's own (ui/equipment.js). Looks only: every mallet hits the same. */
export const MALLET = { shaft: 0xc9a063, head: 0x8a5a2b, bands: 0xe8e2d2, grip: 0x2b2b2e };
/** Colour a mallet's shaft, head, the bands on the head and the grip: colors { shaft, head, bands, grip } (any left out stays stock), or null for the stock mallet. */
export function tintMallet(m, colors = null) {
  m.traverse(n => { const part = n.userData.part, mt = /** @type {any} */ (n).material; if (part && mt) mt.color.set((colors && colors[part]) || MALLET[part]); });
}
/** Put the mallet with its head at `tip` and its shaft toward `pivot` (world points), the head square to `left`. */
export function aimMallet(m, tip, pivot, left) {
  const y = pivot.clone().sub(tip).normalize(), x = left.clone().addScaledVector(y, -left.dot(y)).normalize(), zz = V3().crossVectors(x, y);
  m.position.copy(tip); m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, zz));
}

/** A small round label that always faces the camera (wicket numbers, "IN"). */
export function label(text, { bg = '#ffffff', fg = '#15211a', size = 0.3 } = {}) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true })); sp.scale.set(size, size, 1); sp.renderOrder = 5;
  sp.userData.set = (t, b = bg, f = fg) => {
    g.clearRect(0, 0, 128, 128); g.fillStyle = b; g.beginPath(); g.arc(64, 64, 58, 0, Math.PI * 2); g.fill();
    g.fillStyle = f; g.font = `800 ${String(t).length > 2 ? 46 : 70}px Archivo, system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(t), 64, 70);
    tex.needsUpdate = true;
  };
  sp.userData.set(text); return sp;
}

/** Things that happen later, on the game's own clock (so a test can run the clock by hand). */
export class Clock {
  constructor() { this.t = 0; this.q = []; }
  after(s, fn) { const job = { at: this.t + s, fn }; this.q.push(job); return job; }
  tick(dt) { this.t += dt; const due = this.q.filter(j => j.at <= this.t); this.q = this.q.filter(j => j.at > this.t); for (const j of due.sort((a, b) => a.at - b.at)) j.fn(); }
  clear() { this.q = []; }
}
