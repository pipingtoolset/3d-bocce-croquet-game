// Nine-wicket croquet in 3D on a graded lawn, for up to eight balls: each player on their own phone, or sharing one.
// The rules live in rules.js, the course and ball physics in course.js, and placing and launching the balls in shots.js;
// this file draws the lawn, takes the shot from the player's finger, and walks the turn through wickets, hits on other
// balls, the choice after a hit, and the stakes.
import { THREE, mat, mesh, grassTexture } from '../../lib/stage.js';
import { Figure } from '../../lib/figure.js';
import { drawFace, preloadFaces, artOf } from '../../lib/portraits.js';
import { roundSummary, sideColor } from './summary.js';
import { ftIn, mph } from '../../lib/units.js';
import { rollout } from '../common/world.js';
import { AimLine, ballMesh, malletMesh, tintMallet, V3, clamp, lerp, ease, heading, headingOf, Clock, label } from '../common/kit.js';
import * as rules from './rules.js';
import * as shots from './shots.js';
import { botMove } from './bot.js';
import { createCoach } from './coach.js';
import { LAWN, R, MASS, WICKET, WICKETS, STAKES, STAKE_R, SEQ, START, COLORS, heightOn, surfaceOf, makeWorld as makeCourseWorld, speedFor, reach as courseReach, curbed, previewPath } from './course.js';
import * as backYard from './scene.js';
import * as turfYard from './scene-turf.js';
import { cleanCourt, courtOf } from '../common/courts.js';

// the stroke: how the striker stands and swings (stance.js). Brad swings between his legs; everyone else putts side-on.
import { topDeg, poseStriker } from './stance.js';
import { poseShoe, poseSpectator } from '../common/react.js';
const rad = d => d * Math.PI / 180;

/**
 * players: one { name, look } for every ball, in seat order (1 to 8).
 * net: null to play on this device, or { mine: [seat, ...], send(event) } when the other players are on their own phones.
 * mode: 'teams' (partners set at the far stake) or 'race' (every player for themselves).
 * bots: the seats a bot plays. Their turns are played on one phone, the one holding the lowest seat that is not a bot, and
 * reach the others as moves like anyone's. rng: where a bot's swing error comes from (numbers in [0, 1)).
 * memory: where the first-game guide (coach.js) remembers which tips this phone has seen. Left out: the browser's own
 * storage. null: no guide. It only changes what the hint line and the pop card say, never the match.
 * On one phone shared by people: handoff (true) stops when the phone changes hands until the next player taps Ready
 * (hud.handoff), and the round card waits for Continue. onSave(snapshot) is told the match after every shot is scored and
 * resume (such a snapshot) carries a saved match on from there (lib/localmatch.js). Neither is used online.
 */
export function createCroquet({ stage, hud, players, onExit, net = null, court: courtId = '', mode = 'race', bots = [], rng = Math.random, memory = undefined, onResult = null, mallet: ownMallet = null, handoff = false, onSave = null, resume: saved = null }) {
  // the court: its surface sets the ball physics and the grade (course.js) and its yard the scene
  const court = cleanCourt('croquet', courtId), place = courtOf('croquet', court), turf = court === 'turf';
  const { buildYard, MOOD, CAMERA_BOX, CANOPY = null, LAWN_LOOK = {}, LOOK_UP = 0 } = /** @type {any} */ (turf ? turfYard : backYard);
  const looks = players.map(p => p.look);
  const makeWorld = () => makeCourseWorld(court), reach = p => courseReach(p, court), height = heightOn(court), surface = surfaceOf(court);
  const teamGame = mode === 'teams';
  const curb = curbed(court);   // the beach club: a concrete curb round the lawn, so a ball banks back instead of going out
  /** A straight line of length len that folds back off the curb (the aim line before the power is set). */
  function folded(x, z, ux, uz, len) {
    const pts = [{ x, z }], lim = { x: LAWN.half - R, z0: R, z1: LAWN.len - R };
    for (let k = 0; k < 3 && len > 1e-6; k++) {
      const tx = ux > 0 ? (lim.x - x) / ux : ux < 0 ? (-lim.x - x) / ux : Infinity, tz = uz > 0 ? (lim.z1 - z) / uz : uz < 0 ? (lim.z0 - z) / uz : Infinity;
      const t = Math.max(0, Math.min(len, tx, tz)); x += ux * t; z += uz * t; len -= t; pts.push({ x, z });
      if (t === tx) ux = -ux; if (t === tz) uz = -uz;
    }
    return pts;
  }
  const newGame = () => rules.newMatch({ names: players.map(p => p.name), count: players.length, mode });
  // how the lawn itself is drawn: grass colours, how far the skirt runs out and how far it drops to meet the yard
  const look = { a: '#6aa946', b: '#5e9c3d', stripes: 10, noise: 0.05, repeat: [4, 7], skirt: 5, drop: -0.35, rough: 0.95, line: 0xf6f6ee, ...LAWN_LOOK };
  // how the grade is drawn on a graded lawn (readGrade): a line every inch of height, full tint at 6 in up or down
  const GRADE = { step: 0.0254, full: 0.15, tint: 0.16, line: 0.42 };
  const S = stage.scene, clock = new Clock(), root = new THREE.Group(); S.add(root);
  let s = newGame();
  /** @type {any[]} */ const queue = [];
  let stance = { x: START.x, z: START.z }, step = 'aim', shot = null, playing = null;
  let world = makeWorld();
  let phase = 'idle';          // aim | swing | roll | pause | choose | wait | bot | summary | mishap | over
  // step, while aiming: place (moving the ball round the one it hit, a mallet head away) | aim | power.
  // want is the line the player asks for; aim is the line the shot is on (a send steps round anything in the way of the ball).
  // placing: { ball, side } while the striker's ball is being set a mallet head from the ball it hit. follow: the ball the camera rolls with.
  // spin: side spin from a power pull that leans off the line of aim (shots.spinFor), -1..1, positive curls left
  let aim = 0, want = 0, pull = 0, spin = 0, anim = null, camMode = 'behind', disposed = false, placing = null, rollT = 0, struck = 0, follow = 0;
  // the first-game guide, and the wicket this phone's player has just run (which turn, whose): the next aim step may say what it earned
  const coach = createCoach(memory === undefined ? { hud } : { hud, storage: memory });
  let earned = null;
  let mish = null, bumped = false, told = '';   // Brad's mishap while it plays; the win's video has been shown this match
  const hAt = (x, z) => height(x, z).h;
  /**
   * Coop's backyard is graded, and a flat-lit lawn hides it. Draw the grade on the grass as a greenkeeper's plan does: a
   * fine line every inch of height (pale on the rises, dark in the hollows), with the high ground a little lighter and the
   * low a little darker. Rings close together are steep; a ball bends away from pale rings and into dark ones. Looks only:
   * the lines are worked out on the graphics card from the height of the lawn the ball really rolls on.
   * @param {any} m the lawn's material
   */
  function readGrade(m) {
    m.extensions = { derivatives: true };   // the lines are kept a pixel or two wide at any distance
    m.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLawn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLawn = position;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLawn;').replace('#include <map_fragment>', `#include <map_fragment>
        {
          float inside = step(abs(vLawn.x), ${LAWN.half.toFixed(4)}) * step(0.0, vLawn.z) * step(vLawn.z, ${LAWN.len.toFixed(4)});
          float up = clamp(vLawn.y / ${GRADE.full.toFixed(4)}, -1.0, 1.0);
          diffuseColor.rgb *= 1.0 + ${GRADE.tint.toFixed(3)} * up * inside;
          float c = vLawn.y / ${GRADE.step.toFixed(5)}, w = fwidth(c);
          float ring = (1.0 - smoothstep(0.0, 1.5, abs(fract(c - 0.5) - 0.5) / max(w, 1e-5))) * (1.0 - smoothstep(0.25, 0.6, w)) * inside;
          diffuseColor.rgb = mix(diffuseColor.rgb, vLawn.y >= 0.0 ? vec3(0.86, 0.96, 0.55) : vec3(0.07, 0.2, 0.08), ring * ${GRADE.line.toFixed(3)});
        }`);
    };
  }

  // ---- the lawn ----
  stage.controls.enabled = false;
  // the yard round the lawn (scene.js: Coop's backyard on a summer afternoon; scene-turf.js: the beach club at night)
  stage.setMood(MOOD);
  const yard = buildYard(); root.add(yard.group);
  { // the graded lawn, with a skirt that runs out to the yard so the grade reads against the horizon
    const M = look.skirt, w = LAWN.half * 2 + M * 2, l = LAWN.len + M * 2, g = new THREE.PlaneGeometry(w, l, 96, 160); g.rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i) + LAWN.len / 2, ex = Math.max(0, Math.abs(x) - LAWN.half), ez = Math.max(0, -z, z - LAWN.len), out = clamp(Math.hypot(ex, ez) / M, 0, 1);
      p.setXYZ(i, x, lerp(hAt(clamp(x, -LAWN.half, LAWN.half), clamp(z, 0, LAWN.len)), look.drop, ease(out)), z);
    }
    g.computeVertexNormals();
    const t = grassTexture(look.a, look.b, look.stripes, look.noise); t.repeat.set(look.repeat[0], look.repeat[1]);
    const grass = new THREE.MeshStandardMaterial({ map: t, roughness: look.rough });
    if (!turf) readGrade(grass);
    const lawn = mesh(g, grass, { cast: false, receive: true }); root.add(lawn);
    // boundary string
    const pts = []; const edge = (x0, z0, x1, z1) => { for (let i = 0; i <= 40; i++) { const x = lerp(x0, x1, i / 40), z = lerp(z0, z1, i / 40); pts.push(V3(x, hAt(x, z) + 0.02, z)); } };
    edge(-LAWN.half, 0, LAWN.half, 0); edge(LAWN.half, 0, LAWN.half, LAWN.len); edge(LAWN.half, LAWN.len, -LAWN.half, LAWN.len); edge(-LAWN.half, LAWN.len, -LAWN.half, 0);
    root.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: look.line })));
  }
  const wire = mat(0xf4f3ef, { rough: 0.4, metal: 0.2 });
  for (const w of WICKETS) {
    const g = new THREE.Group(), y = hAt(w.x, w.z), half = WICKET.width / 2, leg = WICKET.height - half;
    for (const sx of [-1, 1]) { const c = mesh(new THREE.CylinderGeometry(WICKET.wire, WICKET.wire, leg + 0.08, 8), wire); c.position.set(sx * half, leg / 2 - 0.04, 0); g.add(c); }
    const arch = mesh(new THREE.TorusGeometry(half, WICKET.wire, 8, 20, Math.PI), wire); arch.position.y = leg; g.add(arch);
    g.position.set(w.x, y, w.z); root.add(g);
  }
  for (const id of ['start', 'turn']) {
    const st = STAKES[id], y = hAt(st.x, st.z), g = new THREE.Group();
    const post = mesh(new THREE.CylinderGeometry(STAKE_R, STAKE_R, 0.46, 12), mat(0xf2ead8, { rough: 0.6 })); post.position.y = 0.23; g.add(post);
    COLORS.slice(0, players.length).forEach((c, i) => { const band = mesh(new THREE.CylinderGeometry(STAKE_R + 0.002, STAKE_R + 0.002, 0.045, 12), mat(c.hex, { rough: 0.5 })); band.position.y = 0.42 - i * 0.05; g.add(band); });
    g.position.set(st.x, y, st.z); root.add(g);
  }
  // the next target: a ring on the turf, an arrow showing which way to run it, and its number
  const mark = new THREE.Group(); root.add(mark);
  const ringM = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.25, 32).rotateX(-Math.PI / 2), ringM); mark.add(ring);
  const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.2, 3).rotateX(Math.PI / 2), ringM); mark.add(arrow);
  const num = label('1', { size: 0.22 }); mark.add(num);

  const aimLine = new AimLine(root, 30);
  // what Cooper's dogs left on the lawn: three soft brown lumps, only there while Brad finds it
  const poop = new THREE.Group(); poop.visible = false; root.add(poop);
  { const m = mat(0x5a3a1c, { rough: 0.35 }); [[0.032, 0.022, 0], [0.024, 0.048, 0.004], [0.015, 0.068, 0.002]].forEach(([r, y, z]) => { const o = mesh(new THREE.SphereGeometry(r, 14, 10), m); o.scale.y = 0.8; o.position.set(0, y - r * 0.4, z); poop.add(o); }); }
  // one figure for each look in the game, built the first time that look plays: only the striker is ever on the lawn
  /** @type {Map<string, Figure>} */ const figs = new Map();
  function figOf(id = s.turn) {
    const key = players[id].look || '';
    let f = figs.get(key);
    if (!f) { f = new Figure({ look: players[id].look }); f.root.visible = false; root.add(f.root); figs.set(key, f); }
    return f;
  }
  const facesReady = preloadFaces(players.map(p => artOf(p.look, 'croquet')));   // the faces on the round map's pins
  const mallet = malletMesh(); mallet.visible = false; root.add(mallet);
  /** @type {(THREE.Mesh|null)[]} */ const meshes = players.map(() => null);
  const body = id => world.get(id);
  // who plays each ball: a person on this phone, a person on another phone, or a bot
  const botSeats = new Set(bots.filter(i => Number.isInteger(i) && i >= 0 && i < players.length));
  const isBot = id => botSeats.has(id);
  /** The seat whose phone plays the bots' turns: the lowest seat that is not a bot (null when every seat is a bot). */
  const driverSeat = () => { for (let i = 0; i < players.length; i++) if (!isBot(i)) return i; return null; };
  const drivesBots = () => !net || net.mine.includes(driverSeat());
  /** A player's name as shown: a bot's says so. */
  const shown = id => { const n = s.players[id].name; return isBot(id) && !n.endsWith(' (bot)') ? `${n} (bot)` : n; };
  const mine = (id = s.turn) => !isBot(id) && (!net || net.mine.includes(id));
  function syncMeshes() { for (const b of world.balls) { const m = meshes[b.id]; if (m) m.position.set(b.x, hAt(b.x, b.z) + b.r, b.z); } }
  function targetPoint(id = s.turn) {
    const t = rules.target(s, id); if (!t) return null;
    if (t.type === 'stake') return { x: STAKES[t.post].x, z: STAKES[t.post].z, dir: 0 };
    const w = WICKETS.find(q => q.id === t.gate); return { x: w.x, z: w.z, dir: t.dir };
  }
  const wicketNo = i => (i < 7 ? i + 1 : i);   // 1 to 7 going out, 8 to 14 coming home
  /** Every number a wicket is run as (w1 is 1 and 14, w3 only 3), for the round map. */
  const VISITS = {}; SEQ.forEach((t, i) => { if (t.type === 'wicket') (VISITS[t.gate] = VISITS[t.gate] || []).push(wicketNo(i)); });
  function placeMark() {
    const p = targetPoint(); mark.visible = !!p && phase !== 'over'; if (!p) return;
    const y = hAt(p.x, p.z); ringM.color.set(COLORS[s.turn].name === 'Black' ? '#ffffff' : COLORS[s.turn].hex);   // a black ring would not show on the grass
    ring.position.set(p.x, y + 0.015, p.z);
    arrow.visible = p.dir !== 0; arrow.position.set(p.x, y + 0.03, p.z - p.dir * 0.42); arrow.rotation.y = p.dir > 0 ? 0 : Math.PI;
    num.position.set(p.x, y + (p.dir === 0 ? 0.66 : 0.52), p.z);
    num.userData.set(p.dir === 0 ? '★' : wicketNo(s.players[s.turn].next), COLORS[s.turn].hex, COLORS[s.turn].ink);
  }

  // ---- camera: on the line of aim, with the point being aimed at in the centre of the screen ----
  const turnTo = (a, b) => ((a - b + 540) % 360) - 180;   // signed degrees from b to a
  /** How far ahead the view centres: the next target when the aim is on it (or near it), otherwise a few paces. */
  function aimDist() {
    const b = body(s.turn), p = targetPoint(); if (!b || !p) return 4;
    const d = Math.hypot(p.x - b.x, p.z - b.z);
    return Math.abs(turnTo(aim, headingOf(p.x - b.x, p.z - b.z))) < 14 ? clamp(d, 1.2, 16) : clamp(d, 3, 6);
  }
  function cameraFor(b, a, d = 3) {
    const u = heading(a), k = stage.camera.aspect < 0.8 ? 1.12 : 1, y = hAt(b.x, b.z), high = camMode === 'high';
    const back = (high ? 2.5 + 0.5 * d : 3.4 + 0.75 * d) * k, up = (high ? 7 + 0.55 * d : 2.0 + 0.2 * d) * k;
    const tx = clamp(b.x + u.x * d, -LAWN.half - 2, LAWN.half + 2), tz = clamp(b.z + u.z * d, -2, LAWN.len + 2);
    // never through the fence or into a house: the camera stays inside the yard
    const cx = clamp(b.x - u.x * back, CAMERA_BOX.x0, CAMERA_BOX.x1); let cz = clamp(b.z - u.z * back, CAMERA_BOX.z0, CAMERA_BOX.z1);
    if (CANOPY && cx > CANOPY.x && cz < CANOPY.z) cz = CANOPY.z;
    // LOOK_UP (a yard may set it) lifts the low view's aim point so the sky and the yard beyond the lawn are in the picture
    return { pos: V3(cx, y + up, cz), tgt: V3(tx, hAt(clamp(tx, -LAWN.half, LAWN.half), clamp(tz, 0, LAWN.len)) + 0.1 + (high ? 0 : LOOK_UP), tz) };
  }
  const glide = (c, dur = 0.8) => stage.goTo({ pos: c.pos.toArray(), target: c.tgt.toArray() }, { dur });

  // ---- the striker: stands where the ball lay when the stroke was set up, and stays there ----
  function pose(th, a) {   // the striker's own look sets the stance, so a friend's shot replayed here shows their stance
    poseStriker(figOf(), mallet, { x: stance.x, z: stance.z, aim: a, th, amp: pull, h: hAt });
  }
  function showStriker(on = true) {
    const me = on ? figOf() : null;
    for (const f of figs.values()) f.root.visible = f === me;
    if (me) { me.setGrip('L', 0.9); me.setGrip('R', 0.9); }
    mallet.visible = on;
    // looks only, on this phone only: this phone's player swings the mallet they coloured (ownMallet: { seats, shaft, bands })
    if (me && ownMallet) tintMallet(mallet, ownMallet.seats.includes(s.turn) && !isBot(s.turn) ? ownMallet : null);
  }
  /** While aiming, the striker is drawn see-through so the ball, the line and the wicket stay in view. */
  const solid = new Map();
  function ghost(on) {
    for (const [m, v] of solid) { m.transparent = v[0]; m.opacity = v[1]; m.depthWrite = v[2]; m.needsUpdate = true; }
    solid.clear(); if (!on) return;
    for (const o of [figOf().root, mallet]) o.traverse(n => {
      const m = /** @type {any} */ (n).material; if (!m || Array.isArray(m) || solid.has(m)) return;
      solid.set(m, [m.transparent, m.opacity, m.depthWrite]); m.transparent = true; m.opacity = 0.28; m.depthWrite = false; m.needsUpdate = true;
    });
  }

  // ---- HUD ----
  const P = (id = s.turn) => s.players[id];
  const colour = id => COLORS[id].name;
  const ordinal = n => `${n}${['th', 'st', 'nd', 'rd'][n < 4 ? n : 0]}`;   // 1st to 8th
  /**
   * The score chips. Teams: the pairs that are certain first, each joined; then the balls that have reached the far stake
   * and wait for a partner, in the order they got there; then the rest. With more than four balls there is no room for names.
   */
  function chips() {
    const small = players.length > 4;
    const chip = (p, more = {}) => ({ name: small ? '' : shown(p.id), color: COLORS[p.id].hex, value: rules.wicketsRun(p), ...more });
    if (!teamGame) return s.players.map(p => chip(p, { sub: p.finished ? 'home' : '' }));
    const pairs = rules.teams(s), paired = pairs.flat(), rest = s.players.filter(p => !paired.includes(p.id));
    return [...pairs.flatMap((pair, k) => pair.map(id => chip(P(id), { pair: k, tag: P(id).finished ? 'out' : '' }))),
      ...rest.filter(p => p.rank !== null).sort((a, b) => a.rank - b.rank).map(p => chip(p, { tag: p.finished ? 'out' : ordinal(p.rank + 1) })),
      ...rest.filter(p => p.rank === null).map(p => chip(p))];
  }
  const sideLabel = id => rules.sideName(s, rules.sideOf(s, id));   // doubles: "Blue & Black"
  function paint() {
    // doubles: the two sides, each with its two balls' wickets together; otherwise a chip for every ball
    if (s.doubles) hud.score(rules.SIDES.map((ids, side) => { const home = ids.filter(id => P(id).finished).length;
      return { name: rules.sideName(s, side), color: sideColor(ids), value: ids.reduce((a, id) => a + rules.wicketsRun(P(id)), 0), sub: home ? `${home} home` : '' }; }), 'Wickets run by each side · a side wins when both its balls are home');
    else hud.score(chips(), teamGame ? 'Wickets run · both partners must hit the home stake to win' : 'Wickets run · 14 and both stakes to win');
    if (phase !== 'over') {
      const hit = s.hit.map(i => shown(i)).join(', '), mate = rules.partnerOf(s, s.turn);
      const team = s.doubles ? ` · ${sideLabel(s.turn)}` : !teamGame ? '' : mate !== null ? ` · partner: ${colour(mate)}` : ' · partners set at the far stake';
      hud.turn({ name: mine() && net ? `${shown(s.turn)} (you)` : shown(s.turn), color: COLORS[s.turn].hex, detail: `${rules.targetName(s)} · ${s.strokes} shot${s.strokes === 1 ? '' : 's'}${team}${hit ? ` · already hit: ${hit}` : ''}` });
    }
    hud.stats([{ title: 'Players', rows: s.players.map(p => {
      const mate = rules.partnerOf(s, p.id);
      return { name: shown(p.id), color: COLORS[p.id].hex, cells: [s.doubles ? `${colour(p.id)}, ${sideLabel(p.id)}` : colour(p.id), p.finished ? (teamGame ? 'Out' : s.doubles ? 'Home' : 'Finished') : `Next: ${rules.targetName(s, p.id)}`, `${rules.wicketsRun(p)} of 14`,
        teamGame && p.rank !== null ? `${ordinal(p.rank + 1)} at the far stake` : '', mate !== null && !s.doubles ? `Partner: ${colour(mate)}` : ''] };   // (doubles names the side in the first cell)
    }) }]);
    hud.map(drawMap);
  }
  /** The compass (which way the shot points, and how far off the next target) above a plan of the lawn. */
  function drawMap(g, w, h) {
    g.clearRect(0, 0, w, h);
    const b = body(s.turn), tp = targetPoint(), live = phase === 'aim' || phase === 'wait' || phase === 'choose' || phase === 'bot';
    // compass: up is toward the far stake
    const cr = Math.min(30, w / 2 - 14), cx = w / 2, cy = cr + 8;
    g.lineWidth = 1.5; g.strokeStyle = 'rgba(255,255,255,.75)'; g.beginPath(); g.arc(cx, cy, cr, 0, 7); g.stroke();
    g.fillStyle = '#ffffff'; g.font = '700 10px Archivo, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('N', cx, cy - cr + 8);
    for (let i = 1; i < 4; i++) { const a = i * Math.PI / 2; g.beginPath(); g.moveTo(cx + Math.sin(a) * cr, cy - Math.cos(a) * cr); g.lineTo(cx + Math.sin(a) * (cr - 5), cy - Math.cos(a) * (cr - 5)); g.stroke(); }
    let note = '';
    if (b && live) {
      const dirTo = a => [-Math.sin(rad(a)), -Math.cos(rad(a))];   // the plan is drawn as seen from the start: +x to the left
      if (tp) { const tb = headingOf(tp.x - b.x, tp.z - b.z), [tx, ty] = dirTo(tb); g.fillStyle = '#ffe14a'; g.beginPath(); g.arc(cx + tx * (cr - 1), cy + ty * (cr - 1), 4.5, 0, 7); g.fill();
        const off = turnTo(aim, tb); note = Math.abs(off) < 0.75 ? 'On target' : `${Math.abs(off).toFixed(0)}° ${off > 0 ? 'left' : 'right'}`; }
      const [nx, ny] = dirTo(aim); g.strokeStyle = '#ffffff'; g.lineWidth = 3; g.lineCap = 'round'; g.beginPath(); g.moveTo(cx - nx * 6, cy - ny * 6); g.lineTo(cx + nx * (cr - 7), cy + ny * (cr - 7)); g.stroke();
      g.fillStyle = '#ffffff'; g.beginPath(); g.arc(cx, cy, 2.5, 0, 7); g.fill();
    }
    g.fillStyle = note === 'On target' ? '#ffe14a' : '#ffffff'; g.font = '700 11px Archivo, sans-serif'; g.fillText(note, cx, cy + cr + 11);
    // plan of the lawn
    const top = cy + cr + 24;
    if (h < top + 90) return;   // too short for the plan (a phone on its side): the compass alone
    drawPlan(g, 0, top, w, h - top, false);
  }
  /**
   * The plan of the lawn in the box (x0, y0, w, h), as seen from the start: the far stake at the top and +x to the left.
   * Small (the corner map): the striker's wickets numbered in the order they still have to be run, the target ringed, the aim.
   * Big (the round summary): every ball with its player's face on a pin, a tag with their next target and a dashed line to it,
   * and every wicket with all its numbers. A wide box lays the lawn on its side, the far stake to the right.
   */
  function drawPlan(g, x0, y0, w, h, big = false) {
    const across = LAWN.half * 2, flat = big && w > h * 1.15;
    const fr = big ? 15 : 0, mTop = big ? fr * 2 + 26 : 0, mBot = big ? 12 : 7, mx = big ? 14 : 7;   // big: room above the lawn for the pins
    const k = flat ? Math.min((w - mx * 2) / LAWN.len, (h - mTop - mBot) / across) : Math.min((w - mx * 2) / across, (h - mTop - mBot) / LAWN.len);
    const lw = (flat ? LAWN.len : across) * k, lh = (flat ? across : LAWN.len) * k;
    const left = x0 + (w - lw) / 2, top = big ? y0 + mTop + (h - mTop - mBot - lh) / 2 : y0;
    /** Lawn metres to the canvas. */
    const at = (x, z) => (flat ? [left + z * k, top + (LAWN.half - x) * k] : [left + (LAWN.half - x) * k, top + (LAWN.len - z) * k]);
    g.fillStyle = turf ? '#2a9a3a' : '#2f7a35'; g.fillRect(left, top, lw, lh);
    if (big) { g.fillStyle = 'rgba(255,255,255,.045)'; for (let i = 0; i < 10; i += 2) { if (flat) g.fillRect(left + lw * i / 10, top, lw / 10, lh); else g.fillRect(left, top + lh * i / 10, lw, lh / 10); } }   // mown stripes
    g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 1; g.strokeRect(left, top, lw, lh);
    const b = body(s.turn), tp = big ? null : targetPoint();
    // each wicket carries the number of this player's next visit to it (big: all its numbers); the one to run now is ringed
    const me = P(), visit = {};
    if (!big) for (let i = SEQ.length - 1; i >= me.next; i--) if (SEQ[i].type === 'wicket') visit[SEQ[i].gate] = i;
    g.font = big ? '800 11px Archivo, sans-serif' : '700 9px Archivo, sans-serif'; g.lineCap = 'butt'; g.lineJoin = 'round';
    for (const wk of WICKETS) {
      const hw = Math.max(5, 0.42 * k) / k, now = tp && tp.dir !== 0 && wk.x === tp.x && wk.z === tp.z, todo = big || visit[wk.id] != null;
      const [ax, ay] = at(wk.x - hw, wk.z), [bx, by] = at(wk.x + hw, wk.z);
      g.strokeStyle = now ? '#ffe14a' : todo ? '#ffffff' : 'rgba(255,255,255,.4)'; g.lineWidth = now || big ? 4 : 3; g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();
      if (!todo) continue;
      const out = wk.x > 0.5 ? 1 : -1, [tx, ty] = at(wk.x + out * (hw + 3 / k), wk.z), text = big ? VISITS[wk.id].join(' · ') : String(wicketNo(visit[wk.id]));
      g.textAlign = flat ? 'center' : out > 0 ? 'right' : 'left'; g.textBaseline = flat ? (out > 0 ? 'bottom' : 'top') : 'middle';
      g.fillStyle = now ? '#ffe14a' : big ? '#ffffff' : 'rgba(255,255,255,.85)';
      // on its side the wickets on the centre line stand close together: their numbers go one above the other
      const lines = flat ? VISITS[wk.id].map(String) : [text], step = 12 * (out > 0 ? -1 : 1);
      (out > 0 ? lines.slice().reverse() : lines).forEach((l, i) => {
        if (big) { g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 3; g.strokeText(l, tx, ty + i * step); }
        g.fillText(l, tx, ty + i * step);
      });
    }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const id of ['start', 'turn']) { const [x, z] = at(STAKES[id].x, STAKES[id].z), now = tp && tp.dir === 0 && tp.z === STAKES[id].z;
      g.fillStyle = now ? '#ffe14a' : '#f2ead8'; g.strokeStyle = '#b3261e'; g.lineWidth = 2; g.beginPath(); g.arc(x, z, big ? 6 : now ? 5 : 4, 0, 7); g.fill(); g.stroke(); }
    if (big) return drawPins(g, x0, y0, w, h, at, k);
    if (tp) { const [x, z] = at(tp.x, tp.z); g.strokeStyle = '#ffe14a'; g.lineWidth = 1.5; g.beginPath(); g.arc(x, z, 9, 0, 7); g.stroke(); }
    if (b && phase === 'aim') { const u = heading(aim), l = shotLine(), len = step === 'power' && pull > 0 ? l.far(pull) : Math.max(2, aimDist()); g.strokeStyle = '#ffffff'; g.lineWidth = 1.5; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(...at(l.from.x, l.from.z)); g.lineTo(...at(l.from.x + u.x * len, l.from.z + u.z * len)); g.stroke(); g.setLineDash([]); }
    for (const o of world.balls) { const cur = o.id === s.turn, [x, z] = at(o.x, o.z); g.fillStyle = COLORS[o.id].hex; g.strokeStyle = '#ffffff'; g.lineWidth = cur ? 2 : 1; g.beginPath(); g.arc(x, z, cur ? 5 : 4, 0, 7); g.fill(); g.stroke(); }
  }
  /** The round map's balls: a dashed line to each one's next target, and a pin above it with the player's face and a tag. */
  function drawPins(g, x0, y0, w, h, at, k) {
    const dark = id => COLORS[id].hex === '#1b1b1f';
    for (const o of world.balls) {   // the lines first, under everything
      const t = targetPoint(o.id); if (!t || !s.players[o.id] || s.players[o.id].finished) continue;
      const [bx, by] = at(o.x, o.z), [tx, ty] = at(t.x, t.z);
      g.setLineDash([6, 5]); g.lineCap = 'round';
      g.strokeStyle = dark(o.id) ? 'rgba(255,255,255,.75)' : 'rgba(0,0,0,.55)'; g.lineWidth = 4.5; g.beginPath(); g.moveTo(bx, by); g.lineTo(tx, ty); g.stroke();
      g.strokeStyle = COLORS[o.id].hex; g.lineWidth = 2.5; g.beginPath(); g.moveTo(bx, by); g.lineTo(tx, ty); g.stroke();
      g.setLineDash([]); g.lineWidth = 2; g.beginPath(); g.arc(tx, ty, 7, 0, 7); g.stroke();
    }
    g.setLineDash([]);
    // pins and tags grow with the lawn, so a desktop-sized map does not carry phone-sized faces
    const fr = Math.max(13, Math.min(26, k * 0.6)), lift = fr * 2.2, pad = 3, font = `700 ${Math.round(Math.max(12, fr * 0.62))}px Archivo, sans-serif`; g.font = font;
    const pins = world.balls.filter(o => s.players[o.id]).map(o => {
      const p = s.players[o.id], [bx, by] = at(o.x, o.z), tag = `${p.name} · ${p.finished ? 'Home' : rules.targetName(s, o.id)}`, tw = g.measureText(tag).width + 14;
      const hx = clamp(bx, x0 + fr + 3, x0 + w - fr - 3), right = hx + fr + 6 + tw < x0 + w - 2;
      return { o, p, bx, by, hx, hy: by - lift, tag, tw, right };
    });
    // keep the pins and their tags apart: push overlapping ones up and down until they clear (a few rounds is plenty for four; eight take more)
    const box = q => [q.right ? q.hx - fr : q.hx - fr - 6 - q.tw, q.hy - fr, q.right ? q.hx + fr + 6 + q.tw : q.hx + fr, q.hy + fr];
    for (let n = 0; n < 60; n++) {
      let moved = false;
      for (let i = 0; i < pins.length; i++) for (let j = i + 1; j < pins.length; j++) {
        const a = box(pins[i]), c = box(pins[j]); if (a[2] + pad <= c[0] || c[2] + pad <= a[0] || a[3] + pad <= c[1] || c[3] + pad <= a[1]) continue;
        const [up, dn] = pins[i].hy <= pins[j].hy ? [pins[i], pins[j]] : [pins[j], pins[i]], need = (up.hy + fr * 2 + pad - dn.hy) / 2 + 0.5;
        up.hy -= need; dn.hy += need; moved = true;
      }
      for (const q of pins) q.hy = clamp(q.hy, y0 + fr + 3, y0 + h - fr - 3);
      if (!moved) break;
    }
    pins.sort((a, c) => a.hy - c.hy);
    for (const q of pins) {
      const id = q.o.id, col = COLORS[id].hex, ring = dark(id) ? '#ffffff' : col, next = id === s.turn;
      // the pin: a stem from the ball up to the face, the face ringed in the ball's colour
      g.lineCap = 'round'; g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 5; g.beginPath(); g.moveTo(q.bx, q.by); g.lineTo(q.hx, q.hy + fr); g.stroke();
      g.strokeStyle = ring; g.lineWidth = 2.5; g.beginPath(); g.moveTo(q.bx, q.by); g.lineTo(q.hx, q.hy + fr); g.stroke();
      g.fillStyle = col; g.strokeStyle = '#ffffff'; g.lineWidth = 1.5; g.beginPath(); g.arc(q.bx, q.by, 5, 0, 7); g.fill(); g.stroke();
      g.fillStyle = col; g.beginPath(); g.arc(q.hx, q.hy, fr + 3.5, 0, 7); g.fill();
      if (dark(id)) { g.strokeStyle = '#ffffff'; g.lineWidth = 1.5; g.stroke(); }
      drawFace(g, artOf(players[id].look, 'croquet'), q.p.name, q.hx, q.hy, fr, '#2f7a35');
      // the tag: name and next target; the player who plays next is outlined in gold
      const th = Math.round(fr * 1.16), tx = q.right ? q.hx + fr + 6 : q.hx - fr - 6 - q.tw, ty = q.hy - th / 2;
      g.fillStyle = 'rgba(16,14,13,.88)'; g.beginPath(); if (g.roundRect) g.roundRect(tx, ty, q.tw, th, 6); else g.rect(tx, ty, q.tw, th); g.fill();
      g.strokeStyle = next ? '#e9c46a' : ring; g.lineWidth = next ? 2 : 1.5; g.stroke();
      g.fillStyle = '#ffffff'; g.font = font; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(q.tag, tx + 7, ty + th / 2 + 0.5);
    }
  }
  function actions() {
    if (phase === 'choose') {
      hud.actions([{ label: 'Send, foot on', image: 'art/teach/foot-on.webp', primary: true, onClick: () => choose('foot') }, { label: 'Send, no foot', image: 'art/teach/no-foot.webp', onClick: () => choose('roll') },
        { label: 'Mallet head away', image: 'art/teach/mallet-head.webp', onClick: () => choose('mallet') }, { label: 'Play it here', image: 'art/teach/play-here.webp', onClick: () => choose('lie') }]); return;
    }
    if (phase !== 'aim') { hud.actions([]); return; }
    const turn = k => n => { const by = k * Math.min(3, 0.25 + n * 0.08); if (step === 'place' && placing) placing.side += by * 3; else want += by; replace(); refresh(true); };
    hud.actions(step === 'place'
      ? [{ label: '◀', hold: turn(1), aria: 'Move your ball left' }, { label: '▶', hold: turn(-1), aria: 'Move your ball right' },
        { label: 'Aim from here', primary: true, onClick: () => setStep('aim'), aria: 'Leave the ball here and aim' }]
      : step === 'aim'
      ? [{ label: '◀', hold: turn(1), aria: 'Turn left' }, { label: '▶', hold: turn(-1), aria: 'Turn right' },
        { label: 'Target', onClick: () => { autoAim(); replace(); refresh(true); }, aria: 'Aim at the next target' },
        { label: 'Set power', primary: true, onClick: () => setStep('power'), aria: 'Lock the aim and set the power' }]
      : [{ label: 'Back to aim', onClick: () => setStep('aim') },
        { label: camMode === 'behind' ? 'High view' : 'Low view', onClick: () => { camMode = camMode === 'behind' ? 'high' : 'behind'; refresh(true); actions(); }, aria: 'Change the view' }]);
  }

  // ---- a turn: aim first, then power ----
  /** The send being lined up, if the shot in hand is one: { kind: 'foot' | 'roll', ball }. */
  const sendOf = () => (s.send && body(s.send.ball) ? s.send : null);
  /** What the aim line shows: where it starts, and how far and how fast the ball it is drawn for goes at a pull. In a send that is the ball being sent. */
  function shotLine() {
    const send = sendOf();
    return send ? { from: body(send.ball), far: p => rollout(shots.sendSpeed(p, send.kind), surface), fast: p => shots.sendSpeed(p, send.kind) }
      : { from: body(s.turn), far: reach, fast: speedFor };
  }
  function autoAim() {
    const b = body(s.turn), p = targetPoint(); if (!p || !b) return;
    const from = sendOf() ? body(s.send.ball) : b;   // a send is lined up from the ball being sent
    want = aim = headingOf(p.x - from.x, p.z - from.z);
  }
  /**
   * Put the striker's ball where the shot in hand needs it, and settle the line of the shot. Placing: a mallet head from the
   * ball it hit, on the side asked for, looking at the next target. A send: against the ball being sent, behind it on the line
   * asked for (or the nearest line that is free). Otherwise the ball stays where it lies.
   */
  function replace() {
    const b = body(s.turn), send = sendOf();
    if (step === 'place' && placing && body(placing.ball)) {
      shots.placeMalletHead(world, b, body(placing.ball), placing.side);
      const p = targetPoint(); if (p) want = headingOf(p.x - b.x, p.z - b.z); aim = want;
    } else if (send) aim = shots.placeAgainst(world, b, body(send.ball), want);
    else aim = want;
    syncMeshes(); stance = { x: b.x, z: b.z };
  }
  function hintFor(to) {
    if (to === 'place') return `Drag left or right to move your ball round ${shown(placing.ball)}'s, a mallet head away`;
    if (to === 'power') return sendOf() ? 'Pull down for power and let go to strike' : 'Pull straight down for power and let go. Lean the pull off the line to curl it';
    const send = sendOf();
    if (send) return send.kind === 'foot' ? `Foot on your ball. Drag left or right to choose where ${shown(send.ball)} goes` : 'No foot: both balls roll. Drag left or right to choose the line';
    return 'Drag left or right to aim, then set the power';
  }
  function setStep(to) {
    if (phase !== 'aim') return;
    if (to !== 'place') placing = null;   // the ball stays where it was put
    step = to; pull = 0; spin = 0; actions();
    // a plain shot of this phone's own: the first time, the guide's words stand in for the usual hint (a send and the placing step keep theirs)
    const ran = !!earned && earned.by === s.turn && earned.turns === s.turns; if (to === 'aim') earned = null;
    if (to === 'place' || sendOf() || !mine()) hud.hint(hintFor(to));
    else coach.hint(to === 'power' ? 'power' : ran ? ['wicket', 'aim'] : 'aim', hintFor(to));
    refresh(true);
  }
  function refresh(moveCam = false) {
    if (phase !== 'aim') return;
    const b = body(s.turn), u = heading(aim), power = step === 'power', l = shotLine();
    pose(topDeg(power ? pull : 0), aim);
    if (curb) aimLine.path(power && pull > 0 ? previewPath(court, l.from.x, l.from.z, u.x, u.z, pull, l.fast(pull)).pts : folded(l.from.x, l.from.z, u.x, u.z, Math.max(2, aimDist())), hAt, power && pull > 0);
    else aimLine.set(l.from.x, l.from.z, u.x, u.z, power && pull > 0 ? Math.max(0.8, l.far(pull)) : Math.max(2, aimDist()), hAt, power && pull > 0);
    hud.power(power ? { value: pull, text: pull > 0 ? `${mph(l.fast(pull))} · about ${ftIn(l.far(pull))} on the level${curlText(spin)}` : 'Pull down to set the power' } : null);
    hud.map(drawMap);
    if (moveCam) glide(cameraFor(b, aim, aimDist()), 0.18);
    stage.shadowFocus(V3(b.x, hAt(b.x, b.z), b.z), 8); stage.invalidate();
  }
  /** How the spin on the shot in hand reads on the power bar: nothing for a straight pull. */
  const curlText = v => (!v ? '' : ` · ${Math.abs(v) < 0.4 ? 'a little ' : Math.abs(v) > 0.8 ? 'a big ' : ''}curl ${v > 0 ? 'left' : 'right'}`);
  function showBall(id) { if (!meshes[id]) { const m = ballMesh(R, COLORS[id].hex); root.add(m); meshes[id] = m; } syncMeshes(); }
  function hideBall(id) { if (meshes[id]) { root.remove(meshes[id]); meshes[id] = null; } }
  /** A ball comes into play in front of the start stake, beside any ball already lying there. */
  function enter(p) { shots.enter(s, world, p.id); showBall(p.id); }
  function addBall(id, x, z) {
    if (!body(id)) world.add(id, x, z, R, MASS); else { const b = body(id); b.x = x; b.z = z; }
    showBall(id);
  }
  /** The person the phone was last handed to (shared phone). -1 after a reload: whoever is up takes it with Ready. */
  let holder = saved ? -1 : null;
  /** A shared-phone match is saved after every scored shot (never mid-roll): a reload replays from the last lie. */
  const keep = () => { if (onSave && !net && !disposed) onSave(snap()); };
  /** Whatever comes next: the win, the choice after a hit, the next shot, or waiting for someone else's. */
  function proceed(first = true) {
    if (disposed) return;
    ghost(false); paint(); placeMark();
    if (s.phase === 'over') { phase = 'over'; showStriker(false); mark.visible = false; aimLine.hide(); hud.turn(null); hud.actions([]); hud.power(null); hud.hint('');
      // tell the shell who won, once a match (it keeps this phone's own record; nothing in the match depends on it)
      const key = `${s.turns}-${s.strokesPlayed}`;
      if (onResult && told !== key) { told = key; onResult({ game: 'croquet', mode: teamGame ? 'teams' : s.doubles ? 'doubles' : 'race', winners: [...s.winner], names: s.winner.map(id => shown(id)), wickets: s.players.map(p => rules.wicketsRun(p)), key }); }
      // the win: the stake-and-celebration clip first (once a match), then the banner
      if (!bumped && hud.bumper) { bumped = true; hud.bumper({ src: 'media/win-croquet.mp4', poster: 'media/win-croquet.jpg', label: 'Everyone celebrates the win', onDone: () => { if (!disposed && phase === 'over') proceed(first); } }); return; }
      const side = s.doubles && s.winSide != null ? rules.SIDES[s.winSide] : null;
      const lost = players.some((p, id) => mine(id)) && !s.winner.some(id => mine(id));   // nobody on this phone is among the winners: a handshake goes with the news
      hud.banner({ image: lost ? 'good-game' : '', title: side ? `${rules.sideName(s, s.winSide)} win!` : teamGame ? `${s.winner.map(id => COLORS[id].name).join(' and ')} win!` : `${shown(s.winner[0])} wins!`,
        lines: [side ? `${side.map(id => shown(id)).join(' and ')}: both balls home in ${s.turns} turns` : teamGame ? `Both hit the home stake in ${s.turns} turns.` : `All 14 wickets and both stakes in ${s.turns} turns`], actions: [{ label: 'Rematch', primary: true, onClick: () => { rematch(); if (net) net.send({ t: 'rematch' }); } }, { label: net ? 'Leave' : 'Change game', onClick: onExit }] }); pump(); return; }
    if (queue.length) return wait();   // shots from the room still to show
    const dog = rules.dogMess(s, looks, court);   // Brad, Coop's backyard, his 3rd or 13th turn: the turn is lost before a shot
    if (isBot(s.turn)) return !drivesBots() ? wait() : dog ? mishap(null) : botTurn();   // a bot: this phone plays its turn, or the phone that does will send it
    if (!mine()) return wait();   // someone else's turn, on their own phone
    // a phone shared by people: a new player takes it with Ready, so nobody plays someone else's ball
    if (handoff && hud.handoff && !net && holder !== null && holder !== s.turn) {
      phase = 'hand'; ghost(false); showStriker(false); aimLine.hide(); hud.power(null); hud.actions([]); hud.hint('');
      const t = P(), mate = rules.partnerOf(s, s.turn);
      hud.handoff({ name: shown(s.turn), look: players[s.turn].look, color: COLORS[s.turn].hex, line: [`${colour(s.turn)} ball`, s.phase === 'choose' ? `Hit ${shown(s.pending.ball)}: choose` : rules.targetName(s), mate !== null ? `partner ${colour(mate)}` : ''].filter(Boolean).join(' · '),
        onReady: () => { if (disposed || phase !== 'hand' || t !== P()) return; holder = s.turn; phase = 'pause'; proceed(first); } });
      return;
    }
    holder = s.turn;
    if (s.phase === 'choose') { phase = 'choose'; showStriker(false); aimLine.hide(); hud.power(null); actions();
      const hit = s.pending.ball, o = body(hit); coach.hint('hit', `You hit ${COLORS[hit].name} (${shown(hit)}).`);
      if (o) glide(cameraFor(o, aim, 3), 0.7);
      if (net) hud.attention('Your turn');
      return; }
    if (dog) return mishap(null);
    beginStroke(first);
  }

  // ---- Brad and Cooper's dogs (rules.dogMess): he looks at his shoe, hops off the lawn to clean it, and the turn is lost ----
  /** ev: the forfeit as the room sent it, being shown on this phone (null on the phone that plays the turn: his own, one shared by everyone, or the one playing the bots). */
  function mishap(ev) {
    phase = 'mishap'; anim = null; ghost(false); aimLine.hide(); hud.actions([]); hud.power(null); hud.hint('');
    const p = P(); if (!p.inPlay || !body(p.id)) enter(p);
    const b = body(s.turn), tp = targetPoint(), a = tp ? headingOf(tp.x - b.x, tp.z - b.z) : 0, u = heading(a);
    const left = { x: Math.cos(rad(a)), z: -Math.sin(rad(a)) };          // the figure's left on the lawn
    const at = { x: b.x - u.x * 0.42, z: b.z - u.z * 0.42 }, side = at.x >= 0 ? 1 : -1;
    const exit = { x: side * (LAWN.half + 1.8), z: clamp(at.z + 0.8, 0.5, LAWN.len - 0.5) };
    showStriker(false); figOf().root.visible = true;
    poop.position.set(at.x - left.x * 0.1 + u.x * 0.06, hAt(at.x, at.z), at.z - left.z * 0.1 + u.z * 0.06); poop.scale.set(1, 1, 1); poop.visible = true;
    // anyone else on this lawn stands off to the other side and enjoys it (there is one figure for each look, so each look watches once)
    const seen = new Set([players[s.turn].look || '']), fresh = i => { const k = players[i].look || ''; if (seen.has(k)) return false; seen.add(k); return true; };
    const kinds = ['laugh', 'point', 'facepalm'], watchers = players.map((q, i) => i).filter(i => i !== s.turn && !s.players[i].finished && fresh(i)).slice(0, 3).map((i, n) => {
      const x = clamp(at.x - side * (1.4 + 0.35 * n), -LAWN.half + 0.3, LAWN.half - 0.3), z = at.z + 1.1 + 0.75 * n - 0.6 * (n % 2);
      const f = figOf(i); f.root.visible = true; return { fig: f, place: { x, z, yaw: headingOf(at.x - x, at.z - z), ground: hAt(x, z) }, kind: kinds[n], k: n * 0.37 };
    });
    hud.pop({ icon: '\u{1F4A9}', image: 'art/screens/dogs.webp', title: `Watch your step, ${p.name}!`, line: 'Cooper\'s dogs left a surprise. Off to clean the shoe: this turn is lost.', seconds: 3.8 });
    const view = cameraFor(at, a + side * 40, 1.6); glide(view, 0.6);
    mish = { t: 0, ev, at, exit, a, watchers };
    stage.invalidate();
  }
  function mishapFrame(dt) {
    const m = mish, f = figOf(), T = (m.t += dt);
    if (T < 0.5) { poseSpectator(f, { x: m.at.x, z: m.at.z, yaw: m.a, ground: hAt(m.at.x, m.at.z) }, 'idle', 0, 0); poop.scale.y = 1 - 0.55 * ease(T / 0.5); }
    else if (T < 1.7) poseShoe(f, { x: m.at.x, z: m.at.z, yaw: m.a, ground: hAt(m.at.x, m.at.z) }, { disgust: ease(Math.min(1, (T - 0.5) / 0.35)) });
    else { const k = Math.min(1, (T - 1.7) / 2), x = lerp(m.at.x, m.exit.x, k), z = lerp(m.at.z, m.exit.z, k);
      poseShoe(f, { x, z, yaw: headingOf(m.exit.x - m.at.x, m.exit.z - m.at.z), ground: hAt(clamp(x, -LAWN.half, LAWN.half), z) }, { hop: (T - 1.7) * 2.4, disgust: 0.5 }); }
    for (const w of m.watchers) poseSpectator(w.fig, w.place, w.kind, T, w.k);
    stage.invalidate();
    if (T >= 3.9) finishMishap();
  }
  function finishMishap() {
    const m = mish; mish = null; poop.visible = false; showStriker(false);
    const was = roundOf(), by = s.turn, name = shown(by);
    const go = () => { if (queue.length) { phase = 'wait'; pump(); } else proceed(true); };
    if (m.ev) { applySnap(m.ev.after); hud.log(m.ev.line); }
    else {
      // The room played on while he hopped off (a move came in from another phone, or the player whose ball a bot was playing came back
      // to play it): the room's word stands, and this lost turn is dropped unsent, like a shot of this phone's that is taken back.
      if (net && queue.some(e => isMove(e) || e.t === 'rematch' || (e.t === 'back' && e.seat === by))) { phase = 'wait'; paint(); pump(); return; }
      rules.forfeitTurn(s);
      const line = `${name} stepped in what Cooper's dogs left and loses the turn`; hud.log(line);
      if (net) net.send({ t: 'forfeit', by, line, after: snap() }); else keep();
    }
    phase = 'pause'; paint(); placeMark();
    clock.after(0.4, () => (roundDone(was) ? roundEnd(go) : go()));
  }
  function wait() { // someone else's turn, on their own phone
    phase = 'wait'; anim = null; aimLine.hide(); hud.power(null); hud.actions([]);
    const p = P(); if (!p.inPlay) enter(p);
    const b = body(s.turn); stance = { x: b.x, z: b.z }; autoAim(); showStriker(); pose(0, aim);
    glide(cameraFor(b, aim, aimDist()), 0.9); paint(); placeMark();
    hud.hint(isBot(p.id) ? `${shown(p.id)} plays` : `Waiting for ${shown(p.id)} to play`); stage.invalidate();
    pump();
  }
  /** A bot's turn, played on this phone: it steps up, and after a moment takes its shot. No buttons, no aim line, no power bar. */
  let botJob = null;
  function botTurn() {
    phase = 'bot'; anim = null; aimLine.hide(); hud.power(null); hud.actions([]);
    const p = P(); if (!p.inPlay || !body(p.id)) enter(p);
    const b = body(s.turn); stance = { x: b.x, z: b.z }; autoAim(); showStriker(); pose(0, aim);
    glide(cameraFor(b, aim, aimDist()), 0.9); paint(); placeMark();
    hud.hint(`${shown(s.turn)} plays`); stage.invalidate();
    const job = botJob = clock.after(0.6, () => { if (job === botJob) botAct(); });
  }
  /** The bot makes its choice after a hit, if one is waiting, and swings. The shot then runs like anyone's and goes to the room the same way. */
  function botAct() {
    botJob = null;
    if (disposed || phase !== 'bot' || !isBot(s.turn) || s.phase === 'over') return;   // the room moved on first: nothing to play
    const id = s.turn; if (!P().inPlay || !body(id)) enter(P());
    const was = { x: body(id).x, z: body(id).z }, other = s.phase === 'choose' ? s.pending.ball : null;
    const move = botMove(s, world, court, rng);
    if (other !== null) hud.log(choiceLine(shown(id), shown(other), move.k || (Math.hypot(move.from.x - was.x, move.from.z - was.z) > 0.001 ? 'mallet' : 'lie')));
    syncMeshes(); stance = { x: move.from.x, z: move.from.z };
    swing(move); showStriker(); hud.hint(`${shown(id)} plays`);
    glide(cameraFor(body(id), aim, 4), 0.5);
  }
  /** A shot on this phone. fresh: start pointed at the next target (after a choice the line it set is kept). */
  function beginStroke(fresh = false) {
    if (disposed) return;
    const p = P(); if (!p.inPlay || !body(p.id)) enter(p);
    phase = 'aim'; step = placing ? 'place' : 'aim'; pull = 0; spin = 0; anim = null;
    if (fresh) autoAim();
    replace(); showStriker(); ghost(true); placeMark(); paint();
    glide(cameraFor(body(s.turn), aim, aimDist()), fresh ? 1.0 : 0.7);
    if (net) { hud.attention('Your turn'); if (fresh && hud.callout) hud.callout('your-turn'); }   // online, a new turn of this phone's own: the burst says so (looks only)
    setStep(step);
  }
  /** The player lets go: the move is the line, the pull, where the ball lies, and for a send its kind and the ball sent. */
  function release(power) {
    if (phase !== 'aim') return;
    if (step === 'place') setStep('aim');
    replace(); const b = body(s.turn), send = sendOf();
    swing({ by: s.turn, a: aim, p: clamp(power, 0.04, 1), from: { x: b.x, z: b.z }, ...(send ? { k: send.kind, o: send.ball } : spin ? { s: spin } : {}) });
  }
  /** Start the swing for a move: this phone's own, or one played elsewhere and shown here. */
  let undo = null;   // the lawn as it was before a shot played on this phone, kept until the shot has stopped
  function swing(move) {
    undo = net && !playing ? snap() : null;
    phase = 'swing'; aim = want = move.a; pull = move.p; ghost(false); aimLine.hide(); hud.power(null); hud.actions([]); hud.hint('');
    anim = { t: 0, move, hit: false };
  }
  /** The mallet meets the ball: the move is launched, the same way on every phone. */
  function strike(move) {
    shot = { t: 'stroke', by: move.by, a: move.a, p: move.p, from: { x: move.from.x, z: move.from.z }, ...(move.k ? { k: move.k, o: move.o } : move.s ? { s: move.s } : {}) };
    shots.launch(world, move); syncMeshes();
    follow = move.k ? move.o : move.by;   // in a send the camera goes with the ball that was sent
    phase = 'roll'; rollT = 0; struck = move.k ? shots.sendSpeed(move.p, move.k) : speedFor(move.p); placing = null;
  }
  function settled() {
    if (playing) { // someone else's stroke, shown here: take their result as it stands
      const ev = playing, was = roundOf(); playing = null; applySnap(ev.after); hud.log(ev.line); hud.toast(ev.toast); phase = 'pause';
      const go = () => { if (queue.length) { phase = 'wait'; pump(); } else proceed(true); };
      clock.after(0.9, () => (roundDone(was) ? roundEnd(go) : go())); return;
    }
    // The room played on while this shot was in the air (a bot's shot for someone who came back and has already played, or two phones out of step):
    // the room's lie stands. This shot is taken back and never sent, so it cannot wipe out the one that landed.
    if (undo && queue.some(e => isMove(e) || e.t === 'rematch')) { applySnap(undo); undo = null; phase = 'wait'; showStriker(false); pump(); return; }
    undo = null;
    const me = s.turn, name = shown(me), banks = world.events.filter(e => e.type === 'wall' && (e.ball === me || e.ball === follow)).length, was = roundOf();
    const before = P().next, turnsBefore = s.turns, pairsBefore = rules.teams(s).map(String);
    // the rules, then a ball that hit the home stake leaves the lawn and a ball off it comes back a mallet head inside
    const { result: r, removed, moved } = shots.finish(s, world), again = s.turns === turnsBefore;
    for (const id of removed) hideBall(id);
    syncMeshes();
    const bits = [], more = r.hit === null;   // after a hit the choice takes the place of any shots a wicket earned
    if (r.wickets) bits.push(r.wickets === 2 ? `Two wickets in one shot${more && !r.offEnds ? ': one more shot' : ''}` : `Through wicket ${wicketNo(before)}${more && !r.offEnds ? ': one more shot' : ''}`);
    for (const id of r.begun) bits.push(`${shown(id)} stopped in the wicket: not through until it rests clear`);
    if (r.early !== null) bits.push(`Hit ${shown(r.early)} before wicket 1: no extra shot`);
    if (r.spent !== null) bits.push(`Hit ${shown(r.spent)} again: already hit this turn, no extra shot`);
    if (r.stake === 'turn') bits.push(`Hit the far stake${teamGame ? ` ${ordinal(P(me).rank + 1)}` : ''}${more ? `: one more shot${r.atStake.includes(me) ? ', from beside it' : ''}` : ''}`);
    if (r.hit !== null) bits.push(s.phase === 'choose' ? `Hit ${shown(r.hit)}: send them, set up, or play it here` : `Hit ${shown(r.hit)}: one more shot`);
    for (const id of r.others) if (!r.out.includes(id)) bits.push(r.atStake.includes(id) ? `${shown(id)} was knocked into the far stake and is set beside it` : `${shown(id)} was knocked on to the next target`);
    for (const pair of rules.teams(s)) if (!pairsBefore.includes(String(pair))) bits.push(`${colour(pair[0])} and ${colour(pair[1])} are partners`);
    for (const id of r.out) bits.push(s.doubles ? (s.phase === 'over' ? `${shown(id)} hits the home stake` : `${shown(id)} is home and leaves the lawn`)
      : id === me ? (teamGame ? `${name} hit the home stake and is out` : `${name} hits the home stake`)
      : `${shown(id)} was knocked into the home stake${teamGame ? ' and is out' : ''}`);
    if (s.doubles && s.phase === 'over') bits.push(`${rules.sideName(s, s.winSide)} win`);
    if (moved.length) bits.push(`${moved.map(id => shown(id)).join(' and ')} went off the lawn and comes back in${r.offEnds ? ': turn over' : ''}`);
    if (banks && !r.wickets && r.hit === null && r.stake === null) bits.push(banks > 1 ? `Off the curb ${banks} times` : 'Banked off the curb');
    const line = `${name}: ${mph(struck)}${bits.length ? ' · ' + bits.join(' · ') : again ? ' · one shot left' : ' · turn over'}`;
    const toast = bits.length ? bits.join('. ') + '.' : (again ? `${name}: one shot left` : players.length === 1 ? 'Turn over. New turn: one shot' : `${shown(s.turn)} to play`);
    hud.log(line); hud.toast(toast);
    // a burst for a person's own shot, on the phone that played it (looks only): the one thing that matters most about the shot
    if (!isBot(me) && hud.callout) {
      const partnered = rules.teams(s).some(pair => pair.includes(me) && !pairsBefore.includes(String(pair)));
      const burst = r.out.includes(me) ? 'home-stake' : partnered ? 'partners' : r.stake === 'turn' ? 'far-stake' : r.wickets > 0 ? 'wicket' : r.hit !== null ? 'hit' : '';
      if (burst) hud.callout(burst);
    }
    if (net) net.send({ ...shot, line, toast, after: snap() }); else keep();
    phase = 'pause'; showStriker(false); paint(); placeMark();
    // the guide (presentation only, this phone's own player's shots only): a wicket run is spoken of at the next aim step; the
    // turn passing gets a card, when nobody on this phone is up next and neither the round card nor Brad's mishap is about to show
    earned = mine(me) && r.wickets > 0 && r.hit === null && again && s.phase === 'stroke' ? { by: me, turns: s.turns } : null;
    if (mine(me) && !again && s.phase === 'stroke' && !mine() && !roundDone(was) && !rules.dogMess(s, looks, court)) coach.pop('pass');
    clock.after(s.phase === 'stroke' ? (r.turnOver ? 1.4 : 0.8) : 0.5, () => (roundDone(was) ? roundEnd(() => proceed(true)) : proceed(true)));
  }
  // ---- the end of a round (every player has had a turn): the plan of the lawn, large, for 5 s ----
  const roundOf = () => s.round ?? 1;   // a snapshot from before rounds were counted has none: round 1
  /** Did the shot just settled finish a round? Only with company, and not when it won the match. */
  const roundDone = was => players.length >= 2 && s.phase !== 'over' && roundOf() > was;
  /**
   * The round card: the corner map grows to the middle with every ball's player on it. The next shot (ours, a bot's, or a replay
   * of one from the room, which waits in the queue: pump needs 'wait') only starts when it closes; then.
   */
  function roundEnd(then) {
    if (disposed) return;
    phase = 'summary'; anim = null; botJob = null; showStriker(false); mark.visible = false; aimLine.hide(); hud.actions([]); hud.power(null); hud.hint(''); stage.invalidate();
    const card = roundSummary(s, world.balls), label = `Map of the lawn: ${card.rows.map(r => `${r.name} ${r.value}`).join(', ')}`;
    // more than one person on this phone: the card waits for Continue, so everyone can read it before the phone moves on
    const people = players.filter((p, i) => !isBot(i)).length;
    const up = hud.summary({ ...card, canvas: { draw: (g, w, h) => drawPlan(g, 0, 0, w, h, true), label, fromMap: true }, seconds: 5, hold: !net && people > 1,
      onDone: () => { if (!disposed && phase === 'summary') { phase = 'pause'; then(); } } });
    if (!up) { phase = 'pause'; then(); return; }   // nothing on screen (someone left): carry on
    facesReady.then(() => up.redraw());
  }
  const choiceLine = (name, other, option) => (option === 'foot' ? `${name} sends ${other} away, foot on` : option === 'roll' ? `${name} sends ${other}, no foot`
    : option === 'mallet' ? `${name} sets up a mallet head from ${other}` : `${name} plays it from where it lies`);
  /** After a hit: 'foot' or 'roll' (send the other ball), 'mallet' (set up a mallet head from it) or 'lie' (play from where the ball stopped). */
  function choose(option) {
    if (phase !== 'choose' || !rules.OPTIONS.includes(option)) return;
    const ball = rules.chooseAfterHit(s, option), o = body(ball), mineT = targetPoint(), theirs = targetPoint(ball);
    hud.log(choiceLine(shown(s.turn), shown(ball), option));
    const to = (from, p) => headingOf(p.x - from.x, p.z - from.z);
    placing = null;
    // mallet head: start on the side of the next target. No foot: both balls start toward the striker's next target.
    // Foot on: an opponent starts pointed straight away from the target it wants, a partner straight at it.
    if (option === 'mallet') placing = { ball, side: mineT ? to(o, mineT) : aim };
    else if (option === 'roll') want = mineT ? to(o, mineT) : aim;
    else if (option === 'foot') want = !theirs ? aim : rules.partnerOf(s, s.turn) === ball ? to(o, theirs) : to(theirs, o);
    beginStroke(option === 'lie');
  }
  function rematch() {
    hud.banner(null); hud.summary(null); if (hud.bumper) hud.bumper(null); clock.clear(); queue.length = 0; playing = null; anim = null; botJob = null; for (const m of meshes) if (m) root.remove(m); meshes.fill(null);
    mish = null; poop.visible = false; bumped = false; told = ''; showStriker(false);
    world = makeWorld(); s = newGame(); placing = null; earned = null; want = aim = 0; keep(); hud.log('New match'); proceed(true);
  }

  // ---- playing with people on other phones: every shot travels as its aim, its power and the lie it left ----
  const snap = () => ({ s: JSON.parse(JSON.stringify(s)), balls: world.balls.map(b => ({ id: b.id, x: b.x, z: b.z })) });
  function applySnap(o) {
    s = JSON.parse(JSON.stringify(o.s)); world = makeWorld(); placing = null; earned = null;
    meshes.forEach((m, id) => { if (m && !o.balls.some(b => b.id === id)) hideBall(id); });
    for (const b of o.balls) addBall(b.id, b.x, b.z);
  }
  /** Shots arriving from the room. One at a time they are shown as they were played; a backlog is skipped to its last lie. */
  const playable = ev => ev.from && Number.isFinite(ev.from.x) && Number.isFinite(ev.from.z) && Number.isFinite(ev.a) && Number.isFinite(ev.p) && (!ev.k || !!body(ev.o));
  /** Someone walked out of an online match, or came back: a bot plays the ball of a seat with nobody in it. True when it changed who plays what. */
  const seatEvent = e => e.t === 'left' || e.t === 'back';
  /** A move: a shot, or a turn lost without one (Brad and Cooper's dogs). Each carries the lie it left. */
  const isMove = e => e.t === 'stroke' || e.t === 'forfeit';
  function seatChange(ev) {
    const id = ev.seat, away = ev.t === 'left';
    if (!Number.isInteger(id) || id < 0 || id >= players.length || away === botSeats.has(id)) return false;   // no such seat, or nothing new
    const name = s.players[id].name, line = away ? `${name} left. A bot is playing ${colour(id)} for now.` : `${name} is back on ${colour(id)}.`;
    if (away) botSeats.add(id); else botSeats.delete(id);
    hud.log(line); hud.toast(line); return true;
  }
  /** A match this phone took as won goes on, says the room (its winning shot never got there): the video and the result come down. */
  const liveAgain = () => { hud.banner(null); if (hud.bumper) hud.bumper(null); bumped = false; };
  function pump() {
    if (disposed || !queue.length || playing || (phase !== 'wait' && phase !== 'over')) return;
    if (queue.length > 1 || !isMove(queue[0])) {
      const all = queue.splice(0), reset = all.map(e => e.t).lastIndexOf('rematch'), moves = all.filter((e, i) => i > reset && isMove(e)), last = moves.pop(), prior = moves.pop(), over = s.phase === 'over';
      if (reset >= 0) { hud.banner(null); if (hud.bumper) hud.bumper(null); world = makeWorld(); s = newGame(); bumped = false; told = ''; meshes.forEach((m, id) => { if (m) { root.remove(m); meshes[id] = null; } }); hud.log('New match'); }
      // the round card is for a round the last of these shots ended. One that ended further back is old news (a phone catching up after a reload)
      const was = prior ? prior.after.s.round ?? 1 : roundOf();
      if (last) { applySnap(last.after); hud.log(last.line); }
      // who left and who came back, every one of them, in the order it happened (a backlog skips the shots between, never these)
      for (const e of all) if (seatEvent(e)) seatChange(e);
      if (reset < 0 && !last) {   // (also when the news changed nothing here: this phone stopped to listen, so it must start again)
        if (s.phase === 'over') { paint(); stage.invalidate(); return; }   // a finished match: the result stays up, with the names as they now are
        proceed(true); return;   // the same lawn, but someone else may act now: a bot for the one who left, or the one who came back
      }
      hud.banner(null); if (over && s.phase !== 'over') liveAgain();
      if (roundDone(was)) roundEnd(() => proceed(true)); else proceed(true); return;
    }
    const ev = queue.shift();
    if (ev.t === 'forfeit' && ev.by === s.turn && s.phase !== 'over') { mishap(ev); return; }   // Brad's lost turn, shown here as it was played
    if (ev.t === 'forfeit' || ev.by !== s.turn || s.phase === 'over' || !playable(ev)) {   // out of step: take their lie
      const was = roundOf(), over = s.phase === 'over'; applySnap(ev.after); hud.log(ev.line); if (over && s.phase !== 'over') liveAgain();
      if (roundDone(was)) roundEnd(() => proceed(true)); else proceed(true); return;
    }
    if (s.phase === 'choose' && s.pending) {   // the shot after a hit says which choice was made: a send names its kind, a mallet head moved the ball
      const b = body(ev.by), moved = !!b && Math.hypot(b.x - ev.from.x, b.z - ev.from.z) > 0.001;
      hud.log(choiceLine(shown(s.turn), shown(s.pending.ball), ev.k || (moved ? 'mallet' : 'lie')));
    }
    playing = ev; P().inPlay = true; addBall(ev.by, ev.from.x, ev.from.z); stance = { x: ev.from.x, z: ev.from.z };
    swing(ev); showStriker(); hud.hint(`${shown(s.turn)} plays`);
    glide(cameraFor(body(ev.by), aim, 4), 0.5);
  }

  // ---- the frame loop ----
  function frame(dt) {
    if (disposed) return;
    clock.tick(dt);
    if (mish) mishapFrame(dt);
    if (anim) {
      anim.t += dt; const { a, p: v } = anim.move, top = topDeg(v), TF = 0.16 + 0.1 * (1 - v), fin = 12 + 26 * v, TT = 0.3 + 0.2 * v;
      let th;
      if (anim.t < TF) { const u = anim.t / TF; th = top * (1 - u * u); }
      else { if (!anim.hit) { anim.hit = true; strike(anim.move); } const u = clamp((anim.t - TF) / TT, 0, 1); th = fin * (1 - (1 - u) * (1 - u)); }
      if (figOf().root.visible) pose(th, a);   // the striker finishes the swing where they stand; only the ball travels
      stage.invalidate();
      if (anim.t > TF + TT + 0.5) anim = null;
    }
    if (phase === 'roll') {
      shots.advance(world, Math.max(1, Math.round(dt / world.dt)));
      syncMeshes(); rollT += dt;
      const b = body(follow) || body(s.turn), sp = Math.hypot(b.vx, b.vz), k = 1 - Math.pow(0.06, dt);
      if (sp > 0.3) { const c = cameraFor(b, headingOf(b.vx, b.vz), 3); stage.place(c.pos, c.tgt, k * 0.6); } else stage.place(stage.camera.position, V3(b.x, hAt(b.x, b.z), b.z), k);
      stage.shadowFocus(V3(b.x, 0, b.z), 8); stage.invalidate();
      if (!world.moving || rollT > 30) { world.halt(); settled(); }
    }
  }
  const off = stage.onFrame(frame);
  let from = 0;
  const drag = hud.drag({
    enabled: () => phase === 'aim',
    onStart() { from = step === 'place' && placing ? placing.side : want; },
    onMove(d) {
      if (phase !== 'aim') return;   // the turn moved on under the finger
      if (step === 'place') { if (placing) { placing.side = from - d.dx * 240; replace(); refresh(true); } }
      else if (step === 'aim') { want = from - d.dx * 80; replace(); refresh(true); }
      else { pull = clamp(d.py / Math.min(280, d.h * 0.36), 0, 1); spin = sendOf() ? 0 : shots.spinFor(d.px, d.py); refresh(); }
    },
    onEnd(d, ok) { if (phase !== 'aim' || step !== 'power') return; if (ok && pull >= 0.06) release(pull); else { pull = 0; spin = 0; refresh(); } },
    onKey(key) {
      if (step === 'place') {
        if ((key === 'ArrowLeft' || key === 'ArrowRight') && placing) { placing.side += key === 'ArrowLeft' ? 5 : -5; replace(); refresh(true); return true; }
        if (key === 'Enter') { setStep('aim'); return true; }
      } else if (step === 'aim') {
        if (key === 'ArrowLeft' || key === 'ArrowRight') { want += key === 'ArrowLeft' ? 1 : -1; replace(); refresh(true); return true; }
        if (key === 'Enter') { setStep('power'); return true; }
      } else {
        if (key === 'ArrowDown' || key === 'ArrowUp') { pull = clamp(pull + (key === 'ArrowDown' ? 0.05 : -0.05), 0, 1); refresh(); return true; }
        if ((key === 'ArrowLeft' || key === 'ArrowRight') && !sendOf()) { spin = clamp(Math.round((spin + (key === 'ArrowLeft' ? 0.25 : -0.25)) * 100) / 100, -1, 1); refresh(); return true; }   // the curl, by its direction
        if (key === 'Enter' && pull >= 0.06) { release(pull); return true; }
        if (key === 'Escape') { setStep('aim'); return true; }
      }
      return false;
    },
  });
  hud.howTo([['Aim', 'Drag left or right on the lawn, or hold the arrows, to turn. Your next wicket starts in the middle of the screen; Target puts it back there.'],
    ['Power', 'Tap Set power, then pull down and let go. The further you pull, the harder the shot.'],
    ['Curl', 'Pull straight down the line for a straight shot. Lean the pull off to one side and the ball curls the other way, like a slingshot: pull back to the right and it bends left. A small wobble does nothing; the further off the line, the bigger the curl. Long grass takes the curl off fast; the beach club turf lets it bend late. Sends never curl.'],
    ['Compass and map', 'The yellow dot on the compass is your next wicket; the white needle is your aim. The map numbers the wickets in the order you still have to run them.'],
    ['Wickets', 'Run your next wicket the way the arrow points for one more shot. It counts once your ball stops clear through; stop in the jaws and the next shot that leaves it clear finishes it. Two wickets in one shot, or a wicket and the far stake, still give one shot. The far stake on its own gives one.', ['wicket-clear', 'wicket-jaws']],
    ['The far stake', 'Hit the far stake and your ball is set down just to its left as you face home, a mallet head away, so your shot back starts clear of the stake. The same goes for a ball someone else knocks into it.'],
    ['Before wicket 1', 'Until your ball has run wicket 1 it is not in the game: hitting another ball earns you nothing.'],
    ['Hitting a ball', 'Hit another ball and you pick one of four. Send it away with your foot on your own ball, which stays put. Send it with no foot, and both balls roll. Either send is your shot. Or set your ball a mallet head from it, or play from where you stopped, and take one shot.', ['foot-on', 'no-foot', 'mallet-head', 'play-here']],
    ['Once per turn', 'Each other ball earns you that once in a turn, so you can hit one ball and then another. Hitting a ball you have already hit that turn earns nothing, and running a wicket does not give you another go at it.'],
    ['Off the lawn', 'A ball that leaves the lawn ends your turn, even after a wicket, unless your ball had already hit another ball in that shot or the shot was a send.', ['off-lawn']],
    ...(s.doubles ? [['Doubles', 'With four players a race is two against two: Blue & Black against Red & Yellow, partners taking turns in colour order. A side wins when both its balls have hit the home stake. A ball that gets home first leaves the lawn while its partner plays on. You may hit your partner\'s ball.']] : []),
    ...(teamGame ? [['Teams', 'Everyone plays alone as far as the far stake. The order you hit it sets the partners: first there with last, second with second to last. A ball that hits the home stake after all 14 wickets is out. A team wins when both partners are out. You may hold off a stake on purpose, but anyone can knock you into it.']] : []),
    ['The lawn', `${place.name}: ${place.surface.toLowerCase()}. ${turf ? 'It is level and fast: a ball runs a long way and keeps its line. A 6 in concrete curb runs round the lawn, so nothing goes out: a ball banks off it and comes back into play. Once you set the power the dots show the bank.' : 'The long grass slows every ball, so strike firmly. The lawn is graded: balls curve down the mounds and into the hollows. The fine rings on the grass show it, one for every inch of height: pale rings are a rise, dark rings a hollow, and rings close together are steep. A ball that leaves the lawn comes back a mallet head inside, and the turn is over.'} ${teamGame || s.doubles ? '' : 'Hit the home stake after all 14 wickets to win.'}`.trim()]]);
  hud.log(teamGame ? `Croquet Teams: ${players.length} balls, nine wickets, ${ftIn(LAWN.len)} lawn` : `Croquet: ${players.length} player${players.length === 1 ? '' : 's'}, nine wickets, ${ftIn(LAWN.len)} lawn`);
  hud.log(`${place.name}: ${place.surface.toLowerCase()}, ${place.pace.toLowerCase()}`);
  hud.map(drawMap, { open: true });
  { const c = cameraFor(START, 0, 4); stage.goTo({ pos: c.pos.toArray(), target: c.tgt.toArray() }, { instant: true }); }
  if (saved) { applySnap(saved); hud.log(`Carrying on: round ${roundOf()}, ${shown(s.turn)} to play`); }   // a saved match, from the lie after its last shot
  clock.after(0.2, () => proceed(true));

  return {
    id: 'croquet', court, mode, get figures() { return figs.size; }, get bots() { return [...botSeats].sort((a, b) => a - b); }, get state() { return s; }, get phase() { return phase; }, get step() { return step; }, get aim() { return aim; }, world: () => world,
    tick(sec) { for (let t = 0; t < sec; t += 1 / 60) { frame(1 / 60); stage.stepAnim(1 / 60); } stage.invalidate(); },
    /** Tests: set the power without a finger. */
    pull(p) { if (phase !== 'aim' || step === 'place') return; if (step !== 'power') setStep('power'); pull = p; refresh(); },
    /** Tests: aim (degrees, or null to keep the aim) and strike, with side spin curl (-1..1, positive curls left) on a plain shot. */
    stroke(power, aimDeg, curl = 0) { if (phase !== 'aim') return; if (step === 'place') setStep('aim'); if (aimDeg != null) { want = aimDeg; replace(); } spin = sendOf() ? 0 : clamp(curl, -1, 1); release(power); },
    /** Tests: in the mallet-head placing step, put the ball on that side of the ball it hit (degrees) and go on to aim. */
    place(sideDeg) { if (phase !== 'aim' || step !== 'place' || !placing) return; placing.side = sideDeg; replace(); setStep('aim'); },
    /** Tests: put a ball somewhere on the lawn, bringing it into play if it is not yet. */
    put(id, x, z) { if (!s.players[id] || s.players[id].finished) return; s.players[id].inPlay = true; addBall(id, x, z); if (phase === 'aim') { replace(); refresh(true); } stage.invalidate(); },
    choose, snapshot: snap,
    /** Tests: the next player takes the phone (the handoff's Ready). */
    ready() { if (phase === 'hand') { hud.banner(null); holder = s.turn; phase = 'pause'; proceed(true); } },
    /** The first-game guide: coach.on (a tip is still to come), coach.seen, coach.skip(). */
    coach,
    /** Tests: is Brad's mishap playing? */
    get mishap() { return !!mish; },
    /** Tests: is the end-of-round card holding the game? */
    get summary() { return phase === 'summary'; },
    /** What happened on other phones, in order: shots, a rematch, and for an online match { t: 'left' | 'back', seat } when someone walks out or comes back. */
    remote(events) {
      // someone else leaving or coming back while a shot is in this player's hands changes nothing about that shot: note it and leave the aim alone
      if ((phase === 'aim' || phase === 'choose') && !queue.length && events.every(e => seatEvent(e) && e.seat !== s.turn)) {
        let seats = false; for (const e of events) seats = seatChange(e) || seats;
        if (seats) { paint(); stage.invalidate(); }
        return;
      }
      queue.push(...events);
      // the room is ahead of this phone (it rejoined, or fell out of step): stop waiting for a shot here and take the room's
      if (phase === 'aim' || phase === 'choose' || phase === 'bot') { botJob = null; ghost(false); aimLine.hide(); hud.power(null); hud.actions([]); phase = 'wait'; }
      pump();
    },
    dispose() { disposed = true; ghost(false); off(); drag(); clock.clear(); if (hud.bumper) hud.bumper(null); hud.banner(null); hud.summary(null); hud.map(null); S.remove(root); yard.dispose(); stage.resetMood(); },
  };
}
