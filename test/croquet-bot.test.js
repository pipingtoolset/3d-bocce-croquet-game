import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWorld, LAWN, R, WICKETS, STAKES, SEQ } from '../sims/croquet/course.js';
import { newMatch, partnerOf } from '../sims/croquet/rules.js';
import { enter, playMove } from '../sims/croquet/shots.js';
import { seeded, botMove, swingError, hitOdds, AIM_ERR, POWER_ERR, SPIN_ERR, MISHIT, MISHIT_ODDS } from '../sims/croquet/bot.js';

// a whole game with a bot on every ball
function run({ count, mode, court, seed, cap }) {
  const s = newMatch({ count, mode }), w = makeWorld(court), rng = seeded(seed), moves = [];
  while (s.phase !== 'over' && s.turns <= cap) { const m = botMove(s, w, court, rng); moves.push(m); playMove(s, w, m); }
  return { s, moves };
}
const games = new Map();   // a game is played once and shared by the tests that read it
const game = o => { const k = JSON.stringify(o); if (!games.has(k)) games.set(k, run(o)); return games.get(k); };

test('seeded gives the same numbers for the same seed, each in [0, 1)', () => {
  const a = seeded(5), b = seeded(5), c = seeded(6), xs = Array.from({ length: 200 }, () => a());
  assert.deepEqual(xs, Array.from({ length: 200 }, () => b()));
  assert.ok(xs.every(x => x >= 0 && x < 1)); assert.notEqual(xs[0], c());
});
test('the swing error: bell-shaped, mostly small, the odd mishit, and none at all from a draw of one half', () => {
  assert.deepEqual(swingError(() => 0.5), { a: 0, p: 0, s: 0 });
  const rng = seeded(9), xs = Array.from({ length: 4000 }, () => swingError(rng));
  const inside = f => xs.filter(f).length / xs.length;
  assert.ok(xs.every(e => Math.abs(e.a) <= AIM_ERR * MISHIT && Math.abs(e.p) <= POWER_ERR * MISHIT && Math.abs(e.s) <= SPIN_ERR * MISHIT));
  assert.ok(inside(e => Math.abs(e.a) <= AIM_ERR / 2) > 0.6, 'most swings within half the spread');
  const far = inside(e => Math.abs(e.a) > AIM_ERR);   // only a mishit reaches past the spread
  assert.ok(far > 0.01 && far < MISHIT_ODDS, `past the spread ${far}`);
});
// The accuracy the bots lost on purpose (2026-12-13): the wickets, stakes and hits a bot sets out to make with a perfect
// swing, made with its real swing, against the same shots with the old flat +/-1.2 deg, +/-0.06 swing and the same draws.
test('bots are about 10 percent less accurate than the old swing, on both courts together', () => {
  const copy = (w, court) => { const c = makeWorld(court); for (const b of w.balls) c.add(b.id, b.x, b.z, b.r, b.m); return c; };
  const OLD = rng => ({ a: (rng() * 2 - 1) * 1.2, p: (rng() * 2 - 1) * 0.06, s: 0 });
  const made = { old: 0, now: 0 }; let tries = 0;
  // four games on each court: one game alone reads anywhere from 0.87 to 0.96 (main on 2026-12-16: 0.950 from the first
  // of these, 0.917 over twelve), so a change to which shots the bot plans could tip it out of the band on its own
  for (const nth of [0, 1, 2, 3]) for (const court of ['yard', 'turf']) {
    const s = newMatch({ count: 6, mode: 'teams' }), w = makeWorld(court), rng = seeded(101 + nth * 977);
    for (let n = 0; n < 70 && s.phase !== 'over'; n++) {
      const c = structuredClone(s), cw = copy(w, court), m0 = botMove(c, cw, court, () => 0.5);
      if (!m0.k) {
        const P = playMove(structuredClone(c), copy(cw, court), m0).result, kind = P.hit !== null ? 'hit' : P.wickets ? 'wicket' : P.stake ? 'stake' : null;
        if (kind) for (let k = 1; k <= 8; k++) for (const [key, model] of /** @type {const} */ ([['old', OLD], ['now', swingError]])) {
          const e = model(seeded(k * 7919 + n)), m = { ...m0, a: m0.a + e.a, p: Math.min(1, Math.max(0.04, m0.p + e.p)), ...(e.s ? { s: Math.max(-1, Math.min(1, e.s)) } : {}) };
          const E = playMove(structuredClone(c), copy(cw, court), m).result;
          made[key] += (kind === 'hit' ? E.hit === P.hit : kind === 'wicket' ? E.wickets >= P.wickets : E.stake === P.stake) ? 1 : 0;
          if (key === 'old') tries += 1;
        }
      }
      playMove(s, w, botMove(s, w, court, rng));
    }
  }
  const ratio = made.now / made.old;
  assert.ok(tries > 400, `${tries} tries`);
  assert.ok(ratio > 0.85 && ratio < 0.95, `accuracy now ${(made.now / tries).toFixed(3)} against ${(made.old / tries).toFixed(3)}: ratio ${ratio.toFixed(3)}`);
});
for (const court of ['yard', 'turf']) {
  test(`a bot alone runs the whole course on ${court}`, () => {
    const { s } = game({ count: 1, mode: 'race', court, seed: 7, cap: 60 });
    assert.equal(s.phase, 'over'); assert.ok(s.turns <= 60, `${s.turns} turns`);
  });
  for (const count of [4, 6, 8]) test(`an all-bot Teams game of ${count} on ${court} reaches a winning pair`, () => {
    const { s } = game({ count, mode: 'teams', court, seed: 11, cap: 600 });
    assert.equal(s.phase, 'over'); assert.equal(s.winner.length, 2); assert.equal(partnerOf(s, s.winner[0]), s.winner[1]);
  });
}
test('the same seed gives the same game', () => {
  const o = { count: 4, mode: 'teams', court: 'yard', seed: 3, cap: 600 };
  assert.deepEqual(run(o).moves, run(o).moves);
});
test('every bot move can be played: power in (0, 1], a finite aim, and a ball inside the lawn', () => {
  const { moves } = game({ count: 8, mode: 'teams', court: 'yard', seed: 11, cap: 600 });
  assert.ok(moves.length > 50);
  for (const m of moves) {
    assert.ok(m.p > 0 && m.p <= 1, `power ${m.p}`); assert.ok(Number.isFinite(m.a), `aim ${m.a}`);
    assert.ok(Number.isInteger(m.by) && m.by >= 0 && m.by < 8);
    // a send may put the striker's ball a ball's width past the line, behind a ball that lies right on it
    const slack = m.k ? 2 * R + 0.001 : 0;
    assert.ok(Math.abs(m.from.x) <= LAWN.half + slack && m.from.z >= -slack && m.from.z <= LAWN.len + slack, `from ${m.from.x}, ${m.from.z}`);
    if (m.k) { assert.ok(m.k === 'foot' || m.k === 'roll'); assert.ok(Number.isInteger(m.o) && m.o !== m.by); assert.equal(m.s, undefined, 'a send never carries spin'); }
    else { assert.equal(m.o, undefined); if (m.s !== undefined) assert.ok(Math.abs(m.s) <= 1 && m.s !== 0); }
  }
});

// Blue has just hit ball 3, which sits 0.6 m in front of the wicket it wants: the spot a bot sends an opponent from.
// Blue's own next wicket is far up the lawn, so it has no wicket of its own to make first.
function afterHit(reached) {
  const s = newMatch({ count: 4, mode: 'teams' }), w = makeWorld('turf');
  for (const p of s.players) enter(s, w, p.id);
  s.order = reached.slice(); for (const [k, id] of reached.entries()) { s.players[id].rank = k; s.players[id].next = 8; }
  s.players[3].next = 3;
  const put = (id, x, z) => { const b = w.get(id); b.x = x; b.z = z; };
  put(3, 0, WICKETS[3].z - 0.6); put(0, 0.25, WICKETS[3].z - 0.75); put(1, -3, 1); put(2, 3, 1);
  s.turn = 0; s.hit = [3]; s.phase = 'choose'; s.pending = { ball: 3 }; s.strokes = 1;
  return { s, w };
}
test('a bot never sends its partner', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { s, w } = afterHit([0, 1, 2]);   // three are home at the far stake, so the pairs are certain: 0 with 3, 1 with 2
    assert.equal(partnerOf(s, 0), 3);
    const m = botMove(s, w, 'turf', seeded(seed));
    assert.equal(m.k, undefined, `seed ${seed}`); assert.equal(m.o, undefined); assert.equal(s.phase, 'stroke'); assert.equal(s.send, null);
  }
});
test('a bot sends an opponent that sits in front of its own wicket', () => {
  const { s, w } = afterHit([0, 1]);   // 2 and 3 have not reached the far stake: nobody is anybody's partner yet
  assert.equal(partnerOf(s, 0), null);
  const m = botMove(s, w, 'turf', seeded(1)), o = w.get(3);
  assert.equal(m.k, 'foot'); assert.equal(m.o, 3); assert.equal(m.by, 0); assert.deepEqual(s.send, { kind: 'foot', ball: 3 });
  assert.ok(Math.abs(Math.hypot(m.from.x - o.x, m.from.z - o.z) - (2 * R + 0.0005)) < 1e-9, 'placed against it');
  const before = Math.abs(WICKETS[3].z - o.z); playMove(s, w, m);
  assert.ok(Math.hypot(o.x - WICKETS[3].x, o.z - WICKETS[3].z) > before + 2, 'sent well away from its wicket');
});
test('a bot whose ball is not in play yet brings it in and plays it from the start', () => {
  const s = newMatch({ count: 2 }), w = makeWorld('yard'), m = botMove(s, w, 'yard', seeded(2));
  assert.equal(s.players[0].inPlay, true); assert.equal(w.balls.length, 1); assert.deepEqual(m.from, { x: w.get(0).x, z: w.get(0).z });
});
test('a bot that takes over in the middle of a send plays the send', () => {
  const { s, w } = afterHit([0, 1]); s.phase = 'stroke'; s.pending = null; s.send = { kind: 'roll', ball: 3 };   // a person chose "no foot", then left
  const m = botMove(s, w, 'turf', seeded(4));
  assert.equal(m.k, 'roll'); assert.equal(m.o, 3); assert.doesNotThrow(() => playMove(s, w, m));
});
// Blue has just run wicket 2 and lies 0.8 m through it. Wicket 3 is 14 ft away up and to its left, too far round to shoot
// at, so its own best is to go and lie in front of it. Red lies where the test puts it. Each test reads the shot the bot
// means to play (a swing with no error) by playing it.
const W3 = WICKETS[2], W3_FRONT = { x: W3.x, z: W3.z - 0.9 };
function pastWicket2(red) {
  const s = newMatch({ count: 2 }), w = makeWorld('yard');
  for (const p of s.players) enter(s, w, p.id);
  s.players[0].next = 2; s.players[1].next = 2;
  const put = (id, x, z) => { const b = w.get(id); b.x = x; b.z = z; };
  put(0, 0, WICKETS[1].z + 0.8); put(1, red.x, red.z);
  return { s, w };
}
const gap = (b, at) => Math.hypot(b.x - at.x, b.z - at.z);
test('a bot does not go out of its way to hit a ball', () => {
  const { s, w } = pastWicket2({ x: 2.5, z: WICKETS[1].z + 0.8 });   // Red: level with Blue, 8 ft to its right, wicket 3 up to its left
  const before = gap(w.get(0), W3_FRONT), { result } = playMove(s, w, botMove(s, w, 'yard', () => 0.5));
  assert.equal(result.hit, null, 'it went for Red');
  assert.ok(gap(w.get(0), W3_FRONT) < before - 2, `${gap(w.get(0), W3_FRONT).toFixed(2)} m from the front of wicket 3`);
});
test('a bot still takes a hit that is on its way: a ball in front of its next wicket', () => {
  const { s, w } = pastWicket2({ x: W3.x + 0.3, z: W3.z - 1.4 });   // Red: 4 1/2 ft in front of wicket 3
  const { result } = playMove(s, w, botMove(s, w, 'yard', () => 0.5));
  assert.equal(result.hit, 1);
});
// Each ball once a turn (2026-12-31): Blue, past wicket 2 and going for wicket 3, has already used Red this turn. Red lies
// level with Blue, 8 ft to its right; Black lies 4 1/2 ft in front of wicket 3, on Blue's way.
function oneUsed(used) {
  const s = newMatch({ count: 3 }), w = makeWorld('yard');
  for (const p of s.players) { enter(s, w, p.id); p.next = 2; }
  const put = (id, x, z) => { const b = w.get(id); b.x = x; b.z = z; };
  put(0, 0, WICKETS[1].z + 0.8); put(1, 2.5, WICKETS[1].z + 0.8); put(2, W3.x + 0.3, W3.z - 1.4);
  s.hit = used.slice();
  return { s, w };
}
test('each ball once a turn: with one ball used, a bot still takes a second ball that is on its way', () => {
  const { s, w } = oneUsed([1]), { result } = playMove(s, w, botMove(s, w, 'yard', () => 0.5));
  assert.equal(result.hit, 2, 'it passed up Black'); assert.equal(s.phase, 'choose'); assert.deepEqual(s.hit, [1, 2]);
});
test('each ball once a turn: a bot does not shoot at a ball it has used, it plays on for its wicket', () => {
  const { s, w } = oneUsed([1, 2]), before = gap(w.get(0), W3_FRONT), m = botMove(s, w, 'yard', () => 0.5);
  for (const id of [1, 2]) {   // its line is not through the middle of either used ball
    const o = w.get(id), off = Math.abs(Math.atan2(o.x - m.from.x, o.z - m.from.z) * 180 / Math.PI - m.a);
    assert.ok(off > 1, `aimed ${off.toFixed(2)} degrees off ball ${id}`);
  }
  const { result } = playMove(s, w, m);
  assert.equal(result.hit, null); assert.ok(gap(w.get(0), W3_FRONT) < before - 2, `${gap(w.get(0), W3_FRONT).toFixed(2)} m from the front of wicket 3`);
});
// A lie from an all-bot game on the turf: Blue 9 in short of wicket 7 (the far stake beyond it), Red 5 ft back, in front
// of wicket 6. Going back to hit Red would give Blue a run at wicket 7 and the stake in one shot; running wicket 7 now
// earns the next shot with Red still in hand.
test('a bot runs its wicket when it can, rather than go back for a hit', () => {
  const s = newMatch({ count: 2 }), w = makeWorld('turf');
  for (const p of s.players) enter(s, w, p.id);
  s.players[0].next = 6; s.players[1].next = 5;
  const put = (id, x, z) => { const b = w.get(id); b.x = x; b.z = z; };
  put(0, 0.091, WICKETS[6].z - 0.229); put(1, -0.056, WICKETS[5].z - 0.856);
  const { result } = playMove(s, w, botMove(s, w, 'turf', () => 0.5));
  assert.equal(result.hit, null, 'it went back for Red'); assert.equal(result.wickets, 1);
});
// Teams on the way down (Coop, 2026-12-19): everyone plays alone as far as the far stake, so a bot takes a hit only on its
// way to its own wicket, for the extra shot, and never sends; on the way back, with the teams set, it sends as before.
// A Teams game of four on the lawn named: lie gives each ball its next target and where it lies; the balls past the far
// stake reached it in the order given (by default, in turn order). The turn is Blue's unless another is named.
function teamsLie(court, lie, { turn = 0, order = lie.map((l, id) => (l.next > 7 ? id : -1)).filter(id => id >= 0) } = {}) {
  const s = newMatch({ count: 4, mode: 'teams' }), w = makeWorld(court);
  for (const p of s.players) enter(s, w, p.id);
  for (const [id, { next, x, z }] of lie.entries()) { const b = w.get(id); b.x = x; b.z = z; s.players[id].next = next; }
  for (const id of order) { s.players[id].rank = s.order.length; s.order.push(id); }
  s.turn = turn;
  return { s, w };
}
const W4 = WICKETS[3], W6 = WICKETS[5];
test('on the way down a bot does not go past its wicket for a ball: it lines up for the wicket instead', () => {
  // from an all-bot game in the backyard: Blue is 3 1/2 ft in front of wicket 4 and 3 ft to its side, too far round to
  // shoot at it; Red, on its way home, lies 2 ft past wicket 4, in front of the wicket it wants next
  const front = { x: W4.x, z: W4.z - 0.9 };
  const { s, w } = teamsLie('yard', [{ next: 3, x: W4.x - 0.85, z: W4.z - 1.07 }, { next: 11, x: W4.x + 0.15, z: W4.z + 0.61 }, { next: 2, x: -3, z: 1 }, { next: 2, x: 3, z: 1 }]);
  const before = gap(w.get(0), front), { result } = playMove(s, w, botMove(s, w, 'yard', () => 0.5));
  assert.equal(result.hit, null, 'it went past wicket 4 for Red');
  assert.ok(gap(w.get(0), front) < before, `${gap(w.get(0), front).toFixed(2)} m from the front of wicket 4`);
});
test('on the way down a bot does not cross the lawn for a ball sitting at its own wicket', () => {
  // from an all-bot game in the backyard: Blue has overshot wicket 3 by 14 ft; Red sits 7 ft to Blue's side, right in
  // front of wicket 5, the wicket Red wants next, and nowhere near the way back to wicket 3
  const ftm = v => v * 0.3048;
  const { s, w } = teamsLie('yard', [{ next: 2, x: ftm(-2.2), z: ftm(33.3) }, { next: 4, x: ftm(-9.3), z: ftm(32.6) }, { next: 3, x: ftm(-0.3), z: ftm(24.6) }, { next: 2, x: ftm(-10.4), z: ftm(15.9) }]);
  const { result } = playMove(s, w, botMove(s, w, 'yard', () => 0.5));
  assert.notEqual(result.hit, 1, 'it went across for Red');
});
test('on the way down a bot that has hit a ball takes its extra shot and never sends it', () => {
  // Blue has just hit Red, which sits 2 ft in front of wicket 4, the wicket Red wants; Blue's own next is wicket 6
  for (let seed = 1; seed <= 10; seed++) {
    const { s, w } = teamsLie('turf', [{ next: 5, x: W4.x + 0.25, z: W4.z - 0.75 }, { next: 3, x: W4.x, z: W4.z - 0.6 }, { next: 2, x: -3, z: 1 }, { next: 2, x: 3, z: 1 }]);
    s.hit = [1]; s.phase = 'choose'; s.pending = { ball: 1 }; s.strokes = 1;
    const m = botMove(s, w, 'turf', seeded(seed));
    assert.equal(m.k, undefined, `seed ${seed}`); assert.equal(m.o, undefined); assert.equal(s.send, null);
    assert.ok(gap(m.from, W6) < gap({ x: W4.x + 0.25, z: W4.z - 0.75 }, W6) + 0.5, 'it plays on toward wicket 6');
  }
});
test('on the way down a bot still takes a hit on its way: a ball in front of its next wicket', () => {
  const { s, w } = teamsLie('yard', [{ next: 2, x: 0, z: WICKETS[1].z + 0.8 }, { next: 2, x: W3.x + 0.3, z: W3.z - 1.4 }, { next: 1, x: -3, z: 1 }, { next: 1, x: 3, z: 1 }]);
  const { result } = playMove(s, w, botMove(s, w, 'yard', () => 0.5));
  assert.equal(result.hit, 1);
});
test('on the way back, with the teams set, a bot still goes out of its way for an opponent and sends it', () => {
  // from an all-bot game in the backyard: Black, Yellow and Blue have reached the far stake in that order, so Yellow's
  // partner is Blue and Red is an opponent. Yellow, on its way home to wicket 6, goes 6 ft out of its way to hit Red,
  // which lies just in front of wicket 7 on its way out, and sends it away.
  const { s, w } = teamsLie('yard', [{ next: 9, x: 0.039, z: 14.749 }, { next: 6, x: 0.07, z: 13.275 }, { next: 10, x: 1.982, z: 12.379 }, { next: 9, x: -0.79, z: 14.335 }], { turn: 3, order: [2, 3, 0] });
  assert.equal(partnerOf(s, 3), 0);
  const { result } = playMove(s, w, botMove(s, w, 'yard', () => 0.5));
  assert.equal(result.hit, 1, 'it left Red alone');
  const after = botMove(s, w, 'yard', () => 0.5);
  assert.ok(after.k !== undefined && after.o === 1, `it chose ${after.k ?? 'its own shot'} after the hit`);
});
// Wickets first, with the sides set too (Matthew, 2026-12-22: bots still put other balls ahead of their wickets). On the
// way back in Teams, and all through a Race, a bot leaves its way for a ball only to send it, and only within 10 ft.
const frontOf = next => { const t = SEQ[next], k = WICKETS.find(q => q.id === t.gate); return { x: k.x, z: k.z - t.dir * 0.9 }; };
test('on the way back a bot does not cross the lawn for an opponent: it goes to its wicket', () => {
  // from an all-bot game in the backyard: Blue, wanting wicket 12, is partnered with Red; Yellow, an opponent, lies 11 ft
  // off across the lawn. The bot used to go and hit it.
  const { s, w } = teamsLie('yard', [{ next: 11, x: 2.339, z: 10.993 }, { next: 13, x: 0.182, z: 3.963 }, { next: 10, x: 3.247, z: 12.031 }, { next: 11, x: -0.426, z: 8.998 }], { order: [2, 0, 1, 3] });
  assert.equal(partnerOf(s, 0), 1);
  const front = frontOf(11), before = gap(w.get(0), front), { result } = playMove(s, w, botMove(s, w, 'yard', () => 0.5));
  assert.equal(result.hit, null, 'it went across for Yellow');
  assert.ok(result.wickets > 0 || gap(w.get(0), front) < before, `${gap(w.get(0), front).toFixed(2)} m from the front of its wicket`);
});
test('in a Race a bot does not go 15 ft down the lawn for the other ball: it goes to its wicket', () => {
  // from an all-bot Race of two in the backyard: Blue wants wicket 12, Red lies 15 ft further on. The bot used to go for it.
  const s = newMatch({ count: 2 }), w = makeWorld('yard');
  for (const p of s.players) enter(s, w, p.id);
  for (const [id, { next, x, z }] of [{ next: 11, x: 3.223, z: 10.336 }, { next: 12, x: 3.166, z: 5.804 }].entries()) { const b = w.get(id); b.x = x; b.z = z; s.players[id].next = next; }
  const front = frontOf(11), before = gap(w.get(0), front), { result } = playMove(s, w, botMove(s, w, 'yard', () => 0.5));
  assert.equal(result.hit, null, 'it went for Red');
  assert.ok(result.wickets > 0 || gap(w.get(0), front) < before, `${gap(w.get(0), front).toFixed(2)} m from the front of its wicket`);
});
test('a bot counts on hitting a ball up to about 14 ft away and less often beyond, as it plans its wickets', () => {
  assert.equal(hitOdds(3), 1); assert.equal(hitOdds(4.3), 1);
  assert.ok(hitOdds(5) < hitOdds(4.5) && hitOdds(4.5) < 1);
  assert.ok(hitOdds(6) > 0.7 && hitOdds(6) < 0.76, `${hitOdds(6)} at 6 m`);
});
// Doubles (a race of four): Blue has just hit the ball named, which sits 0.6 m in front of the wicket it wants.
function doublesAfterHit(other) {
  const s = newMatch({ count: 4 }), w = makeWorld('turf');
  for (const p of s.players) enter(s, w, p.id);
  s.players[0].next = 8; s.players[other].next = 3;
  const put = (id, x, z) => { const b = w.get(id); b.x = x; b.z = z; };
  put(other, 0, WICKETS[3].z - 0.6); put(0, 0.25, WICKETS[3].z - 0.75);
  for (const [k, id] of [1, 2, 3].filter(i => i !== other).entries()) put(id, k ? 3 : -3, 1);
  s.turn = 0; s.hit = [other]; s.phase = 'choose'; s.pending = { ball: other }; s.strokes = 1;
  return { s, w };
}
test('in doubles a bot never sends its partner, and sends a ball of the other side that sits in front of its wicket', () => {
  for (let seed = 1; seed <= 10; seed++) {
    const { s, w } = doublesAfterHit(2);   // Black is Blue's partner
    assert.equal(s.doubles, true);
    const m = botMove(s, w, 'turf', seeded(seed));
    assert.equal(m.k, undefined, `seed ${seed}`); assert.equal(m.o, undefined); assert.equal(s.send, null);
  }
  const { s, w } = doublesAfterHit(3);   // Yellow is on the other side
  const m = botMove(s, w, 'turf', seeded(1));
  assert.equal(m.k, 'foot'); assert.equal(m.o, 3);
});

// The backyard is graded (a cross-fall and low mounds), so a ball struck straight at a wicket or stake bends off line.
// One ball alone on the lawn, at a spot, going for SEQ[next].
function alone(court, next, at) {
  const s = newMatch({ count: 2 }), w = makeWorld(court); enter(s, w, 0);
  const b = w.get(0); b.x = at.x; b.z = at.z; s.players[0].next = next;
  return { s, w };
}
const D2R = Math.PI / 180, MARKS = [...WICKETS, STAKES.start, STAKES.turn];
const onLawn = p => Math.abs(p.x) < LAWN.half - 0.2 && p.z > 0.2 && p.z < LAWN.len - 0.2;
/** No other wicket or stake within 0.3 m of the straight line from a to b. */
function clearLine(a, b) {
  const dx = b.x - a.x, dz = b.z - a.z;
  return MARKS.every(p => {
    if (p === b) return true;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(a.x + t * dx - p.x, a.z + t * dz - p.z) > 0.3;
  });
}
/** Spots d m in front of every wicket and ang degrees off its line, with nothing in the way: [next, wicket, spot, label]. */
function wicketSpots() {
  const out = [];
  for (const [k, t] of SEQ.entries()) {
    if (t.type !== 'wicket') continue;
    const wk = WICKETS.find(q => q.id === t.gate);
    for (const d of [1, 2, 3]) for (const ang of [-20, 0, 20]) {
      const at = { x: wk.x + d * Math.sin(ang * D2R), z: wk.z - t.dir * d * Math.cos(ang * D2R) };
      if (onLawn(at) && clearLine(at, wk)) out.push([k, wk, at, `${t.gate} ${t.dir > 0 ? 'out' : 'home'}, ${d} m at ${ang} deg`]);
    }
  }
  return out;
}
test('in the backyard a bot allows for the slope: lined up in front of any wicket, a perfect swing runs it', () => {
  const spots = wicketSpots(), missed = [];
  for (const [k, , at, label] of spots) {
    const { s, w } = alone('yard', k, at);
    if (playMove(s, w, botMove(s, w, 'yard', () => 0.5)).result.wickets !== 1) missed.push(label);
  }
  assert.ok(spots.length > 80, `${spots.length} spots`);
  assert.deepEqual(missed, []);
});
test('in the backyard a bot allows for the slope when it shoots at a stake', () => {
  const missed = []; let n = 0;
  for (const post of /** @type {const} */ (['turn', 'start'])) {
    const k = SEQ.findIndex(t => t.type === 'stake' && t.post === post), st = STAKES[post];
    for (const d of [2, 3, 4]) for (let ang = 0; ang < 360; ang += 30) {
      const at = { x: st.x + d * Math.sin(ang * D2R), z: st.z + d * Math.cos(ang * D2R) };
      if (!onLawn(at) || !clearLine(at, st)) continue;
      const { s, w } = alone('yard', k, at); n++;
      if (playMove(s, w, botMove(s, w, 'yard', () => 0.5)).result.stake !== post) missed.push(`${post} stake, ${d} m at ${ang} deg`);
    }
  }
  assert.ok(n > 20, `${n} spots`);
  assert.deepEqual(missed, []);
});
test('on the level turf a bot still aims dead straight at its wicket', () => {
  for (const [k, wk, at, label] of wicketSpots()) {
    const { s, w } = alone('turf', k, at), m = botMove(s, w, 'turf', () => 0.5);
    assert.equal(m.a, Math.atan2(wk.x - at.x, wk.z - at.z) / D2R, label);
  }
});
