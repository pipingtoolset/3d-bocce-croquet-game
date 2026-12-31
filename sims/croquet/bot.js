// The croquet bot: what a ball with no person on it does on its shot. Pure: no drawing and no DOM.
//
// It lists a few shots worth trying, plays each one on a copy of the match (the same physics as the real thing, with a
// perfect swing), keeps the one that comes out best, and then swings it with error, as a person would (swingError).
//
// What it weighs, in the spirit of six-wicket tactics played under Coop's house rules:
//   its own wickets and stakes first; where its ball stops for the next one;
//   a hit for what it leads to: each other ball earns one more shot (or a send) once in a turn, so a shot that hits a
//   ball is worth what the bot would make of that shot, less the odds of missing the ball and the cost of a longer next
//   shot (hitWorth). A ball out of its way is not worth going for; one on its way, or an opponent's ball worth sending, is;
//   while the turn goes on, a ball it has not used yet lying near where it stops (a pivot or pioneer to keep a break going);
//   when the turn ends, not leaving its ball close to an opponent's (who would send it away) and not losing a bonus shot by
//   running a ball off the lawn (USCA 8.1); half a wicket for a ball stopped in the jaws (it finishes next shot, USCA 4.1).
// It knows which balls it has used this turn (each earns the choice once, and a used ball is not worth hitting again: Coop's
// rule, back on 2026-12-31 in place of one hit a turn) and that a hit is worth nothing before its ball has run wicket 1
// (USCA 5.3). It values a hit by the plain shot it earns and does not count on a second hit after it (hitWorth).
// After a hit it can lie, take a mallet head, send an opponent away with a foot on (or with no foot, its own ball rolling
// on toward its wicket: a split), or send a stranded partner on its way.
// In Teams, on the way down to the far stake, everyone plays alone: a bot goes only for a ball on its way to its wicket,
// for the extra shot, and never sends (alone). The sending waits for the way back, when the teams are set.
// With the sides set (the way back in Teams, a Race, doubles) its wickets still come first: it leaves its way for a ball
// only to send it, and only when that ball is close (SEND_REACH).
// With only the home stake left and a partner still running wickets, it holds off the stake and stays in the game
// (holding): it sends opponents away, first the ball that a side near to going out is waiting on (standing, threat),
// sends its partner on, and waits by its partner's wicket.
// It reads the grade of Coop's backyard as a person reads a putt: a shot at its wicket or a stake is aimed off by however
// far the slope carries the ball (aimThrough), and a lay-up is aimed and weighted to stop on its spot (layTo).
import { SEQ, WICKETS, STAKES, WICKET, R, makeWorld, reach } from './course.js';
import { partnerOf, chooseAfterHit } from './rules.js';
import { enter, launch, placeAgainst, placeMalletHead, playMove } from './shots.js';

/** @typedef {import('../common/world.js').World} World */
/** @typedef {import('./shots.js').Move} Move */
/** @typedef {{x:number, z:number}} Spot */
/** @typedef {{a:number, p:number, from:Spot, score:number, option:string|null, k?:'foot'|'roll', o?:number, value?:number}} Pick a shot with a perfect swing, how good it came out, and the choice after a hit it follows (a send's value: its score counted as a plain shot's is, for hitWorth) */
/** @typedef {{a:number, p:number, ball?:number}} Shot an aim and a pull, and the ball it is aimed at, if any */

// The error on a bot's swing (swingError). AIM_ERR: degrees, POWER_ERR: share of a full pull, SPIN_ERR: side spin. Each
// is the spread of a bell-shaped error (the mean of three uniform draws, so most swings are close and few are far), and one
// swing in MISHIT_ODDS is a mishit with MISHIT times the spread. Tuned 2026-12-13 so bots make 10 percent fewer of the
// wickets, stakes and hits they set out to make than with the old flat +/-1.2 deg, +/-0.06 swing, on the same lawns and
// the same random draws: 88.9 percent of them before, 80.3 after, -9.6 percent (494 shots from 600 lawn positions in
// all-bot Teams games, 8 draws each). The long, quick turf magnifies an error more than the grass does (-12 percent
// there, -7 in the yard). test/croquet-bot.test.js holds it between -5 and -15 percent.
// Aim and pull widened by a fifth on 2026-12-19 (2.9 deg and 0.115 before), when bots on the way down in Teams stopped
// going after balls out of their way (alone): the shots they set out to make got easier, so the same swing read only
// -4.3 percent (0.957 in the test); this brings it back to -10 (0.900), and all-bot games back near the length they had.
export const AIM_ERR = 3.48, POWER_ERR = 0.138, SPIN_ERR = 0.15, MISHIT_ODDS = 0.08, MISHIT = 2.5;
// What the bot believes its aim is good for when it decides whether to shoot at a wicket (the old swing, so it still takes
// on the wickets it used to and misses a few more of them).
const PLAN_AIM_ERR = 1.2;

const APPROACH = 0.9;            // a ball lines up for a wicket this far in front of it, m
const PAST = [0.5, 1.0, 1.6];    // a shot at a wicket or stake is hit to stop this far beyond it, m
const PAST_SHORT = [0.3, 0.5];   // its last wicket, when it is to stay in the game: the home stake is 1 m behind it
const MAX_ANGLE = 35;            // it shoots at a wicket only from within this many degrees of the wicket's line,
const MIN_CHANCE = 0.45;         // and only when a swing with its usual error would get through about this often
const HIT_RANGE = 6, HIT_PAST = 1.5, HIT_MOST = 4;   // it shoots at balls within 6 m, hit to stop 1.5 m beyond, the nearest four
const SEND_PULL = 0.9;           // how hard it sends a ball away
const SEND_NEAR = 2;             // it sends an opponent lying this close to where that ball wants to be, m,
const NO_GOOD = -9;              // or when its own best shot scores worse than this (it would stop over 3 m from where it wants to be)
const MIN_PULL = 0.04;           // the lightest swing the game plays
// Teams, on the way down: a ball is on the bot's way if going by it adds no more than this to the trip to where the bot
// lines up for its wicket (or to the far stake): 2 ft, or 15 percent of the trip if that is more (onWay)
const DETOUR = 0.6, DETOUR_SHARE = 0.15;
const SEND_REACH = 3;            // with the sides set, it leaves its way only for a ball it would send, and only this close, m
const D2R = Math.PI / 180, GAP = WICKET.width - 2 * WICKET.wire;
const FAR = SEQ.findIndex(t => t.type === 'stake' && t.post === 'turn'), HOME = SEQ.length - 1;
// Holding off the home stake (holding): it waits this far beside the spot its partner will line up on; where it waits
// counts 0.3 a metre (a tenth of what a ball's own way to its wicket counts, so a send worth making comes first); going
// out while its partner still has a wicket to run costs this much; and it goes round the stake by twice this, m.
const WAIT_BESIDE = 0.5, WAIT_V = 0.3, GONE_EARLY = 150, ROUND_STAKE = 0.3, HUNT_ODDS = 0.5;

/** A small repeatable random source (mulberry32): the same seed gives the same numbers, each in [0, 1). @param {number} seed */
export function seeded(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const headingTo = (from, to) => Math.atan2(to.x - from.x, to.z - from.z) / D2R;
const spotOf = b => ({ x: b.x, z: b.z });
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * Teams, on the way down (Coop, 2026-12-19): everyone plays alone as far as the far stake, and the order the balls reach
 * it sets the partners, so any ball on the lawn may yet be this one's partner. Until its own ball has hit the far stake a
 * bot takes a hit only on its way to its wicket, for the extra shot, and never sends. On the way back, with the teams set,
 * it goes for balls and sends them as before.
 */
const alone = (s, id) => s.mode === 'teams' && s.players[id].next <= FAR;
/**
 * Holding off the home stake (Coop, 2026-12-31: bots went out of the game instead of sending people or helping their
 * teammate through the course). Where balls have partners (Teams, doubles), a ball with only the home stake left stays in
 * the game while its partner still has a wicket to run: out, it has no more turns, and its partner plays on alone against
 * two. In, it spends its turns sending opponents away and helping its partner on (holdShots). It goes for the stake once
 * its partner has only the stake left too, or is out. In Teams its partner may not be set yet (the leader's partner is
 * the last ball to reach the far stake): it is behind for certain, so the ball holds then as well.
 */
function holding(s, id) { return s.players[id].next === HOME && staysIn(s, id); }
/**
 * Should ball id stay in the game for now, whatever it is going for: has it a partner (set or still to come) with a wicket
 * left to run? A ball on its last wicket runs it without rolling on into the home stake, 3 ft behind it.
 */
function staysIn(s, id) {
  const p = s.players[id];
  if (!p || p.finished || (s.mode !== 'teams' && !s.doubles)) return false;
  const mate = partnerOf(s, id);
  return mate === null || (!s.players[mate].finished && s.players[mate].next < HOME);
}
/**
 * Is ball oid on the other side for certain? Not this ball's partner; and in Teams, while this ball's partner is not set
 * yet, only a ball that has already hit the far stake (the partner will be one of those that have not).
 */
function foe(s, me, oid) {
  const mate = partnerOf(s, me);
  return oid !== me && oid !== mate && (mate !== null || s.doubles || s.players[oid].rank !== null);
}
/**
 * Where a ball holding off the home stake waits: beside the spot its partner will line up on for its next wicket, on the
 * side it comes from. A ball there is one its partner can hit for a shot and a mallet head in front of the wicket, and
 * it is on hand to send its partner on. With no partner set yet, it stays where it lies.
 * @returns {Spot}
 */
function waitSpot(s, me, here) {
  const mate = partnerOf(s, me), pg = mate === null ? null : goal(s, mate);
  if (!pg || !pg.dir) return here;
  return { x: pg.spot.x + (here.x < pg.spot.x ? -1 : 1) * WAIT_BESIDE, z: pg.spot.z };
}
/** What ball id still has to make, wickets and stakes together (1: only the home stake; 0: it is out). */
const left = (s, id) => (s.players[id].finished ? 0 : SEQ.length - s.players[id].next);
/**
 * Where ball oid's side stands against this ball's own, for a ball holding off the stake (Coop, 2026-12-31: whether to
 * help its partner or to disrupt the other side "depends on where your teammate is at and each partner of the other
 * team"). A side goes out when its slower ball does, so what a side still needs is what its slower ball has left.
 * theirs: what oid's side still needs; ours: what this ball's partner still needs; waitedOn: oid is the ball its side is
 * waiting on (the slower one). A partner not set yet (Teams) is a ball still on its way down: the whole way back to go.
 */
function standing(s, me, oid) {
  const m = partnerOf(s, oid), mate = partnerOf(s, me), unset = SEQ.length - FAR;
  return { theirs: m === null ? Math.max(unset, left(s, oid)) : Math.max(left(s, oid), left(s, m)), ours: mate === null ? unset : left(s, mate), waitedOn: m !== null && left(s, oid) >= left(s, m) };
}
/**
 * How much it matters to set an opponent back, to a ball holding off the stake: more the nearer that ball's side is to
 * going out; in full for the ball its side is waiting on and half for the other (sent away, it loses little); and half
 * as much again when that side is nearer to going out than its own (stopping them comes before helping its partner).
 */
function threat(s, me, oid) {
  const { theirs, ours, waitedOn } = standing(s, me, oid);
  return (1.5 - theirs / SEQ.length) * (waitedOn ? 1 : 0.5) * (theirs < ours ? 1.5 : 1);
}
/** Is ball o on the way from `from` to `to`: does going by it add no more than DETOUR, or DETOUR_SHARE of the trip? */
function onWay(from, o, to) {
  const trip = dist(from, to);
  return dist(from, o) + dist(o, to) - trip <= Math.max(DETOUR, DETOUR_SHARE * trip);
}

/** The pull that rolls a ball that far on the level of that court (a full pull if it cannot go that far). */
function pullFor(metres, court) {
  if (reach(1, court) <= metres) return 1;
  let lo = 0, hi = 1;
  for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (reach(mid, court) < metres) lo = mid; else hi = mid; }
  return Math.max(MIN_PULL, hi);
}

const AIM_TRIES = 4, AIM_WITHIN = 0.003;   // it reads the slope up to 4 times, until the ball passes within 3 mm of the mark
/**
 * The aim that rolls a ball struck from `from` at pull p over the spot `to` (the middle of a wicket, or a stake) on this
 * court. On the level that is straight at it. On a slope the ball bends downhill, so it tries the shot on the bare lawn (no
 * wires, stakes or other balls) and turns its aim by however far to the side of the spot the ball went by, a few times over.
 * @param {string} court @param {Spot} from @param {Spot} to @param {number} p
 */
export function aimThrough(court, from, to, p) {
  const d = dist(from, to), ux = (to.x - from.x) / d, uz = (to.z - from.z) / d;
  let a = headingTo(from, to);
  for (let i = 0; i < AIM_TRIES; i++) {
    const w = makeWorld(court); w.posts = []; w.add(0, from.x, from.z, R, 1);
    launch(w, { by: 0, a, p, from });
    const b = w.get(0); let side = null;
    while (w.moving && w.time < 30) {
      const px = b.x, pz = b.z; w.step();
      const along = (b.x - from.x) * ux + (b.z - from.z) * uz;
      if (along < d) continue;
      // it has drawn level with the spot: how far to the side it goes by (positive: the way a larger aim turns it)
      const back = (px - from.x) * ux + (pz - from.z) * uz, f = along > back ? (d - back) / (along - back) : 1;
      side = (px + (b.x - px) * f - to.x) * uz - (pz + (b.z - pz) * f - to.z) * ux;
      break;
    }
    if (side === null || Math.abs(side) < AIM_WITHIN) break;   // on the mark, or it stops short and there is nothing to read
    a -= Math.atan2(side, d) / D2R;
  }
  return a;
}

const LAY_TRIES = 4, LAY_WITHIN = 0.03;   // it reads the slope for a lay-up up to 4 times, until the ball stops within 3 cm of the spot
/**
 * The aim and pull that roll a ball struck from `from` to a stop on the spot `to` (a lay-up: where it wants to lie for its
 * wicket). On the level that is straight at it with the pull for that far. On a slope the ball bends downhill and runs
 * long or short, so it tries the shot on the bare lawn (no wires, stakes or other balls), turns its aim by however far off
 * line the ball stopped and lengthens or shortens the pull by how far it went, a few times over. On the level the first
 * try stops on the spot and nothing changes.
 * @param {string} court @param {Spot} from @param {Spot} to @returns {Shot}
 */
export function layTo(court, from, to) {
  const d = Math.max(0.1, dist(from, to)), line = headingTo(from, to);
  let a = line, roll = d, p = pullFor(roll, court);
  for (let i = 0; i < LAY_TRIES; i++) {
    const w = makeWorld(court); w.posts = []; w.add(0, from.x, from.z, R, 1);
    launch(w, { by: 0, a, p, from });
    while (w.moving && w.time < 30) w.step();
    const b = w.get(0), went = dist(from, b);
    if (dist(b, to) < LAY_WITHIN || went < 0.01) break;
    let off = headingTo(from, b) - line; off -= 360 * Math.round(off / 360);
    a -= off; roll = clamp(roll * d / went, 0.05, 60); p = pullFor(roll, court);
  }
  return { a, p };
}

/** What ball id is going for: the wicket or stake itself (at), and the spot it wants to lie on for it (a stake: the stake). */
function goal(s, id) {
  const t = SEQ[s.players[id].next]; if (!t) return null;
  if (t.type === 'stake') return { at: STAKES[t.post], spot: STAKES[t.post], dir: 0 };
  const w = WICKETS.find(k => k.id === t.gate);
  return { at: w, spot: { x: w.x, z: w.z - t.dir * APPROACH }, dir: t.dir };
}

/** A copy of the lawn with every ball where it lies. @param {World} world @returns {World} */
function copyOf(world, court) {
  const w = makeWorld(court);
  for (const o of world.balls) w.add(o.id, o.x, o.z, o.r, o.m);
  return w;
}

/**
 * The plain shots worth trying with the striker's ball lying at from: each is an aim and a pull. balls: also the shots at
 * another ball (false for the quick look after a hit, which is at its own wicket or stake only). @returns {Shot[]}
 */
function plainShots(s, world, court, from, balls = true) {
  const me = s.turn, g = goal(s, me), shots = [];
  if (holding(s, me)) return holdShots(s, world, court, from, balls);
  const at = (to, extra) => ({ a: headingTo(from, to), p: pullFor(Math.max(0.1, dist(from, to) + extra), court) });
  const through = (to, extra) => { const p = pullFor(Math.max(0.1, dist(from, to) + extra), court); return { a: aimThrough(court, from, to, p), p }; };
  if (g && !g.dir) for (const e of PAST) shots.push(through(g.at, e));   // a stake: at it, allowing for the slope
  else if (g) {
    const ahead = g.dir * (g.at.z - from.z), d = dist(from, g.at), angle = Math.atan2(Math.abs(g.at.x - from.x), ahead) / D2R;
    const room = (GAP * Math.cos(angle * D2R) - 2 * R) / 2;   // the play each side of the ball as it goes through
    // (its last wicket, with a partner still running wickets: short, to stop well before the home stake behind it)
    if (ahead > R && angle <= MAX_ANGLE && room / (d * Math.tan(PLAN_AIM_ERR * D2R)) >= MIN_CHANCE) for (const e of s.players[me].next === HOME - 1 && staysIn(s, me) ? PAST_SHORT : PAST) shots.push(through(g.at, e));
    else {   // no shot at the wicket from here: go and lie in front of it (or just to the side, if the wicket is in the way)
      // each read for the slope (layTo): on the spot, an eighth short of it, and beside it
      const side = from.x < g.at.x ? -1 : 1, short = { x: from.x + 0.88 * (g.spot.x - from.x), z: from.z + 0.88 * (g.spot.z - from.z) };
      shots.push(layTo(court, from, g.spot), layTo(court, from, short), layTo(court, from, { x: g.spot.x + side * 0.6, z: g.spot.z }));
    }
  }
  // a ball it has not used this turn is worth hitting, once its own ball is in the game (through wicket 1).
  // Only a ball on its way to where it wants to be (onWay); and, once the sides are set (not alone), a ball within
  // SEND_REACH that it might send after the hit: its partner, or an opponent lying close to where that ball wants to be
  const sendable = o => { const og = goal(s, o.id); return partnerOf(s, me) === o.id || (og && dist(o, og.spot) <= SEND_NEAR); };
  const worthAiming = alone(s, me) ? o => !!g && onWay(from, o, g.spot) : o => !g || onWay(from, o, g.spot) || (sendable(o) && dist(from, o) <= SEND_REACH);
  const near = !balls || s.players[me].next === 0 ? [] : world.balls.filter(o => o.id !== me && !s.hit.includes(o.id) && dist(from, o) <= HIT_RANGE && worthAiming(o))
    .sort((p, q) => dist(from, p) - dist(from, q) || p.id - q.id).slice(0, HIT_MOST);
  for (const o of near) shots.push({ ...at(o, HIT_PAST), ball: o.id });
  if (!shots.length) shots.push({ a: 0, p: 0.3 });
  return shots;
}

/**
 * The shots of a ball holding off the home stake (holding): to go and wait (waitSpot), or at a ball it has not used this
 * turn and would send: an opponent that still has somewhere to go, or its partner lying well short of its wicket.
 * Never at the stake. @returns {Shot[]}
 */
function holdShots(s, world, court, from, balls) {
  const me = s.turn, mate = partnerOf(s, me), spot = waitSpot(s, me, from), shots = [layTo(court, from, spot)];
  // the home stake on the line to where it waits: a way round it on either side (the shot is tried, and one that hits the stake loses)
  const d = dist(from, spot), ux = d > 0 ? (spot.x - from.x) / d : 0, uz = d > 0 ? (spot.z - from.z) / d : 0, st = STAKES.start;
  const along = (st.x - from.x) * ux + (st.z - from.z) * uz, across = (st.x - from.x) * uz - (st.z - from.z) * ux;
  if (along > 0 && along < d && Math.abs(across) < ROUND_STAKE) for (const side of [-1, 1]) shots.push(layTo(court, from, { x: st.x + side * 2 * ROUND_STAKE * uz, z: st.z - side * 2 * ROUND_STAKE * ux }));
  // lying close by the stake: straight away from it, which cannot touch it
  const off = dist(from, st);
  if (off > 0 && off < 1) shots.push(layTo(court, from, { x: from.x + (from.x - st.x) / off, z: from.z + (from.z - st.z) / off }));
  if (!balls) return shots;
  const sendable = o => { const og = goal(s, o.id); return !!og && (o.id === mate ? dist(o, og.spot) > SEND_NEAR : foe(s, me, o.id)); };
  // the ball a side nearer to going out than its own is waiting on: it goes for that one from further off, as far as it
  // still counts on hitting it about every other time (HUNT_ODDS: about 29 ft)
  const hunted = o => { if (o.id === mate || !foe(s, me, o.id)) return false; const st = standing(s, me, o.id); return st.waitedOn && st.theirs < st.ours && hitOdds(dist(from, o)) >= HUNT_ODDS; };
  const near = world.balls.filter(o => o.id !== me && !s.hit.includes(o.id) && sendable(o) && (dist(from, o) <= HIT_RANGE || hunted(o)))
    .sort((p, q) => Number(hunted(q)) - Number(hunted(p)) || dist(from, p) - dist(from, q) || p.id - q.id).slice(0, HIT_MOST);
  for (const o of near) shots.push({ a: headingTo(from, o), p: pullFor(Math.max(0.1, dist(from, o) + HIT_PAST), court), ball: o.id });
  return shots;
}

/** Play a move on a copy of the match, after the choice it follows (if any). Returns the copies and what happened. */
function tryMove(s, world, court, move, option) {
  const c = structuredClone(s), w = copyOf(world, court);
  if (option) chooseAfterHit(c, option);
  return { c, w, ...playMove(c, w, move) };
}

const PIVOT = 3, PIVOT_V = 10;       // a ball not yet used, within 3 m of where the ball stops while the turn goes on: up to +10
const EXPOSED = 2.5, EXPOSED_V = 8;  // its ball left within 2.5 m of an opponent's when the turn ends: up to -8 each
const HALF_WICKET = 45;              // stopped in the jaws of its wicket: half the worth of running it
const LOST_BONUS = 60;               // ran a wicket or the far stake but put a ball off the lawn, which ends the turn
// A hit has to leave the bot this much better off than playing on without it (3 a metre where its ball stops): the shot
// it earns starts where the other ball lay, usually further from where it wants to be than its own ball was, and the bot
// plans that shot with a perfect swing.
const HIT_COST = 6;
const MISS_BY = 1;                   // a miss, for hitWorth: the line passes this many degrees outside the edge of the ball

/**
 * How good a result is for the striker: its own wickets and stakes, where its ball stops, and who else got on. A hit is
 * not counted here: a shot that hits a ball is scored by hitWorth, for what the hit leads to.
 * hold: for a ball that should stay in the game as the shot is played (staysIn), { spot: where it waits if it is holding
 * off the home stake, else null } (holdOf); null for any other ball.
 */
function worth(t, me, hold = null) {
  const { c, w, result, moved } = t, b = w.get(me), g = goal(c, me);
  let v = 100 * (result.wickets + (result.stake ? 1 : 0));
  if (c.winner && c.winner.includes(me)) v += 1000;
  if (hold && c.players[me].finished) v -= 100 + GONE_EARLY;   // out, with its partner still running wickets
  // holding off the home stake (or it has just run its last wicket and holds from now on): where it waits is what counts
  const wait = hold && b ? hold.spot ?? (holding(c, me) ? waitSpot(c, me, b) : null) : null;
  if (wait) v -= WAIT_V * dist(b, wait);
  else if (b && g && !(hold && hold.spot)) v -= 3 * dist(b, g.spot);
  if (moved.includes(me)) v -= 30;
  if (c.players[me] && c.players[me].begun) v += HALF_WICKET;
  if (result.offEnds && (result.wickets || result.stake)) v -= LOST_BONUS;
  for (const id of result.others) v += partnerOf(c, id) === me ? 15 : -15;
  if (!b || c.phase === 'over') return v;
  const others = w.balls.filter(o => o.id !== me && c.players[o.id] && !c.players[o.id].finished);
  if (!result.turnOver && c.turn === me) {   // the break goes on: a fresh ball close by is the next shot after this one
    if (c.players[me].next > 0 && c.phase === 'stroke') {
      const near = others.filter(o => !c.hit.includes(o.id)).reduce((m, o) => Math.min(m, dist(b, o)), Infinity);
      if (near < PIVOT) v += PIVOT_V * (1 - near / PIVOT);
    }
  } else {                                      // the turn is over: do not leave the ball where an opponent can use it
    const mate = partnerOf(c, me);
    for (const o of others) if (o.id !== mate && c.players[o.id].inPlay) { const d = dist(b, o); if (d < EXPOSED) v -= EXPOSED_V * (1 - d / EXPOSED); }
  }
  return v;
}

/** What worth needs to know of a ball that should stay in the game, as it plays from `from`: where it waits, if it is holding off the home stake. Null for any other ball. */
const holdOf = (s, from) => (staysIn(s, s.turn) ? { spot: holding(s, s.turn) ? waitSpot(s, s.turn, from) : null } : null);

/**
 * The best plain shot from a spot, tried after the choice it follows (if any). A shot that runs its wicket or reaches its
 * stake comes before any that does not, whatever the scores: it earns the next shot and keeps the balls it has not used
 * in hand, which hitWorth, looking one shot past a hit, would otherwise not see. quick: the look after a hit, for
 * hitWorth: no shot at another ball, and a ball met on the way is not looked past (so the look ends there, however many
 * balls are still unused). @returns {Pick}
 */
function bestPlain(s, world, court, from, option, quick = false) {
  let best = null, bestMade = false;
  const hold = holdOf(s, from);
  for (const shot of plainShots(s, world, court, from, !quick)) {
    const move = { by: s.turn, a: shot.a, p: shot.p, from }, t = tryMove(s, world, court, move, option);
    // (a ball that should stay in the game has made nothing by a shot that puts it out: that one is left to its score)
    const made = (t.result.wickets > 0 || !!t.result.stake) && !(hold && t.c.players[s.turn].finished);
    if (bestMade && !made) continue;   // it cannot come first, so it is not worth scoring (the wicket shots are tried first)
    const score = !quick && t.c.phase === 'choose' && t.c.turn === s.turn ? hitWorth(s, world, court, shot, move, option, t) : worth(t, s.turn, hold);
    if (!best || (made && !bestMade) || (made === bestMade && score > best.score)) { best = { a: shot.a, p: shot.p, from, score, option }; bestMade = made; }
  }
  return best;
}

/**
 * What a shot that hits a ball is worth. The hit earns one more shot (or a send), so it is worth the shot the bot would
 * then play (a quick look with decide: a shot at its own wicket or stake, never at another ball it has not used, so a
 * second hit is a bonus it does not count on and the look is one shot deep), less HIT_COST. When the shot is aimed at
 * that ball, the bot may miss it (hitOdds); a miss is scored as a shot that passes the ball by on either side and stops,
 * with the turn over. t is the shot played with a perfect swing.
 */
function hitWorth(s, world, court, shot, move, option, t) {
  const me = s.turn, next = decide(t.c, t.w, court, true);
  let v = 100 * (t.result.wickets + (t.result.stake ? 1 : 0)) + (next.value ?? next.score) - HIT_COST;
  for (const id of t.result.others) v += partnerOf(t.c, id) === me ? 15 : -15;
  if (shot.ball === undefined || t.result.hit !== shot.ball) return v;
  const d = dist(move.from, world.get(shot.ball)), odds = hitOdds(d), wide = Math.atan(2 * R / d) / D2R + MISS_BY;
  if (odds >= 1) return v;
  let miss = 0;
  const hold = holdOf(s, move.from);
  for (const side of [-1, 1]) miss += worth(tryMove(s, world, court, { ...move, a: move.a + side * wide }, option), me, hold) / 2;
  return odds * v + (1 - odds) * miss;
}

/**
 * How often the bot believes it hits a ball d metres away, aiming at its middle: the line has to pass within two radii
 * of the middle. It plans a hit as it plans a wicket, as if its aim were PLAN_AIM_ERR either way, evenly spread (the old
 * swing), so it is sure of a ball up to about 14 ft away and less sure beyond. Exported for the test.
 */
export function hitOdds(d) {
  return Math.min(1, Math.atan(2 * R / d) / D2R / PLAN_AIM_ERR);
}

/**
 * The best way to send ball oid. An opponent goes away from what it is going for (straight back or to either side); a
 * partner goes toward its own next target. kind: 'foot' (the striker's ball stays) or 'roll' (it rolls on too, so the
 * striker's own progress counts: a split). @returns {Pick}
 */
function bestSend(s, world, court, oid, kind, option) {
  const me = s.turn, o = world.get(oid), og = goal(s, oid), mine = goal(s, me), mate = partnerOf(s, me) === oid;
  const toward = og ? headingTo(o, og.spot) : 0, away = og ? headingTo(og.at, o) : 0, b0 = world.get(me);
  const lines = mate ? [toward, toward + 15, toward - 15] : kind === 'roll' && mine ? [headingTo(o, mine.spot), away, away + 45, away - 45] : [away, away + 90, away - 90];
  // a ball holding off the home stake weighs an opponent by how near home it is (threat)
  const hold = b0 ? holdOf(s, b0) : null, weight = hold && hold.spot && !mate ? threat(s, me, oid) : 1;
  let best = null;
  for (const line of lines) {
    const scratch = copyOf(world, court), b = scratch.get(me), a = placeAgainst(scratch, b, scratch.get(oid), line), from = spotOf(b);
    for (const p of mate ? [pullFor(Math.max(0.3, dist(o, og.spot)) / (kind === 'foot' ? 0.9 : 0.85), court), SEND_PULL] : [SEND_PULL]) {
      const t = tryMove(s, world, court, { by: me, a, p, from, k: kind, o: oid }, option), after = t.w.get(oid);
      // twice the metres it adds between an opponent and its target, or takes off a partner's
      const sent = og && after ? 2 * weight * (mate ? dist(o, og.spot) - dist(after, og.spot) : dist(after, og.at) - dist(o, og.at)) : 0;
      let score = sent;
      for (const id of t.result.others) score += partnerOf(t.c, id) === me ? 15 : -15;
      if (kind === 'roll') {   // a split: the striker's ball rolls too, so its own progress counts as a plain shot's would
        const mb = t.w.get(me);
        score += 100 * (t.result.wickets + (t.result.stake ? 1 : 0)) + (mine && mb && b0 ? 3 * (dist(b0, mine.spot) - dist(mb, mine.spot)) : 0);
        if (t.result.offEnds || t.moved.includes(me)) score -= 30;
      }
      // value: the same send scored as a plain shot is (where the striker's ball is left, the turn over), plus the ball sent
      if (!best || score > best.score) best = { a, p, from, score, value: worth(t, me, hold) + sent, option, k: kind, o: oid };
    }
  }
  return best;
}

/**
 * The shot the bot would make with a perfect swing, and the choice after a hit that goes with it. quick: a shorter look
 * after a hit, for hitWorth to value a hit before it is made (the mallet head only, not the lie as well, and a send only
 * for an opponent close to where it wants to be). @returns {Pick}
 */
function decide(s, world, court, quick = false) {
  const me = s.turn, here = spotOf(world.get(me));
  if (s.phase !== 'choose') return s.send && world.get(s.send.ball) ? bestSend(s, world, court, s.send.ball, s.send.kind, null) : bestPlain(s, world, court, here, null, quick);
  const oid = s.pending.ball, o = world.get(oid), g = goal(s, me), og = goal(s, oid);
  // where it lies, or a mallet head from the ball it hit, on the side of where it wants to go next
  const scratch = copyOf(world, court), b = scratch.get(me);
  const hold = holdOf(s, here);
  placeMalletHead(scratch, b, scratch.get(oid), hold && hold.spot ? headingTo(o, hold.spot) : g ? headingTo(o, g.spot) : 0);
  const mallet = bestPlain(s, world, court, spotOf(b), 'mallet', quick), lie = quick ? mallet : bestPlain(s, world, court, here, 'lie');
  let pick = mallet.score >= lie.score ? mallet : lie;
  // on the way down in Teams the hit is for its own extra shot only: no send (alone)
  if (alone(s, me)) return pick;
  const mate = partnerOf(s, me) === oid;
  if (hold && hold.spot) {
    // holding off the home stake, the hit is for the send, foot on (its own ball has nowhere to roll to): an opponent
    // away from what it is going for, its partner on toward its wicket if that gains it a yard or more
    if (og && (mate || foe(s, me, oid))) { const send = bestSend(s, world, court, oid, 'foot', 'foot'); if (send.score > pick.score + (mate ? 2 : 0)) pick = send; }
    return pick;
  }
  // an opponent well placed for its own wicket, or no good shot of our own: send it away, foot on, or split with no foot
  if (!mate && og && (dist(o, og.spot) <= SEND_NEAR || (!quick && pick.score < NO_GOOD))) {
    for (const kind of /** @type {const} */ (['foot', 'roll'])) { const send = bestSend(s, world, court, oid, kind, kind); if (send.score > pick.score) pick = send; }
  }
  // a partner stranded far from its wicket, when there is no good shot of our own: send it on its way, foot on
  if (mate && og && dist(o, og.spot) > 2 * SEND_NEAR && pick.score < NO_GOOD) {
    const send = bestSend(s, world, court, oid, 'foot', 'foot');
    if (send.score > -pick.score / 3) pick = send;
  }
  return pick;
}

/** One error on a swing, bell-shaped (the mean of three draws) with the odd mishit. @param {() => number} rng */
function jitter(rng, spread, big) { const u = (rng() + rng() + rng()) / 1.5 - 1; return u * spread * big; }
/**
 * How far a bot's swing strays from the shot it meant: aim (degrees), pull (share of a full pull) and side spin. One
 * mishit roll for the swing, then the three errors. Exported for the accuracy test.
 * @param {() => number} rng @returns {{a:number, p:number, s:number}}
 */
export function swingError(rng) {
  const big = rng() < MISHIT_ODDS ? MISHIT : 1;
  return { a: jitter(rng, AIM_ERR, big), p: jitter(rng, POWER_ERR, big), s: jitter(rng, SPIN_ERR, big) };
}

/**
 * The bot's shot for the ball whose turn it is. It brings the ball into play if it is not yet, makes the choice after a hit
 * (and places the ball for it), and returns the move to play. It does not play it.
 * @param {object} s the match @param {World} world @param {string} court @param {() => number} rng numbers in [0, 1)
 * @returns {Move}
 */
export function botMove(s, world, court, rng) {
  const me = s.turn;
  if (!s.players[me].inPlay || !world.get(me)) enter(s, world, me);
  const pick = decide(s, world, court), b = world.get(me);
  if (pick.option) chooseAfterHit(s, pick.option);
  b.x = pick.from.x; b.z = pick.from.z;
  const e = swingError(rng), a = pick.a + e.a, p = clamp(pick.p + e.p, MIN_PULL, 1), sp = Math.round(clamp(e.s, -1, 1) * 100) / 100;
  // a send carries no spin (Coop's house rules); a plain shot carries what the swing put on it
  return pick.k ? { by: me, a, p, from: pick.from, k: pick.k, o: pick.o } : { by: me, a, p, from: pick.from, ...(sp ? { s: sp } : {}) };
}
