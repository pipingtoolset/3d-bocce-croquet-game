// Croquet shots: bringing a ball into play, placing it after a hit, launching the three kinds of shot, and playing a move
// through to rest. Pure: no drawing and no DOM, so a phone, a bot and the tests all play a move the same way.
import { R, MASS, START, LAWN, MALLET_HEAD, STAKES, speedFor, inBounds, outOfBounds } from './course.js';
import { netGateRuns } from '../common/world.js';
import { resolveStroke } from './rules.js';

/** @typedef {import('../common/world.js').World} World */
/** @typedef {import('../common/world.js').Ball} Ball */
/** @typedef {{by:number, a:number, p:number, from:{x:number,z:number}, k?:'foot'|'roll', o?:number, s?:number}} Move
 * by: the striker's ball. a: aim in degrees. p: pull 0..1. from: where the striker's ball lies. k: a send, foot on or
 * no foot. o: the ball being sent. s: side spin from a pullback off the line, -1..1 (positive curls left); a plain shot
 * only: a send is played exactly as Coop's house rules have it, with no spin on either ball. */

// A send: the launch speeds as shares of a normal shot's speed at the same pull.
// Foot on: the striker's ball is pinned, so nearly all of the swing goes into the other ball.
export const FOOT_SHARE = 0.9;
// No foot: both balls roll down the line, the sent ball about three times as far.
export const ROLL_SHARE = { other: 0.85, striker: 0.5 };

const TOUCH = 0.0005;    // the gap between two balls placed touching, m
const RUN_OFF = 2.5;     // a ball this far past the boundary is stopped where it is, m
const STEP = 5;          // placing steps round a ball in turns of this many degrees
const D2R = Math.PI / 180;

// Side spin from the power pull: a pull straight down the screen (down the line of aim) is straight; a pull that leans
// off it puts spin on the ball, like a mallet swung across the line. Slingshot sense: pulled back to the right, the ball
// curls left. Within SPIN_DEAD degrees of straight there is none, so an ordinary wobble of the finger costs nothing; at
// SPIN_FULL degrees and beyond it is full. A pull shorter than SPIN_MIN_PX has no direction worth reading yet.
export const SPIN_DEAD = 6, SPIN_FULL = 30, SPIN_MIN_PX = 12;
/** The spin (-1..1, positive curls left) for a pull of px across and py down the screen, in pixels. */
export function spinFor(px, py) {
  if (!(py >= SPIN_MIN_PX) || !Number.isFinite(px)) return 0;
  const off = Math.atan2(px, py) / D2R, m = Math.abs(off);
  if (m <= SPIN_DEAD) return 0;
  return Math.round(Math.sign(off) * Math.min(1, (m - SPIN_DEAD) / (SPIN_FULL - SPIN_DEAD)) * 100) / 100;
}

/** Unit vector on the lawn for a heading in degrees: 0 looks up the lawn (+z), positive turns toward +x. */
export const dir = deg => ({ x: Math.sin(deg * D2R), z: Math.cos(deg * D2R) });

/**
 * Ball id comes into play in front of the start stake, beside any ball already lying there.
 * @param {{players:{inPlay:boolean}[]}} s @param {World} world @param {number} id @returns {Ball}
 */
export function enter(s, world, id) {
  let x = START.x;
  while (world.balls.some(o => o.id !== id && Math.hypot(o.x - x, o.z - START.z) < 2 * R + 0.01)) x += 2 * R + 0.02;
  let b = world.get(id);
  if (b) { b.x = x; b.z = START.z; } else b = world.add(id, x, START.z, R, MASS);
  s.players[id].inPlay = true;
  return b;
}

/** Would ball b at (x, z) be clear of every other ball, wire and stake (and, if asked, wholly inside the lawn)? */
function clear(world, b, x, z, inLawn) {
  if (inLawn && (Math.abs(x) > LAWN.half - b.r || z < b.r || z > LAWN.len - b.r)) return false;
  if (world.balls.some(o => o !== b && Math.hypot(o.x - x, o.z - z) < o.r + b.r)) return false;
  return !world.posts.some(p => Math.hypot(p.x - x, p.z - z) < p.r + b.r);
}
/** Put b at distance d from o on the heading deg; if that spot is taken, step round o, left and right in turn, to the nearest that is free. */
function around(world, b, o, d, deg, inLawn) {
  for (let k = 0; k <= 180; k += STEP) for (const turn of k ? [k, -k] : [0]) {
    const u = dir(deg + turn), x = o.x + u.x * d, z = o.z + u.z * d;
    if (clear(world, b, x, z, inLawn)) { b.x = x; b.z = z; return deg + turn; }
  }
  const u = dir(deg); b.x = o.x + u.x * d; b.z = o.z + u.z * d; return deg;   // nowhere is free (it does not happen on this course)
}

/**
 * For a send: the striker's ball touching the other, behind it on the line of aim. If a third ball, a wire or a stake is
 * in that spot the aim steps round to the nearest line that is free. The striker's ball may sit a few inches past the
 * boundary when the other ball lies right on it (it is brought in after the shot, like any ball off the lawn). Not on a
 * lawn with a curb round it (world.walls): no ball can be set down in the concrete, so there the aim steps round as well.
 * @param {World} world @param {Ball} striker @param {Ball} other @param {number} aimDeg @returns {number} the aim used
 */
export function placeAgainst(world, striker, other, aimDeg) {
  return around(world, striker, other, other.r + striker.r + TOUCH, aimDeg + 180, !!world.walls) - 180;
}

/**
 * The striker's ball a mallet head clear of the other, on the side sideDeg points to from the other ball. If that spot is
 * off the lawn or on a ball, a wire or a stake the side steps round to the nearest that is free.
 * @param {World} world @param {Ball} striker @param {Ball} other @param {number} sideDeg @returns {number} the side used
 */
export function placeMalletHead(world, striker, other, sideDeg) {
  return around(world, striker, other, other.r + striker.r + MALLET_HEAD, sideDeg, true);
}

/** The speed the sent ball leaves at, for a pull of 0..1. @param {number} power @param {'foot'|'roll'} kind */
export const sendSpeed = (power, kind) => (kind === 'foot' ? FOOT_SHARE : ROLL_SHARE.other) * speedFor(power);

/**
 * Start a shot: the striker's ball goes to where it was played from, then the swing. A normal shot strikes the striker's
 * ball. A send strikes the other ball down the line of aim, and the striker's ball too when there is no foot on it.
 * @param {World} world @param {Move} move
 */
export function launch(world, move) {
  world.events = [];
  const b = world.get(move.by), u = dir(move.a), v = speedFor(move.p);
  b.x = move.from.x; b.z = move.from.z;
  if (!move.k) { world.strike(b, u.x * v, u.z * v, move.s || 0); return; }
  const o = world.get(move.o), vo = sendSpeed(move.p, move.k);
  world.strike(o, u.x * vo, u.z * vo);
  if (move.k === 'roll') { const vs = ROLL_SHARE.striker * v; world.strike(b, u.x * vs, u.z * vs); }
}

/**
 * Roll the world on by up to that many steps. A ball well past the boundary is stopped where it is (it is brought in
 * once everything is at rest). Checked every step, so the result does not depend on how the steps are shared out.
 * @param {World} world @param {number} steps @returns {boolean} whether anything still moves
 */
export function advance(world, steps) {
  for (let i = 0; i < steps && world.moving; i++) {
    world.step();
    for (const b of world.balls) if (b.moving && (Math.abs(b.x) > LAWN.half + RUN_OFF || b.z < -RUN_OFF || b.z > LAWN.len + RUN_OFF)) { b.vx = b.vz = 0; b.skid = 0; b.moving = false; }
  }
  return world.moving;
}

/**
 * Balls off the lawn come back a mallet head inside the boundary, clear of any ball already there.
 * @param {World} world @returns {(number|string)[]} the ids of the balls that were moved
 */
export function bringIn(world) {
  const moved = world.balls.filter(b => outOfBounds(b));
  for (const b of moved) {
    inBounds(b); const along = Math.abs(b.x) > LAWN.half - MALLET_HEAD - 0.001 ? 'z' : 'x'; let n = 0;
    while (n++ < 16 && world.balls.some(o => o !== b && Math.hypot(o.x - b.x, o.z - b.z) < o.r + b.r + 0.005)) b[along] += (b[along] < (along === 'z' ? LAWN.len / 2 : 0) ? 1 : -1) * (2 * R + 0.01);
  }
  return moved.map(b => b.id);
}

/**
 * Take the balls of players who have gone out off the lawn.
 * @param {{players:{finished:boolean}[]}} s @param {World} world @returns {(number|string)[]} the ids removed
 */
export function removeOut(s, world) {
  const out = world.balls.filter(b => s.players[b.id]?.finished).map(b => b.id);
  if (out.length) world.balls = world.balls.filter(b => !out.includes(b.id));
  return out;
}

/**
 * Where a ball that has just hit the far stake is set down (Coop, 2026-12-31): a mallet head to the left of the stake as
 * the player faces home, level with it. A right-handed player stands on the left of the line of aim, so from here they
 * stand clear of the stake with an open shot back at the wicket in front of it. Left facing home is -x (course.js: the
 * right-hand side going out).
 */
export const STAKE_SPOT = { x: STAKES.turn.x - MALLET_HEAD, z: STAKES.turn.z };
/**
 * Set these balls down beside the far stake, in the order given: on STAKE_SPOT, or a ball's width further left for each
 * ball already lying there.
 * @param {World} world @param {(number|string)[]} ids @returns {(number|string)[]} the ids of the balls set down
 */
export function setByStake(world, ids) {
  const set = [];
  for (const id of ids) {
    const b = world.get(id); if (!b) continue;
    b.x = STAKE_SPOT.x; b.z = STAKE_SPOT.z; let n = 0;
    while (n++ < 16 && world.balls.some(o => o !== b && Math.hypot(o.x - b.x, o.z - b.z) < o.r + b.r + 0.005)) b.x -= 2 * R + 0.01;
    set.push(id);
  }
  return set;
}

/** Where every ball came to rest, and which are off the lawn: what the rules need besides the events (USCA 4.1, 8.1). @param {World} world */
export function lieOf(world) {
  const at = {}; for (const b of world.balls) at[b.id] = { x: b.x, z: b.z };
  return { at, off: world.balls.filter(b => outOfBounds(b)).map(b => b.id) };
}
/**
 * A shot has come to rest: score it through the rules, take off any ball that went out, set a ball that hit the far stake
 * down beside it, and bring in any ball that left the lawn. The phone, the bot and a replay all finish a shot here, so
 * they agree.
 * @param {object} s the match @param {World} world
 * @returns {{result: ReturnType<typeof resolveStroke>, removed: (number|string)[], moved: (number|string)[]}}
 */
export function finish(s, world) {
  const result = resolveStroke(s, netGateRuns(world.events), lieOf(world));
  const removed = removeOut(s, world);
  setByStake(world, result.atStake);
  return { result, removed, moved: bringIn(world) };
}
/**
 * Play a move from the swing to the score: launch it, roll everything to rest (30 s at most), then finish it.
 * @param {object} s the match @param {World} world @param {Move} move
 * @returns {{result: ReturnType<typeof resolveStroke>, moved: (number|string)[]}} moved: the balls brought back onto the lawn
 */
export function playMove(s, world, move) {
  launch(world, move);
  advance(world, Math.round(30 / world.dt)); world.halt();
  const { result, moved } = finish(s, world);
  return { result, moved };
}
