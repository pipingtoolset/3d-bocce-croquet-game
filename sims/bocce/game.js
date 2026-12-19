// Bocce in 3D: a full match on one court, each player on their own phone or all sharing one. The rules live in rules.js and the ball
// physics in court.js; this file draws the court, takes the throw from the player's finger and runs the frame.
import { THREE } from '../../lib/stage.js';
import { Figure } from '../../lib/figure.js';
import { ftIn, mph } from '../../lib/units.js';
import { AimLine, ballMesh, patternBall, stand, reach, V3, clamp, lerp, ease, heading, headingOf, Clock, label } from '../common/kit.js';
import * as rules from './rules.js';
import { COURT, R, PALLINO_R, MASS, PALLINO_MASS, makeWorld as makeCourtWorld, throwBall, releasePoint, speedFor, angleFor, loftFor, forecast, pallinoValid } from './court.js';
import * as shellYard from './scene.js';
import * as turfYard from './scene-turf.js';
import { cleanCourt, courtOf } from '../common/courts.js';
import { TEAMS, frameSummary } from './summary.js';
import { turnLine, turnWords } from './turn.js';

export { TEAMS };
const AIM_MAX = 24, STAND_BACK = 0.95, BX = 0.18, FOOT = 0.11;

// ---- the thrower's body: an underhand pendulum roll (pull 0..1) ----
function joints(o) {
  const tip = o.tip, knee = o.knee;
  return { pelvis: [0.7 * tip, 0, 0], spine: [0.1 * tip, 0, 0], chest: [0.2 * tip, o.twist || 0, 0], neck: [-0.55 * tip, 0, 0], head: [0, 0, 0],
    shoulderR: [o.arm + tip - 5, 5, 0], elbowR: [o.elbow, 0, 0], wristR: [0, 0, 0],
    shoulderL: [o.armL + tip, 10, 0], elbowL: [o.elbowL == null ? 22 : o.elbowL, 0, 0], wristL: [0, 0, 0],
    hipL: [0, 0, 0], hipR: [0, 0, 0], kneeL: [knee, 0, 0], kneeR: [knee, 0, 0], ankleL: [0, 0, 0], ankleR: [0, 0, 0] };
}
const stride = s => 0.3 + 0.3 * s;
const topPose = s => ({ z: -0.03 * s, y: 0.93 - 0.03 * s, tip: 6 + 18 * s, arm: 14 - 84 * Math.pow(s, 0.8), elbow: 26 - 21 * Math.min(1, s * 3), knee: 10 + 12 * s, armL: 4 + 14 * s, twist: -6 * s, step: 0 });
// l: loft 0..1. A lofted throw lets go later in the swing, the arm higher and the body more upright, and follows through high.
export const relPose = (s, l = 0) => ({ z: 0.5 * stride(s), y: 0.78 - 0.14 * s + 0.08 * l, tip: (34 + 16 * s) * (1 - 0.45 * l), arm: 12 + 75 * l, elbow: 6, knee: (45 + 45 * s) * (1 - 0.4 * l), armL: -12 - 16 * s, twist: 8 * s, elbowL: 30, step: 1 });
const thruPose = (s, l = 0) => ({ z: 0.66 * stride(s), y: 0.82 - 0.14 * s + 0.06 * l, tip: (28 + 16 * s) * (1 - 0.5 * l), arm: Math.min(165, 52 + 34 * s + 72 * l), elbow: 16, knee: (28 + 30 * s) * (1 - 0.4 * l), armL: -18 - 14 * s, twist: 12 * s, elbowL: 30, step: 1 });
const endPose = s => ({ z: 0.7 * stride(s), y: 0.9, tip: 10, arm: 24, elbow: 24, knee: 14, armL: -4, twist: 4, elbowL: 24, step: 1 });
const mixPose = (a, b, u) => { const o = {}; for (const k in a) o[k] = lerp(a[k] ?? b[k], b[k] ?? a[k], u); return o; };
/**
 * Stand the thrower for a release at rp (court.releasePoint), throwing along d (+1 or -1) and turned to yaw, in the body pose
 * o (topPose .. endPose) for a pull of 0..1. Returns where the ball sits in the throwing hand.
 * A junior's stance is drawn to their size (stand() in kit.js), so they stand that much nearer the line: the shorter arm
 * and step still bring the hand to where a full-size player lets go. The ball is full size in the smaller hand.
 */
export function poseThrower(f, { rp, d, yaw, o, pull }) {
  const s = o.step || 0, L = stride(pull || 0.5), k = reach(f);
  stand(f, { x: rp.x, z: rp.z - d * STAND_BACK * k, yaw, pelvis: [BX, o.y, o.z], joints: joints(o),
    feet: { L: [BX + FOOT, L * s, Math.sin(Math.PI * s) * 0.05], R: [BX - FOOT, 0, 0] } });
  const w = f.j.wristR.getWorldPosition(V3()), q = f.j.wristR.getWorldQuaternion(new THREE.Quaternion());
  return V3(0, -0.085 * k, 0.045 * k).applyQuaternion(q).add(w);
}

/**
 * net: null to play on this device, or { mine: [seat, ...], send(event) } when the other players are on their own phones.
 * On one phone shared by everyone: handoff (true) stops at every change of thrower until the next one taps Ready (hud.handoff);
 * onSave(snapshot) is told the match each time a throw has been scored or the players change ends, and resume (such a
 * snapshot) carries a saved match on from there (lib/localmatch.js). The summary card waits for Continue (hold).
 */
export function createBocce({ stage, hud, players, mode = players.length >= 4 ? 4 : 2, onExit, net = null, court: courtId = '', onResult = null, pattern = null, handoff = false, onSave = null, resume: saved = null }) {
  // pattern: { teams: [0 | 1, ...], id }: the pattern this phone's player picked, worn by their side's balls on this phone only (looks, never play)
  const teamBall = team => { const b = ballMesh(R, TEAMS[team].hex); return pattern && pattern.teams.includes(team) ? patternBall(b, pattern.id, TEAMS[team].hex) : b; };
  // the court: its surface sets the ball physics (court.js) and its yard the scene
  const court = cleanCourt('bocce', courtId), place = courtOf('bocce', court), turf = court === 'turf';
  const { buildYard, MOOD, POST_X } = turf ? turfYard : shellYard;
  const makeWorld = () => makeCourtWorld(court);
  const S = stage.scene, clock = new Clock(), root = new THREE.Group(); S.add(root);
  let m = rules.newMatch({ mode, names: players.map(p => p.name) });
  let world = makeWorld();
  /** The thrower the phone was last handed to (shared phone): a new thrower takes it with Ready first. -1: ask whoever is next. */
  let holder = saved ? -1 : null;
  let phase = 'idle';            // aim | throw | roll | pause | summary | walk | wait | over
  /** @type {any[]} */ const queue = [];
  let shot = null, playing = null;
  const mine = (pl = m.turn ? m.turn.player : -1) => !net || net.mine.includes(pl);
  let aim = 0, nudge = 0, pull = 0, drag = 0, anim = null, held = null, camMode = 'behind', disposed = false;
  let loft = 0, press = null, settledPull = 0;   // loft 0..1 builds while the finger holds the power steady (press: since when)

  // ---- the yard round the court (scene.js: the shell court at golden hour; scene-turf.js: the beach club at night) ----
  stage.controls.enabled = false;
  stage.setMood(MOOD);
  const yard = buildYard(stage); root.add(yard.group);

  const aimLine = new AimLine(root);
  // the flight guide: dots along the arc to where the ball lands, a ring where it lands and a smaller one where it stops
  const arc = new THREE.InstancedMesh(new THREE.SphereGeometry(0.022, 8, 6), new THREE.MeshBasicMaterial({ color: 0xfff6e6, transparent: true, opacity: 0.9 }), 48);
  arc.count = 0; arc.frustumCulled = false; root.add(arc);
  const ringAt = (r, color) => { const o = new THREE.Mesh(new THREE.RingGeometry(r * 0.72, r, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false })); o.visible = false; root.add(o); return o; };
  const landRing = ringAt(0.14, 0xffffff), restRing = ringAt(0.08, 0xffe066);
  const hideGuide = () => { aimLine.hide(); arc.count = 0; landRing.visible = restRing.visible = false; };
  const pallinoM = ballMesh(PALLINO_R, '#ffd23c'); pallinoM.visible = false; root.add(pallinoM);
  const inTag = label('IN', { size: 0.26 }); inTag.visible = false; root.add(inTag);
  /** @type {{mesh: THREE.Mesh, body: any, team: number}[]} */ let balls = [], told = '', bumped = false;   // bumped: the win's clip has been shown this match
  let pallinoB = null;
  const figs = players.map(p => { const f = new Figure({ look: p.look }); f.root.visible = false; root.add(f.root); return f; });
  const dirNow = () => (m.end === 0 ? 1 : -1);

  // ---- camera ----
  const cam = { pos: V3(), tgt: V3() };
  function behind(a = 0) {
    const d = dirNow(), rp = releasePoint(d, 0), u = heading(a);
    const narrow = stage.camera.aspect < 0.8, back = narrow ? 5.2 : 3.8, up = narrow ? 3.0 : 2.3, side = narrow ? 0.95 : 1.5;
    // over the thrower's shoulder and a step to one side, so the body does not hide the line of the throw
    cam.pos.set(rp.x - d * side, up, rp.z - d * (back + STAND_BACK));
    cam.tgt.set(u.x * d * 2.5, 0.2, rp.z + d * 6.5);
    if (camMode === 'high') { cam.pos.set(0, 11, rp.z - d * 3); cam.tgt.set(0, 0, COURT.len / 2 + d * 1.5); }
  }
  function watch(p, low = false) { // look at the head from a little short of it
    const d = dirNow(); let cx = p.x + 1.3; if (POST_X.some(x => Math.abs(cx - x) < 0.45)) cx = p.x - 1.3;   // not inside a light post
    cam.pos.set(cx, 2.3, p.z - d * 4.2); cam.tgt.set(p.x, 0.05, p.z);
    if (camMode === 'high') { cam.pos.set(p.x, 7.5, p.z - d * 2.2); }
    // low: the head sits in the bottom third of the screen, below the summary card. Look past it, from a step higher.
    if (low) headView(p);
  }
  /**
   * The end-of-frame view: the pallino and every ball still in play, low on the screen, below the summary card
   * (portrait: the card covers the top ~60%; wide: it sits in the middle). Searches a small grid of camera distances and
   * look-ahead points for the closest one that keeps the whole head inside that band; falls back to the plain view past the pallino.
   */
  function headView(p) {
    const d = dirNow(), pts = [p, ...balls.filter(b => !b.body.out).map(b => b.body)];
    const along = pts.map(q => q.z * d), near = Math.min(...along) * d, far = Math.max(...along) * d, xm = pts.reduce((a, q) => a + q.x, 0) / pts.length;
    const c = /** @type {THREE.PerspectiveCamera} */ (stage.camera.clone()), v = V3(), top = c.aspect < 0.8 ? -0.3 : -0.45, x = xm * 0.7;
    for (let back = 4; back <= 16; back += 0.5) for (let lead = 1; lead <= 12; lead += 0.5) {
      const cz = near - d * back; if (cz < -6 || cz > COURT.len + 6) continue;   // stay out of the yard behind either end
      c.position.set(x, 2.6 + back * 0.25, cz); c.lookAt(x, 0, far + d * lead); c.updateMatrixWorld(true);
      if (pts.every(q => { v.set(q.x, 0.05, q.z).project(c); return v.y <= top && v.y >= -0.94 && Math.abs(v.x) <= 0.94; })) {
        cam.pos.copy(c.position); cam.tgt.set(x, 0, far + d * lead); return;
      }
    }
    cam.pos.set(x, 4.2, near - d * 6.5); cam.tgt.set(x, 0, far + d * 3.8);
  }
  const glide = (dur = 0.9) => stage.goTo({ pos: cam.pos.toArray(), target: cam.tgt.toArray() }, { dur });

  // ---- the thrower ----
  function pose(o, a) {
    const pl = m.turn ? m.turn.player : 0, f = figs[pl], d = dirNow(), rp = releasePoint(d, 0);
    const yaw = (d > 0 ? 0 : 180) + a * 1;   // aim is measured the same way from either end (see court.releasePoint)
    const hand = poseThrower(f, { rp, d, yaw, o, pull });
    if (held) held.position.copy(hand);
    stage.shadowFocus(V3(rp.x, 0, rp.z + d * 2), 7);
  }
  function showThrower() {
    figs.forEach((f, i) => { f.root.visible = !!m.turn && i === m.turn.player; f.setGrip('R', 0.5); });
  }

  // ---- HUD ----
  const teamLabel = t => (m.mode === 2 ? m.players[t].name : `${TEAMS[t].name} team`);
  const KISS = 0.02;   // a ball this close to the pallino (2 cm between them) is touching it, to the eye
  function gap(b) { return Math.max(0, Math.hypot(b.body.x - pallinoB.x, b.body.z - pallinoB.z) - R - PALLINO_R); }
  function paint() {
    hud.score(TEAMS.map((t, i) => ({ name: m.mode === 2 ? m.players[i].name : t.name, color: t.hex, value: m.score[i], sub: m.phase === 'ball' || m.phase === 'pallino' ? `${rules.ballsLeft(m, i)} left` : '' })), `Frame ${m.frame} · first to ${m.target}`);
    if (!m.turn) hud.turn(null);
    if (m.turn) {
      const p = m.players[m.turn.player], t = TEAMS[p.team];
      // what to do next, kept apart from who holds the point (sims/bocce/turn.js): "Pass to Red · 3 balls left · Green has the point"
      hud.turn({ name: net && mine(p.id) ? `${p.name} (you)` : p.name, color: t.hex, detail: turnLine(m, !net, handoff && holder === m.turn.player) });
    }
    yard.board.set({ names: m.mode === 2 ? m.players.map(p => p.name) : TEAMS.map(t => t.name), colors: TEAMS.map(t => t.hex), score: m.score, line: m.phase === 'over' ? 'Final' : `Frame ${m.frame} · first to ${m.target}` });
    const rows = m.players.map(p => ({ name: p.name, color: TEAMS[p.team].hex, cells: [m.mode === 4 ? TEAMS[p.team].name : '', `${m.perPlayer - m.thrown[p.id]} of ${m.perPlayer} balls left`] }));
    const lie = balls.length && pallinoB ? balls.filter(b => !b.body.out).map((b, i) => ({ i, team: b.team, d: gap(b) })).sort((a, b) => a.d - b.d).map((b, k) => ({ name: `${k + 1}. ${TEAMS[b.team].name}`, color: TEAMS[b.team].hex, cells: [ftIn(b.d)] })) : [];
    hud.stats([{ title: 'Players', rows }, ...(lie.length ? [{ title: 'Closest to the pallino', rows: lie }] : [])]);
  }
  function actions() {
    hud.actions(phase === 'aim' ? [{ label: '◀', hold: () => { nudge = clamp(nudge + 0.6, -AIM_MAX, AIM_MAX); refresh(); }, aria: 'Aim left' },
      { label: camMode === 'behind' ? 'High view' : 'Low view', onClick: () => { camMode = camMode === 'behind' ? 'high' : 'behind'; behind(aim + nudge); glide(0.6); actions(); } },
      { label: '▶', hold: () => { nudge = clamp(nudge - 0.6, -AIM_MAX, AIM_MAX); refresh(); }, aria: 'Aim right' }] : []);
  }

  // ---- a turn ----
  function refresh() {
    if (phase !== 'aim') return;
    const d = dirNow(), a = clamp(aim + nudge + drag, -AIM_MAX, AIM_MAX), rp = releasePoint(d, a);
    pose(topPose(pull), a);
    // the same physics as the throw, for a lone ball: where it lands and where it stops
    const f = forecast(d, a, pull > 0 ? pull : 0.5, pull > 0 ? loft : 0, court), live = pull > 0;
    const along = Math.hypot(f.rest.x - rp.x, f.rest.z - rp.z), roll = Math.hypot(f.rest.x - f.land.x, f.rest.z - f.land.z);
    if (live) {
      const n = Math.min(arc.instanceMatrix.count, f.path.length); arc.count = n;
      for (let i = 0; i < n; i++) { const p = f.path[Math.round(i * (f.path.length - 1) / Math.max(1, n - 1))]; arc.setMatrixAt(i, new THREE.Matrix4().setPosition(p.x, p.y, p.z)); }
      arc.instanceMatrix.needsUpdate = true;
      landRing.position.set(f.land.x, 0.012, f.land.z); restRing.position.set(f.rest.x, 0.014, f.rest.z); landRing.visible = true; restRing.visible = roll > 0.25;
      if (roll > 0.25) aimLine.set(f.land.x, f.land.z, (f.rest.x - f.land.x) / roll, (f.rest.z - f.land.z) / roll, roll, () => 0, true); else aimLine.hide();
    } else { arc.count = 0; landRing.visible = restRing.visible = false; aimLine.set(rp.x, rp.z, rp.ux, rp.uz, Math.max(1.2, along), () => 0, false); }
    hud.power(live ? { value: pull, loft, text: `${mph(speedFor(pull, loft))}${loft > 0.04 ? ` · ${Math.round(angleFor(loft))}° loft` : ''} · stops about ${ftIn(along)}` } : null);
    stage.invalidate();
  }
  function beginTurn() {
    if (disposed) return;
    if (handoff && hud.handoff && !net && m.turn && holder !== null && holder !== m.turn.player) {
      const p = m.players[m.turn.player], w = turnWords(m);
      phase = 'hand'; hideGuide(); hud.power(null); hud.actions([]); hud.hint(''); showThrower(); paint();
      hud.handoff({ name: p.name, look: players[p.id] && players[p.id].look, color: TEAMS[p.team].hex, line: [m.mode === 4 ? `${TEAMS[p.team].name} team` : '', m.phase === 'pallino' ? 'Throws the pallino' : w.left].filter(Boolean).join(' · '),
        onReady: () => { if (disposed || phase !== 'hand') return; holder = m.turn.player; beginTurn(); } });
      return;
    }
    if (m.turn) holder = m.turn.player;
    phase = 'aim'; pull = 0; drag = 0; nudge = 0; anim = null; loft = 0; press = null;
    const d = dirNow(), rp = releasePoint(d, 0);
    aim = m.phase === 'ball' && pallinoB ? clamp(headingOf((pallinoB.x - rp.x) * d, (pallinoB.z - rp.z) * d), -AIM_MAX, AIM_MAX) : 0;
    // the ball waiting in the hand
    const isPal = m.phase === 'pallino';
    held = isPal ? pallinoM : teamBall(m.turn.team);
    held.visible = true; if (!isPal) root.add(held);
    showThrower(); paint(); actions();
    behind(aim); glide(0.9);
    hud.hint(isPal ? 'Pull down and let go to throw the pallino past the centre line. Hold to loft it.' : 'Pull down for power, slide to aim. Hold to loft it, let go to throw.');
    refresh();
    if (!mine() || queue.length) { // their throw, on their own phone (or throws from the room still to show)
      phase = 'wait'; hideGuide(); hud.power(null); hud.actions([]); hud.hint(`Waiting for ${m.players[m.turn.player].name} to throw`); pump(); return;
    }
    if (net) hud.attention('Your turn');
  }
  function release(power, aimDelta, l = loft) {
    if (phase !== 'aim') return;
    drag = aimDelta; const a = clamp(aim + nudge + drag, -AIM_MAX, AIM_MAX), s = clamp(power, 0.05, 1);
    l = clamp(Number(l) || 0, 0, 1); press = null;
    phase = 'throw'; pull = s; hideGuide(); hud.power(null); hud.actions([]); hud.hint('');
    anim = { t: 0, a, s, l, done: false };
  }
  function letGo(a, s, l = 0) {
    const d = dirNow(), isPal = m.phase === 'pallino';
    world.events.length = 0; shot = { t: 'throw', by: m.turn.player, a, p: s, l };
    const body = isPal ? (pallinoB = world.add('pallino', 0, 0, PALLINO_R, PALLINO_MASS)) : world.add(`b${balls.length}`, 0, 0, R, MASS);
    const v = throwBall(world, body, d, a, s, 0, l);
    const from = held.position.clone(), entry = { mesh: held, body, team: isPal ? -1 : m.turn.team, from, blend: 0, speed: v };
    if (isPal) pallinoB.entry = entry; else balls.push(entry);
    held = null; phase = 'roll'; rolling = entry; rollT = 0;
    hud.log(`${m.players[m.turn.player].name} ${isPal ? 'threw the pallino' : l > 0.3 ? 'lobbed' : 'threw'} at ${mph(v)}${l > 0.04 ? `, ${Math.round(angleFor(l))}° loft` : ''}`);
  }
  let rolling = null, rollT = 0;
  function syncMeshes() {
    const all = [...balls, ...(pallinoB && pallinoB.entry ? [pallinoB.entry] : [])];
    for (const e of all) {
      const b = e.body, p = V3(b.x, b.y + b.r, b.z);
      if (e.blend < 1) { e.blend = Math.min(1, e.blend + 0.12); p.lerp(e.from, 1 - ease(e.blend)); }
      e.mesh.position.copy(p);
    }
  }
  /** A throw made on this phone goes to the others with the lie it left. */
  const report = (line, toast) => { if (net) net.send({ ...shot, line, toast, after: snap() }); };
  /** A shared-phone match is saved after every scored throw and change of ends, so a reload carries on from there (never mid-roll). */
  const keep = () => { if (onSave && !net && !disposed) onSave(snap()); };
  function settled() {
    if (playing) { // someone else's throw, shown here: take their result as it stands
      const ev = playing; playing = null; applySnap(ev.after); hud.log(ev.line); hud.toast(ev.toast); paint();
      if (pallinoB) { watch(pallinoB); glide(0.8); }
      phase = 'pause'; clock.after(1.6, resume); return;
    }
    const isPal = m.phase === 'pallino', who = m.players[m.turn.player];
    if (isPal) {
      const ok = pallinoValid(pallinoB, dirNow());
      if (!ok) {
        hud.toast('Pallino out of the zone. The other team throws it.');
        hud.log('Pallino short or long: thrown again by the other team');
        world.balls = world.balls.filter(b => b !== pallinoB); pallinoB = null; pallinoM.visible = false;
        rules.pallinoThrown(m, { x: 0, z: 0 }, false);
        report('Pallino short or long: thrown again by the other team', 'Pallino out of the zone. The other team throws it.'); keep();
        phase = 'pause'; clock.after(1.3, beginTurn); return;
      }
      rules.pallinoThrown(m, { x: pallinoB.x, z: pallinoB.z }, true);
      const along = dirNow() > 0 ? pallinoB.z - COURT.foul : COURT.len - COURT.foul - pallinoB.z;
      hud.toast(`Pallino set ${ftIn(along)} out`); report(`${who.name} set the pallino ${ftIn(along)} out`, `Pallino set ${ftIn(along)} out`); keep();
      phase = 'pause'; clock.after(0.9, beginTurn); return;
    }
    const before = m.inTeam, team = m.turn.team, mine = balls[balls.length - 1];
    // a ball that flew over the boards is out of play: it counts as thrown but can never be closest
    rules.ballThrown(m, { x: pallinoB.x, z: pallinoB.z }, balls.map(b => ({ x: b.body.x, z: b.body.z, dead: !!b.body.out })));
    const best = balls.filter(b => !b.body.out).sort((a, b) => gap(a) - gap(b))[0];
    inTag.visible = m.inTeam !== null && !!best; if (inTag.visible) { inTag.position.set(best.body.x, 0.36, best.body.z); inTag.userData.set('IN', TEAMS[best.team].hex, '#ffffff'); }
    const hits = world.events.filter(e => e.type === 'hit').length;
    const line = mine.body.out ? `${who.name}: over the boards and out of play` : `${who.name}: ${ftIn(gap(mine))} from the pallino${hits ? ' after a knock' : ''}`;
    hud.log(line);
    let msg = line + '. ';
    if (m.phase === 'ball') {
      msg += m.inTeam === null ? 'Level.' : `${teamLabel(m.inTeam)} ${m.inTeam === team ? (before === team ? 'keeps' : 'takes') : 'still has'} the point.`;
      const w = turnWords(m, !net); msg += ` ${w.act}${w.act === 'Throw again' ? '' : ` · ${w.left}`}.`;   // who throws next, said apart from the point
    }
    hud.toast(msg); report(line, msg); keep();
    // a burst for a throw of this phone's own (looks only): over the boards, resting against the pallino, or taking the point
    if (hud.callout && (!net || net.mine.includes(who.id))) {
      const burst = mine.body.out ? 'out' : gap(mine) < KISS ? 'kiss' : m.inTeam === team && before !== team ? 'point' : '';
      if (burst) hud.callout(burst);
    }
    watch(pallinoB); glide(0.8); paint();
    phase = 'pause';
    if (m.phase === 'ball') clock.after(2.0, beginTurn); else clock.after(2.0, frameOver);
  }
  /**
   * The frame is scored: the summary card over the head for 5 s (or until Continue), then the walk to the other end. On every
   * phone alike, so nobody waits on anybody's tap; throws that arrive from the room meanwhile wait in the queue (pump needs 'wait').
   * The frame that wins the match keeps its card up, with Rematch and Leave.
   */
  function frameOver() {
    if (disposed || phase === 'walk' || phase === 'summary' || (m.phase !== 'frameEnd' && m.phase !== 'over')) return;
    const L = m.last, over = m.phase === 'over', card = frameSummary(m, players);
    hud.log(`Frame ${L.frame}: ${L.winner === null ? 'Level frame: no score' : `${teamLabel(L.winner)} scores ${L.points}`}`);
    paint(); hud.turn(null); hud.hint(''); hud.actions([]); hud.power(null);
    if (pallinoB) { watch(pallinoB, true); glide(0.9); }   // the head stays in view below the card
    if (over) {
      phase = 'over';
      // tell the shell who won, once a match (it keeps this phone's own record; nothing in the match depends on it)
      const key = `${m.frame}-${m.score.join('-')}`, side = m.players.filter(p => p.team === m.winner);
      if (onResult && told !== key) { told = key; onResult({ game: 'bocce', mode: mode === 4 ? '2v2' : '1v1', winners: side.map(p => p.id), names: side.map(p => p.name), score: [...m.score], key }); }
      const show = () => { if (disposed || phase !== 'over') return; hud.summary({ ...card, sticky: true,
        actions: [{ label: 'Rematch', primary: true, onClick: () => { rematch(); if (net) net.send({ t: 'rematch' }); } }, { label: net ? 'Leave' : 'Change game', onClick: onExit }] }); };
      // the win: everyone celebrating on the shell court first (once a match), then the card
      if (!bumped && hud.bumper) { bumped = true; hud.bumper({ src: 'media/win-bocce.mp4', poster: 'media/win-bocce.jpg', label: 'Everyone celebrates the win', onDone: show }); } else show();
      pump();   // a rematch may already be waiting from another phone
      return;
    }
    phase = 'summary';
    // on separate phones the card goes by itself, so nobody waits on anybody; on a shared phone it waits for Continue
    hud.summary({ ...card, seconds: 5, hold: !net, onDone: () => { if (!disposed && phase === 'summary') walk(); } });
  }
  function clearBalls() {
    for (const b of balls) { root.remove(b.mesh); b.mesh.geometry.dispose(); }
    balls = []; pallinoB = null; pallinoM.visible = false; inTag.visible = false; world = makeWorld();
  }
  function walk() {
    if (disposed || m.phase !== 'frameEnd') return;
    hud.summary(null); phase = 'walk'; figs.forEach(f => { f.root.visible = false; });
    rules.nextFrame(m); clearBalls(); paint(); keep();
    hud.toast('Walking to the other end');
    behind(0); glide(2.4);
    clock.after(2.5, beginTurn);
  }
  function rematch() { told = ''; bumped = false; if (hud.bumper) hud.bumper(null); hud.summary(null); clock.clear(); queue.length = 0; playing = null; anim = null; if (held && held !== pallinoM) root.remove(held); held = null; clearBalls(); m = rules.newMatch({ mode, names: players.map(p => p.name) }); keep(); hud.log('New match'); behind(0); glide(1.2); clock.after(1.2, beginTurn); }

  // ---- playing with people on other phones: every throw travels as its aim, its power and the lie it left ----
  const snap = () => ({ m: JSON.parse(JSON.stringify(m)), balls: balls.map(b => ({ x: b.body.x, z: b.body.z, team: b.team, out: !!b.body.out })), pallino: pallinoB ? { x: pallinoB.x, z: pallinoB.z } : null });
  function applySnap(o) {
    if (held && held !== pallinoM) root.remove(held);
    held = null; clearBalls(); m = JSON.parse(JSON.stringify(o.m));
    if (o.pallino) { pallinoB = world.add('pallino', o.pallino.x, o.pallino.z, PALLINO_R, PALLINO_MASS); pallinoB.entry = { mesh: pallinoM, body: pallinoB, team: -1, from: V3(), blend: 1 }; pallinoM.visible = true; }
    o.balls.forEach((b, i) => { const me = teamBall(b.team); root.add(me); const body = world.add(`b${i}`, b.x, b.z, R, MASS); body.out = !!b.out; balls.push({ mesh: me, body, team: b.team, from: V3(), blend: 1 }); });
    syncMeshes();
    if (m.inTeam !== null && balls.length && pallinoB) { const best = balls.slice().sort((a, b) => gap(a) - gap(b))[0]; inTag.visible = true; inTag.position.set(best.body.x, 0.36, best.body.z); inTag.userData.set('IN', TEAMS[best.team].hex, '#ffffff'); }
    stage.invalidate();
  }
  /** After a result arrives: the next throw, or the end of the frame. */
  function resume() { if (m.phase === 'ball' || m.phase === 'pallino') beginTurn(); else { phase = 'pause'; frameOver(); } }
  /** Throws arriving from the room. One at a time they are shown as they were thrown; a backlog is skipped to its last lie. */
  function pump() {
    if (disposed || !queue.length || playing || (phase !== 'wait' && phase !== 'over')) return;
    if (queue.length > 1 || queue[0].t !== 'throw') {
      const all = queue.splice(0), reset = all.map(e => e.t).lastIndexOf('rematch'), last = all.filter((e, i) => i > reset && e.t === 'throw').pop();
      if (reset < 0 && !last) return;
      hud.summary(null); if (hud.bumper) hud.bumper(null); bumped = false; clock.clear();   // a rematch from another phone takes down the match card (and the clip) here
      if (reset >= 0) { if (held && held !== pallinoM) root.remove(held); held = null; clearBalls(); m = rules.newMatch({ mode, names: players.map(p => p.name) }); hud.log('New match'); }
      if (last) { applySnap(last.after); hud.log(last.line); }
      figs.forEach(f => { f.root.visible = false; }); paint(); behind(0); glide(0.8); resume(); return;
    }
    const ev = queue.shift();
    if (!m.turn || ev.by !== m.turn.player) { applySnap(ev.after); hud.log(ev.line); paint(); resume(); return; }   // out of step: take their lie
    playing = ev; hud.hint(`${m.players[ev.by].name} throws`);
    phase = 'throw'; pull = ev.p; anim = { t: 0, a: ev.a, s: ev.p, l: clamp(Number(ev.l) || 0, 0, 1), done: false };
  }

  // ---- the frame loop ----
  function frame(dt) {
    if (disposed) return;
    clock.tick(dt);
    if (phase === 'throw' && anim) {
      anim.t += dt; const { s, a, l } = anim, T1 = 0.26 + 0.08 * l, T2 = 0.3, T3 = 0.5;
      let o;
      if (anim.t < T1) o = mixPose(topPose(s), relPose(s, l), ease(anim.t / T1) ** 1.3);
      else { if (!anim.done) { anim.done = true; pose(relPose(s, l), a); letGo(a, s, l); } o = anim.t < T1 + T2 ? mixPose(relPose(s, l), thruPose(s, l), ease((anim.t - T1) / T2)) : mixPose(thruPose(s, l), endPose(s), ease(clamp((anim.t - T1 - T2) / T3, 0, 1))); }
      pose(o, a); stage.invalidate();
      if (anim.t > T1 + T2 + T3) anim = null;
    } else if (phase === 'roll' && anim) { // the follow-through carries on while the ball is away
      anim.t += dt; const { s, a, l } = anim, T1 = 0.26 + 0.08 * l, T2 = 0.3, T3 = 0.5;
      pose(anim.t < T1 + T2 ? mixPose(relPose(s, l), thruPose(s, l), ease(clamp((anim.t - T1) / T2, 0, 1))) : mixPose(thruPose(s, l), endPose(s), ease(clamp((anim.t - T1 - T2) / T3, 0, 1))), a);
      if (anim.t > T1 + T2 + T3) anim = null;
    }
    if (phase === 'roll') {
      let n = Math.max(1, Math.round(dt / world.dt)); while (n-- > 0 && world.moving) world.step();
      syncMeshes(); rollT += dt;
      const b = rolling.body, d = dirNow();
      // the camera goes with the ball, a few paces behind it
      const back = camMode === 'high' ? 2 : 4.4, up = camMode === 'high' ? 8 : 2.1;
      // a lob climbs: the camera lifts with it and looks up at it, then settles as it comes down
      stage.place(V3(b.x * 0.5, Math.max(up, b.y + 1.5), b.z - d * back), V3(b.x, 0.1 + b.y * 0.75, b.z + d * 1.2), 1 - Math.pow(0.02, dt));
      stage.shadowFocus(V3(b.x, 0, b.z), 7); stage.invalidate();
      if (!world.moving || rollT > 25) { world.halt(); syncMeshes(); rolling = null; settled(); }
    }
  }
  const off = stage.onFrame(frame);
  // the finger: pull down for power, slide sideways to steer, and the longer it stays down the more the throw is lofted
  const swing = hud.drag({
    enabled: () => phase === 'aim',
    onStart() { press = null; settledPull = 0; loft = 0; pull = 0; drag = 0; },
    onMove(d) {
      if (phase !== 'aim') return;
      pull = clamp(d.py / Math.min(280, d.h * 0.36), 0, 1); drag = clamp(d.dx * 60, -22, 22);
      // the loft clock runs only while the power is held steady: pulling further (or back) starts it again; steering does not
      if (pull < 0.06) { press = null; loft = 0; } else if (!press || Math.abs(pull - settledPull) > 0.035) { press = performance.now(); settledPull = pull; loft = 0; }
      refresh();
    },
    onEnd(d, ok) { const l = press ? loftFor((performance.now() - press) / 1000) : 0; press = null; if (phase !== 'aim') return; if (ok && pull >= 0.06) release(pull, drag, l); else { pull = 0; drag = 0; loft = 0; refresh(); } },
    onKey(k) {
      if (k === 'ArrowDown' || k === 'ArrowUp') { pull = clamp(pull + (k === 'ArrowDown' ? 0.05 : -0.05), 0, 1); refresh(); return true; }
      if (k === 'PageUp' || k === 'l' || k === 'L') { loft = clamp(loft + 0.1, 0, 1); refresh(); return true; }
      if (k === 'PageDown' || k === 'k' || k === 'K') { loft = clamp(loft - 0.1, 0, 1); refresh(); return true; }
      if ((k === 'Enter' || k === ' ') && pull >= 0.06) { release(pull, 0, loft); return true; }
      if (k === 'Escape' && pull) { pull = 0; loft = 0; refresh(); return true; }
      return false;
    },
  });
  // loft builds while the finger is held, so it is read every frame rather than on every move
  const offHold = stage.onFrame(() => { if (press && phase === 'aim') { const l = loftFor((performance.now() - press) / 1000); if (Math.abs(l - loft) > 0.004 || (l === 1 && loft !== 1)) { loft = l; if (pull > 0) refresh(); } } });
  hud.howTo([['Pull down', 'anywhere on the court to swing the ball back. The further you pull, the harder the throw.'],
    ['Slide sideways', 'while you pull to steer, or tap the arrows to turn the aim.'],
    ['Hold to loft', `Once the power is where you want it, keep your finger still: the longer you hold, the higher the throw (watch the blue bar). ${turf ? 'It flies further and can sail over balls in front, but on turf over concrete it bounces and runs on.' : 'It flies further, lands softly and rolls less, and can sail over balls in front.'} Let go quickly for a low, rolling throw. Dots show the flight, a white ring where it lands and a yellow one where it stops.`, ['bocce-loft']],
    ['The court', `${place.name}: ${place.surface.toLowerCase()}. ${place.blurb}`],
    ['Let go', 'to throw. Closest ball to the yellow pallino is IN; the other side throws until it gets inside.', ['bocce-pallino', 'bocce-point']],
    ['Scoring', 'When all eight balls are down, the IN side scores a point for each ball closer than the other side\'s best. First to 11.']]);
  hud.log(`Bocce: ${mode === 4 ? 'two against two, two balls each' : 'one against one, four balls each'}`);
  hud.log(`${place.name}: ${place.surface.toLowerCase()}, ${place.pace.toLowerCase()}`);
  behind(0); stage.goTo({ pos: cam.pos.toArray(), target: cam.tgt.toArray() }, { instant: true });
  if (saved) { // a saved match carries on: the lie after the last throw scored, then whatever comes next (the summary again if the frame was over)
    applySnap(saved); hud.log(`Carrying on: frame ${m.frame}, ${m.score[0]} to ${m.score[1]}`); paint(); behind(0); stage.goTo({ pos: cam.pos.toArray(), target: cam.tgt.toArray() }, { instant: true });
    clock.after(0.2, resume);
  } else clock.after(0.2, beginTurn);

  return {
    id: 'bocce', court, get state() { return m; }, get phase() { return phase; }, world: () => world,
    /** Tests: run the game clock and physics forward without waiting for frames. */
    tick(sec) { for (let t = 0; t < sec; t += 1 / 60) { frame(1 / 60); stage.stepAnim(1 / 60); } stage.invalidate(); },
    /** Tests: pull without a finger. */
    pull(p, a = 0, l = loft) { pull = p; drag = a; loft = clamp(l, 0, 1); refresh(); },
    /** Tests: throw without a finger. */
    throw(power, aimDelta = 0, l = 0) { release(power, aimDelta, l); },
    next() { if (m.phase === 'frameEnd' && phase !== 'walk') walk(); },
    /** Tests: the next thrower takes the phone (the handoff's Ready). */
    ready() { if (phase === 'hand') { hud.banner(null); holder = m.turn.player; beginTurn(); } },
    /** Tests: is the end-of-frame card holding the game? */
    get summary() { return phase === 'summary' || (phase === 'over' && m.phase === 'over'); },
    snapshot: snap,
    /** Throws made on other phones, in order. */
    remote(events) {
      queue.push(...events);
      // the room is ahead of this phone (it rejoined, or fell out of step): stop waiting for a throw here and take the room's
      if (phase === 'aim') { hideGuide(); press = null; hud.power(null); hud.actions([]); phase = 'wait'; }
      pump();
    },
    dispose() { disposed = true; off(); offHold(); swing(); clock.clear(); if (hud.bumper) hud.bumper(null); hud.banner(null); hud.summary(null); S.remove(root); yard.dispose(); stage.resetMood(); },
  };
}
