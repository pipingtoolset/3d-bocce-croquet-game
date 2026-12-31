// Nine-wicket croquet by backyard rules: shots, wicket and stake bonuses, what a hit on another ball earns, partners set at
// the far stake, going out at the home stake, and the win. Pure logic: the 3D game (sims/croquet/game.js) plays a shot
// through the physics and hands the events here in the order they happened.
//
// A turn starts with one shot.
//   Running your next wicket in order, the right way: one more shot. It counts once the ball has stopped clear through
//   (USCA 4.1); a ball that stops in the jaws has begun it and finishes it when it next comes to rest clear through.
//   Hitting the far stake in order: one more shot. Bonus shots are not cumulative (USCA 6.1c): two wickets in one shot,
//   or a wicket and the far stake, still give one.
//   A ball that hits the far stake is set down beside it, a mallet head to its left as the player faces home (Coop,
//   2026-12-31; shots.js STAKE_SPOT), whoever knocked it there, so the shot home starts clear of the stake. Only a ball
//   the same shot has already carried on into or through its first wicket home stays where it stopped. A ball set down
//   there has not left the lawn.
//   A ball that goes off the lawn ends the turn (USCA 8.1), unless the striker's ball had hit another ball first, or the
//   shot was a send. It still comes back a mallet head inside (shots.js bringIn).
//   A ball that has not yet run wicket 1 may hit another ball but earns nothing for it (USCA 5.3).
//   Coop's house rules come before USCA wherever they meet: everything below about a hit, the four choices and the
//   foot on the ball is his, and so is each ball earning that once a turn (no USCA deadness carried between turns).
//   Hitting another ball: one thing, the striker's pick (OPTIONS):
//     foot    send it away with a foot on your own ball, which stays put. That is the shot.
//     roll    send it with no foot: both balls roll. That is the shot.
//     mallet  place your ball a mallet head from it and take one shot.
//     lie     leave your ball where it stopped and take one shot.
//   Each other ball earns that once in a turn (Coop's rule, back on 2026-12-31 after two weeks of one hit a turn): a
//   second ball earns the choice too, a ball already hit that turn earns nothing, and a wicket does not reset it.
// Bonus shots replace what was left, they do not pile up.
// A ball knocked through its next wicket or into its next stake by anyone gets the credit; its owner gets no shot for it.
//
// Two games (mode):
//   race   every player for themselves; the first ball to hit the home stake after every wicket wins. With four players a
//          race is doubles: Blue and Black against Red and Yellow, fixed from the start (SIDES). Hitting the home stake puts
//          a ball out, and a side wins when both its balls are out.
//   teams  4, 6 or 8 balls. Everyone plays alone to the far stake; the order they hit it pairs them, first with last,
//          second with second-to-last. Hitting the home stake puts a ball out. A pair wins when both are out.
// A round is once through the order of play (round counts them, for the card at the end of each).
import { SEQ, COLORS, WICKETS, WICKET, R } from './course.js';

export const OPTIONS = ['foot', 'roll', 'mallet', 'lie'];
const FAR = SEQ.findIndex(t => t.type === 'stake' && t.post === 'turn');
/** USCA 4.1: a ball has run its wicket once it lies clear of the wicket's playing side, its centre this far past the line. */
export const CLEAR = R - WICKET.wire;
/** How far a ball at p lies past wicket target t, along the way it is run (m; negative: still in front of the line). */
export function pastWicket(t, p) { const w = WICKETS.find(k => k.id === t.gate); return w ? (p.z - w.z) * t.dir : 0; }

export function newMatch({ names = [], count = names.length || 2, mode = 'race' } = {}) {
  const n = Math.min(COLORS.length, Math.max(1, count)), m = mode === 'teams' ? 'teams' : 'race';
  return { mode: m,
    players: Array.from({ length: n }, (_, i) => ({ id: i, name: names[i] || COLORS[i].name, color: COLORS[i].name, next: 0, inPlay: false, finished: false, rank: null, turnsBegun: i === 0 ? 1 : 0, begun: false })),
    turn: 0, strokes: 1, hit: [], phase: 'stroke', pending: null, send: null, order: [], winner: null, turns: 1, strokesPlayed: 0,
    doubles: m === 'race' && n === 4, round: 1, winSide: null, turnStrokes: 0 };
}
// Doubles (a race of four): Blue and Black against Red and Yellow. A side wins when both its balls are out; a ball that
// gets home first is out of play and its player's turns are skipped.
export const SIDES = [[0, 2], [1, 3]];
export const sideOf = (s, id) => (s.doubles ? id % 2 : null);
export const sideName = (s, side) => SIDES[side].map(i => COLORS[i].name).join(' & ');
export const target = (s, id = s.turn) => SEQ[s.players[id].next] || null;
/** "Wicket 3", "Far stake", "Home stake". */
export function targetName(s, id = s.turn) {
  const t = target(s, id), i = s.players[id].next;
  if (!t) return 'Finished';
  if (t.type === 'stake') return t.post === 'turn' ? 'Far stake' : 'Home stake';
  return `Wicket ${i < 7 ? i + 1 : i}`;   // 1 to 7 going out, 8 to 14 coming home
}
export const wicketsRun = p => SEQ.slice(0, p.next).filter(t => t.type === 'wicket').length;

/** The ball holding each place at the far stake, as far as it is certain: the last place is known once every other is taken. */
function places(s) {
  const n = s.players.length, at = s.order.slice(), left = s.players.filter(p => p.rank === null);
  if (left.length === 1 && n > 1) at[n - 1] = left[0].id;
  return at;
}
/**
 * This ball's partner. Doubles: the other ball of its side, from the start. Teams: the ball in the mirror place at the far
 * stake, once that is certain. A race of two or three: nobody.
 */
export function partnerOf(s, id) {
  if (s.doubles) return SIDES[sideOf(s, id)].find(k => k !== id) ?? null;
  if (s.mode !== 'teams') return null;
  const at = places(s), k = at.indexOf(id);
  if (k < 0) return null;
  const mate = at[s.players.length - 1 - k];
  return mate === undefined || mate === id ? null : mate;
}
/** The pairs that are certain, as [better place, worse place], in order of the better place. */
export function teams(s) {
  if (s.mode !== 'teams') return [];
  const at = places(s), n = s.players.length, out = [];
  for (let k = 0; k < n / 2; k++) { const a = at[k], b = at[n - 1 - k]; if (a !== undefined && b !== undefined && a !== b) out.push([a, b]); }
  return out;
}
/** The winner once ball id has gone out: that ball in a race; in doubles its side and in teams its pair, if the partner is out too. */
function winnerWith(s, id) {
  if (s.mode !== 'teams' && !s.doubles) return [id];
  const pair = s.doubles ? SIDES[sideOf(s, id)] : teams(s).find(t => t.includes(id));
  return pair && pair.every(k => s.players[k].finished) ? [...pair] : null;
}
/**
 * The wickets-run table, best first (ties keep their order). Doubles: the two sides. Teams: the pairs, once every one of
 * them is certain. Otherwise every player alone.
 */
export function standings(s) {
  const pairs = s.doubles ? SIDES : teams(s), sided = s.doubles || (pairs.length > 0 && pairs.length * 2 === s.players.length);
  const rows = sided
    ? pairs.map((ids, side) => ({ side, ids: [...ids], name: ids.map(i => COLORS[i].name).join(' & '), wickets: ids.reduce((a, i) => a + wicketsRun(s.players[i]), 0), home: ids.filter(i => s.players[i].finished).length }))
    : s.players.map(p => ({ side: null, ids: [p.id], name: p.name, wickets: wicketsRun(p), home: p.finished ? 1 : 0 }));
  return rows.map((r, i) => ({ r, i })).sort((a, b) => b.r.wickets - a.r.wickets || a.i - b.i).map(x => x.r);
}

/**
 * Score one shot. events: the physics events in order (gate runs already netted, see netGateRuns):
 *   { type: 'gate', ball, gate, dir }, { type: 'post', ball, post }, { type: 'hit', a, b }  (ball ids are player ids).
 * lie: where the balls came to rest ({ at: { [id]: {x, z} }, off: ids off the lawn }, shots.js lieOf). Without it every
 * ball through a wicket's line counts as clear through it, and no ball is off the lawn.
 * Returns what happened, for the HUD: wickets and stake are the striker's own; hit is the ball the striker hit (or null);
 * others are balls knocked on to their next target; ranked reached the far stake and out went out, in the order it happened;
 * begun stopped in the jaws of their wicket; early is a ball hit before the striker had run wicket 1, and spent one hit
 * again after it had earned its choice this turn (neither earns anything);
 * atStake hit the far stake and are to be set down beside it (shots.js finish does that);
 * off went off the lawn, and offEnds says that ended the turn.
 */
export function resolveStroke(s, events, lie = null) {
  if (s.phase !== 'stroke') throw new Error('not waiting for a shot');
  const me = s.turn, out = { wickets: 0, stake: null, hit: null, others: [], ranked: [], out: [], turnOver: false, earned: 0, begun: [], early: null, spent: null, atStake: [], off: [], offEnds: false };
  // In a send the two balls start in contact, so touching that ball again is not a new hit.
  const sent = s.send ? s.send.ball : null, sending = !!s.send, at = lie ? lie.at : null;
  s.strokesPlayed += 1; s.turnStrokes = (s.turnStrokes ?? 0) + 1; s.send = null;
  /** Ball q has made target t (kind: 'gate' or 'post'). */
  const score = (q, t, kind) => {
    if (q.next === FAR) { q.rank = s.order.length; s.order.push(q.id); out.ranked.push(q.id); }
    q.next += 1; q.begun = false;
    if (q.next >= SEQ.length) {
      q.finished = true; out.out.push(q.id);
      if (s.winner === null) { s.winner = winnerWith(s, q.id); if (s.winner !== null && s.doubles) s.winSide = sideOf(s, q.id); }
    }
    if (q.id === me) { if (kind === 'gate') out.wickets += 1; else out.stake = t.post; }
    else out.others.push(q.id);
  };
  for (const e of events) {
    if (e.type === 'gate' || e.type === 'post') {
      const q = s.players[e.ball], t = q && SEQ[q.next]; if (!q || !t || q.finished) continue;
      const ok = e.type === 'gate' ? (t.type === 'wicket' && t.gate === e.gate && t.dir === e.dir) : (t.type === 'stake' && t.post === e.post);
      if (!ok) continue;
      if (q.id === me && out.hit !== null) continue;   // once the striker's ball has hit another, nothing it does later in the shot counts
      // through the line but stopped short of clear: it has begun the wicket, and finishes it when it next rests clear (USCA 4.1)
      if (e.type === 'gate' && at && at[q.id] && pastWicket(t, at[q.id]) < CLEAR) { if (!q.begun) { q.begun = true; out.begun.push(q.id); } continue; }
      score(q, t, e.type);
    } else if (e.type === 'hit') {
      if (s.players[me].finished) continue;   // the striker's ball is out and gone: it cannot hit anything
      const other = e.a === me ? e.b : e.b === me ? e.a : null;
      if (other === null || other === sent || out.hit !== null || !s.players[other] || s.players[other].finished) continue;
      if (s.players[me].next === 0) { if (out.early === null) out.early = other; continue; }   // not in the game yet: no choice, no shot (USCA 5.3)
      if (s.hit.includes(other)) { if (out.spent === null) out.spent = other; continue; }   // that ball has earned its choice this turn: nothing more for it
      out.hit = other; s.hit.push(other);
    }
  }
  // a ball that began its wicket on an earlier shot finishes it by coming to rest clear through, or starts again if it went back
  if (at) for (const q of s.players) {
    if (!q.begun || q.finished || !at[q.id]) continue;
    const t = SEQ[q.next]; if (!t || t.type !== 'wicket') { q.begun = false; continue; }
    const d = pastWicket(t, at[q.id]);
    if (d < 0) q.begun = false;
    else if (d >= CLEAR && !(q.id === me && out.hit !== null)) score(q, t, 'gate');
  }
  // a ball that hit the far stake is set down beside it, unless this shot took it on into or through its first wicket home
  out.atStake = out.ranked.filter(id => s.players[id].next === FAR + 1 && !s.players[id].begun);
  if (s.winner !== null) { s.phase = 'over'; out.turnOver = true; return out; }
  if (s.players[me].finished) { endTurn(s); out.turnOver = true; return out; }   // out of the game: the turn goes with it
  out.earned = out.hit !== null || out.wickets + (out.stake === 'turn' ? 1 : 0) > 0 ? 1 : 0;   // never more than one (USCA 6.1c)
  // a ball off the lawn ends the turn, wickets and all, unless the striker had hit a ball first or this was a send (USCA 8.1)
  out.off = lie ? lie.off.filter(id => s.players[id] && !s.players[id].finished && !out.atStake.includes(id)) : [];   // (a ball set down by the stake is on the lawn)
  out.offEnds = out.off.length > 0 && out.hit === null && !sending;
  if (out.offEnds) out.earned = 0;
  s.strokes = out.offEnds ? 0 : s.strokes - 1;
  if (out.earned > 0) s.strokes = out.earned;
  // the choice needs the other ball on the lawn: one knocked out by this very shot leaves a plain shot instead
  if (out.hit !== null && !s.players[out.hit].finished) { s.phase = 'choose'; s.pending = { ball: out.hit }; return out; }
  if (s.strokes <= 0) { endTurn(s); out.turnOver = true; }
  return out;
}

/** After a hit: one of OPTIONS. Either way the striker has one shot; for 'foot' and 'roll' that shot is the send. Returns the ball that was hit. */
export function chooseAfterHit(s, option) {
  if (s.phase !== 'choose') throw new Error('no hit to choose after');
  if (!OPTIONS.includes(option)) throw new Error(`not an option: ${option}`);
  const ball = s.pending.ball;
  s.phase = 'stroke'; s.pending = null; s.strokes = 1;
  s.send = option === 'foot' || option === 'roll' ? { kind: option, ball } : null;
  return ball;
}

export function endTurn(s) {
  let k = s.turn;
  for (let i = 0; i < s.players.length; i++) { k = (k + 1) % s.players.length; if (!s.players[k].finished) break; }
  if (k <= s.turn) s.round = (s.round ?? 1) + 1;   // the order wrapped
  s.turn = k; s.strokes = 1; s.hit = []; s.phase = 'stroke'; s.pending = null; s.send = null; s.turns += 1;
  s.turnStrokes = 0; s.players[k].turnsBegun = (s.players[k].turnsBegun ?? 0) + 1;
  return s;
}

// ---- Brad and Cooper's dogs ----
// In Coop's backyard, a player playing as Brad steps in what Cooper's dogs left on his 3rd turn, and again on his 13th if
// the match lasts that long. He goes off to clean his shoe and the turn is lost: no shot, play passes on. Turns are
// counted per player when they BEGIN (endTurn), so the shots inside a turn (wickets, the far stake, hits and the choice
// after them) never move the count, and a turn skipped because the ball is out is not one of his.
export const DOG_TURNS = [3, 13];
/**
 * Is the player about to play Brad, in Coop's backyard, at the very start of his 3rd or 13th turn?
 * looks: each player's look id, by player id; court: the court id.
 */
export function dogMess(s, looks, court) {
  if (court !== 'yard' || s.phase !== 'stroke' || s.winner !== null || (s.turnStrokes ?? 0) > 0) return false;
  const p = s.players[s.turn];
  return looks[s.turn] === 'brad' && !p.finished && DOG_TURNS.includes(p.turnsBegun ?? 0);
}
/** Brad loses the turn: no shot is played, and the next player in the order is up. */
export function forfeitTurn(s) {
  if (s.phase !== 'stroke' || (s.turnStrokes ?? 0) > 0) throw new Error('a turn can only be lost before its first shot');
  return endTurn(s);
}
