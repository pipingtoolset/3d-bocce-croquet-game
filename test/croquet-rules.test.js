import test from 'node:test';
import assert from 'node:assert/strict';
import { newMatch, resolveStroke, chooseAfterHit, CLEAR, pastWicket, target, targetName, wicketsRun, partnerOf, teams, OPTIONS, endTurn, SIDES, sideOf, sideName, standings, dogMess, forfeitTurn, DOG_TURNS } from '../sims/croquet/rules.js';
import { SEQ, WICKETS, COLORS } from '../sims/croquet/course.js';

const gate = (ball, g, dir) => ({ type: 'gate', ball, gate: g, dir });
const hit = (a, b) => ({ type: 'hit', a, b });
const post = (ball, p) => ({ type: 'post', ball, post: p });
/** A match with every ball through wicket 1 (in the game, USCA 5.1), so a hit earns the four options. */
const live = o => { const s = newMatch(o); for (const q of s.players) q.next = 1; return s; };
/** Where balls came to rest: { id: [x, z] }, and which are off the lawn. */
const lie = (at, off = []) => ({ at: Object.fromEntries(Object.entries(at).map(([id, [x, z]]) => [id, { x, z }])), off });
const W = id => WICKETS.find(w => w.id === id);
/** Send these balls to the far stake in this order (whoever's turn it is), then hand the turn back to ball 0 with one shot. */
const ranked = (s, ids) => { for (const id of ids) { s.players[id].next = 7; resolveStroke(s, [post(id, 'turn')]); s.turn = 0; s.strokes = 1; s.phase = 'stroke'; } };

test('the course: nine wickets, fourteen wicket points and two stakes in order', () => {
  assert.equal(WICKETS.length, 9);
  assert.equal(SEQ.filter(t => t.type === 'wicket').length, 14);
  assert.deepEqual(SEQ.filter(t => t.type === 'stake').map(t => t.post), ['turn', 'start']);
  assert.equal(SEQ[7].post, 'turn'); assert.equal(SEQ[15].post, 'start');
});
test('eight colours in order, each with a text colour that reads on it', () => {
  assert.deepEqual(COLORS.map(c => c.name), ['Blue', 'Red', 'Black', 'Yellow', 'Green', 'Orange', 'Purple', 'Pink']);
  assert.equal(new Set(COLORS.map(c => c.hex)).size, 8);
  for (const c of COLORS) assert.match(c.ink, /^#(ffffff|15211a)$/);
  assert.equal(COLORS[3].ink, '#15211a'); assert.equal(COLORS[2].ink, '#ffffff');
});
test('rotation follows the colours and a turn is one shot', () => {
  const s = newMatch({ count: 4 });
  assert.deepEqual(s.players.map(p => p.color), ['Blue', 'Red', 'Black', 'Yellow']);
  for (const who of [0, 1, 2, 3, 0]) { assert.equal(s.turn, who); assert.equal(s.strokes, 1); assert.equal(resolveStroke(s, []).turnOver, true); }
  assert.deepEqual(newMatch({ count: 8 }).players.map(p => p.color), COLORS.map(c => c.name));
  assert.equal(newMatch({ count: 12 }).players.length, 8);
  assert.equal(newMatch({ count: 4 }).mode, 'race'); assert.equal(newMatch({ count: 4, mode: 'teams' }).mode, 'teams');
});
test('the options after a hit are foot, roll, mallet and lie', () => {
  assert.deepEqual(OPTIONS, ['foot', 'roll', 'mallet', 'lie']);
});
test('running the next wicket the right way earns one shot; two wickets still earn one (USCA 6.1c)', () => {
  const s = newMatch({ count: 2 });
  let r = resolveStroke(s, [gate(0, 'w1', 1)]);
  assert.equal(r.wickets, 1); assert.equal(s.turn, 0); assert.equal(s.strokes, 1); assert.equal(targetName(s), 'Wicket 2');
  const t = newMatch({ count: 2 });
  r = resolveStroke(t, [gate(0, 'w1', 1), gate(0, 'w2', 1)]);
  assert.equal(r.wickets, 2); assert.equal(r.earned, 1); assert.equal(t.strokes, 1); assert.equal(t.players[0].next, 2);
  const u = newMatch({ count: 2 }); u.players[0].next = 6;   // wicket 7 and the far stake in one shot: one shot too
  r = resolveStroke(u, [gate(0, 'w7', 1), post(0, 'turn')]);
  assert.equal(r.wickets, 1); assert.equal(r.stake, 'turn'); assert.equal(u.strokes, 1);
});
test('USCA 4.1: a wicket counts once the ball rests clear through; stopped in the jaws it finishes on a later shot', () => {
  const w1 = W('w1');
  assert.ok(CLEAR > 0.03 && CLEAR < 0.046); assert.ok(Math.abs(pastWicket({ type: 'wicket', gate: 'w1', dir: 1 }, { x: 0, z: w1.z + 0.1 }) - 0.1) < 1e-9);
  const s = newMatch({ count: 2 });
  let r = resolveStroke(s, [gate(0, 'w1', 1)], lie({ 0: [0, w1.z + CLEAR / 2] }));   // the centre is through, the back of the ball is not
  assert.equal(r.wickets, 0); assert.deepEqual(r.begun, [0]); assert.equal(s.players[0].begun, true); assert.equal(s.players[0].next, 0);
  assert.equal(r.turnOver, true);
  resolveStroke(s, [], lie({ 0: [0, w1.z + CLEAR / 2], 1: [1, 1] }));   // Red's shot: Blue is still in the jaws
  assert.equal(s.players[0].begun, true);
  r = resolveStroke(s, [], lie({ 0: [0, w1.z + 0.3] }));                // Blue tapped on through: no line crossed, but now clear
  assert.equal(r.wickets, 1); assert.equal(s.players[0].next, 1); assert.equal(s.players[0].begun, false); assert.equal(s.strokes, 1); assert.equal(s.turn, 0);
  const t = newMatch({ count: 2 });
  resolveStroke(t, [gate(0, 'w1', 1)], lie({ 0: [0, w1.z + 0.01] }));
  resolveStroke(t, [], lie({ 1: [1, 1] }));
  resolveStroke(t, [], lie({ 0: [0, w1.z - 0.2] }));                      // played back out the front: it starts again
  assert.equal(t.players[0].begun, false); assert.equal(t.players[0].next, 0);
  const u = newMatch({ count: 3 });                                        // Blue knocks Black into the jaws, Red knocks it clear: Black's point, nobody's shot
  resolveStroke(u, [gate(2, 'w1', 1)], lie({ 2: [0, w1.z + 0.02] }));
  assert.equal(u.players[2].begun, true); assert.equal(u.turn, 1);
  r = resolveStroke(u, [], lie({ 2: [0, w1.z + 0.5] }));
  assert.equal(u.players[2].next, 1); assert.deepEqual(r.others, [2]); assert.equal(r.turnOver, true);
  const v = newMatch({ count: 2 });                                        // the striker's own ball finishing its wicket earns the shot
  resolveStroke(v, [gate(0, 'w1', 1)], lie({ 0: [0, w1.z + 0.02] })); resolveStroke(v, [], lie({ 1: [1, 1] }));
  r = resolveStroke(v, [], lie({ 0: [0, w1.z + 0.4] }));
  assert.equal(r.wickets, 1); assert.equal(v.turn, 0); assert.equal(v.strokes, 1);
});
test('USCA 8.1: a ball off the lawn ends the turn, even with a wicket; not after a hit, and not on a send', () => {
  const s = newMatch({ count: 2 });
  let r = resolveStroke(s, [gate(0, 'w1', 1)], lie({ 0: [0, 3] }, [0]));
  assert.equal(r.wickets, 1); assert.equal(s.players[0].next, 1); assert.equal(r.offEnds, true); assert.equal(r.turnOver, true); assert.equal(s.turn, 1);
  const t = live({ count: 2 });
  r = resolveStroke(t, [hit(0, 1)], lie({ 0: [0, 3], 1: [5, 3] }, [1]));   // the hit came first: the four options stand
  assert.equal(r.offEnds, false); assert.equal(t.phase, 'choose');
  chooseAfterHit(t, 'roll');
  r = resolveStroke(t, [gate(0, 'w2', 1)], lie({ 0: [0, 4] }, [1]));        // a send that puts a ball out: Coop's rules, the striker's wicket still earns
  assert.equal(r.offEnds, false); assert.equal(t.strokes, 1); assert.equal(t.turn, 0);
  const u = newMatch({ count: 2 });
  r = resolveStroke(u, [], lie({ 0: [0, 3] }, []));                          // nothing off: a plain miss
  assert.deepEqual(r.off, []); assert.equal(r.offEnds, false);
});
test('USCA 5.3: before wicket 1 a hit earns nothing; through wicket 1 first in the same shot, the hit counts', () => {
  const s = newMatch({ count: 2 });
  let r = resolveStroke(s, [hit(0, 1)]);
  assert.equal(r.hit, null); assert.equal(r.early, 1); assert.equal(r.turnOver, true); assert.deepEqual(s.hit, []);
  const t = newMatch({ count: 2 });
  r = resolveStroke(t, [gate(0, 'w1', 1), hit(0, 1)]);
  assert.equal(r.hit, 1); assert.equal(t.phase, 'choose');
});
test('the wrong wicket or the wrong direction earns nothing', () => {
  const s = newMatch({ count: 2 });
  assert.equal(resolveStroke(s, [gate(0, 'w2', 1)]).turnOver, true);
  const t = newMatch({ count: 2 });
  assert.equal(resolveStroke(t, [gate(0, 'w1', -1)]).turnOver, true); assert.equal(t.players[0].next, 0);
});
test('another ball knocked through its wicket scores the point but no shot', () => {
  const s = newMatch({ count: 2 });
  const r = resolveStroke(s, [gate(1, 'w1', 1)]);
  assert.deepEqual(r.others, [1]); assert.equal(s.players[1].next, 1); assert.equal(r.turnOver, true);
});
test('hitting the home stake early does nothing', () => {
  const s = newMatch({ count: 2 });
  resolveStroke(s, [post(0, 'start')]);
  assert.equal(s.winner, null); assert.equal(s.players[0].next, 0);
});
test('the far stake earns a shot', () => {
  const s = newMatch({ count: 2 });
  s.players[0].next = 7;
  assert.equal(target(s).post, 'turn');
  const r = resolveStroke(s, [post(0, 'turn')]);
  assert.equal(r.stake, 'turn'); assert.equal(s.strokes, 1); assert.equal(s.turn, 0); assert.equal(targetName(s), 'Wicket 8');
  s.players[0].next = 15; assert.equal(wicketsRun(s.players[0]), 14);
});

test('a hit gives one thing: the four options, then one shot', () => {
  const s = live({ count: 2 });
  const r = resolveStroke(s, [hit(0, 1)]);
  assert.equal(r.hit, 1); assert.equal(s.phase, 'choose'); assert.deepEqual(s.pending, { ball: 1 });
  assert.equal(chooseAfterHit(s, 'lie'), 1);
  assert.equal(s.phase, 'stroke'); assert.equal(s.strokes, 1); assert.equal(s.send, null);
  assert.equal(resolveStroke(s, []).turnOver, true); assert.equal(s.turn, 1);
});
test('choosing needs a hit to choose after, and one of the four options', () => {
  const s = live({ count: 2 });
  assert.throws(() => chooseAfterHit(s, 'lie'));
  resolveStroke(s, [hit(0, 1)]);
  assert.throws(() => chooseAfterHit(s, 'croquet'));
  assert.throws(() => resolveStroke(s, []));   // a shot cannot be scored while the choice is waiting
});
test('a foot-on send is the shot: the turn ends, and the sent ball keeps what it scores', () => {
  const s = live({ count: 2 });
  resolveStroke(s, [hit(0, 1)]); chooseAfterHit(s, 'foot');
  assert.deepEqual(s.send, { kind: 'foot', ball: 1 });
  const r = resolveStroke(s, [gate(1, 'w2', 1)]);
  assert.deepEqual(r.others, [1]); assert.equal(s.players[1].next, 2); assert.equal(r.turnOver, true); assert.equal(s.turn, 1);
  assert.equal(s.send, null);
});
test('a no-foot send: touching the sent ball is not a new hit, the striker\'s own wicket still earns a shot', () => {
  const s = live({ count: 2 });
  resolveStroke(s, [hit(0, 1)]); chooseAfterHit(s, 'roll');
  const r = resolveStroke(s, [hit(0, 1), gate(0, 'w2', 1)]);
  assert.equal(r.hit, null); assert.equal(r.wickets, 1); assert.equal(s.strokes, 1); assert.equal(s.turn, 0);
});
test('each ball once per turn: a second ball counts, the same ball does not, and a wicket does not reset it', () => {
  const s = live({ count: 3 });
  resolveStroke(s, [hit(0, 1)]); chooseAfterHit(s, 'lie');
  let r = resolveStroke(s, [hit(0, 2)]);   // another ball in the same turn: it earns the choice too
  assert.equal(r.hit, 2); assert.equal(r.spent, null); assert.equal(s.phase, 'choose'); assert.deepEqual(s.hit, [1, 2]);
  chooseAfterHit(s, 'lie');
  r = resolveStroke(s, [gate(0, 'w2', 1)]);   // a wicket earns its shot and gives no second go at a ball already hit
  assert.equal(r.wickets, 1); assert.equal(s.strokes, 1); assert.deepEqual(s.hit, [1, 2]);
  r = resolveStroke(s, [hit(0, 1)]);
  assert.equal(r.hit, null); assert.equal(r.spent, 1); assert.equal(s.phase, 'stroke');
  assert.equal(r.turnOver, true); assert.equal(s.turn, 1); assert.deepEqual(s.hit, []);   // cleared with the turn
});
test('each ball once per turn: the same ball again earns nothing, straight after its mallet head too', () => {
  const s = live({ count: 3 });
  resolveStroke(s, [hit(0, 1)]); chooseAfterHit(s, 'mallet');
  const r = resolveStroke(s, [hit(0, 1)]);
  assert.equal(r.hit, null); assert.equal(r.spent, 1); assert.equal(r.turnOver, true);
});
test('each ball once per turn: a ball already hit, then a fresh one in the same shot: the fresh one earns the choice', () => {
  const s = live({ count: 3 });
  resolveStroke(s, [hit(0, 1)]); chooseAfterHit(s, 'lie');
  const r = resolveStroke(s, [hit(0, 1), hit(0, 2)]);
  assert.equal(r.spent, 1); assert.equal(r.hit, 2); assert.equal(s.phase, 'choose'); assert.deepEqual(s.pending, { ball: 2 });
});
test('each ball once per turn: every other ball on the lawn can earn the choice in one turn, and no more than that', () => {
  const s = live({ count: 8 });
  for (let k = 1; k <= 7; k++) { assert.equal(resolveStroke(s, [hit(0, k)]).hit, k); chooseAfterHit(s, 'lie'); }
  assert.deepEqual(s.hit, [1, 2, 3, 4, 5, 6, 7]);
  const r = resolveStroke(s, [hit(0, 4)]);
  assert.equal(r.hit, null); assert.equal(r.spent, 4); assert.equal(r.turnOver, true); assert.equal(s.turn, 1);
});
test('each ball once per turn: a no-foot send that runs on into a third ball earns that ball, once', () => {
  const s = live({ count: 3 });
  resolveStroke(s, [hit(0, 1)]); chooseAfterHit(s, 'roll');
  let r = resolveStroke(s, [hit(0, 1), hit(0, 2)]);   // touching the ball being sent is not a hit; the third ball is
  assert.equal(r.hit, 2); assert.equal(r.spent, null); assert.equal(s.phase, 'choose');
  chooseAfterHit(s, 'roll');
  r = resolveStroke(s, [hit(0, 2), hit(0, 1)]);       // sending that one into the first: the first has been used
  assert.equal(r.hit, null); assert.equal(r.spent, 1); assert.equal(r.turnOver, true);
});
test('each ball once per turn, for everyone: the next player may hit a ball the last player used', () => {
  const s = live({ count: 3 });
  resolveStroke(s, [hit(0, 1)]); chooseAfterHit(s, 'lie'); resolveStroke(s, [hit(0, 2)]); chooseAfterHit(s, 'lie'); resolveStroke(s, []);
  assert.equal(s.turn, 1); assert.deepEqual(s.hit, []);
  assert.equal(resolveStroke(s, [hit(1, 2)]).hit, 2); assert.equal(s.phase, 'choose');
});
test('wickets then a hit in one shot: the wickets count and the buttons replace the shots left', () => {
  const s = newMatch({ count: 2 });
  const r = resolveStroke(s, [gate(0, 'w1', 1), gate(0, 'w2', 1), hit(0, 1)]);
  assert.equal(r.wickets, 2); assert.equal(s.players[0].next, 2); assert.equal(s.phase, 'choose');
  chooseAfterHit(s, 'mallet'); assert.equal(s.strokes, 1);
});
test('a hit then a wicket in one shot: the wicket does not count', () => {
  const s = live({ count: 2 });
  const r = resolveStroke(s, [hit(0, 1), gate(0, 'w2', 1)]);
  assert.equal(r.wickets, 0); assert.equal(s.players[0].next, 1); assert.equal(r.hit, 1);
});
test('a ball hit and put out in the same shot leaves one plain shot and no buttons', () => {
  const s = newMatch({ count: 4, mode: 'teams' }); ranked(s, [1, 0, 2, 3]);
  s.players[1].next = 15;
  const r = resolveStroke(s, [hit(0, 1), post(1, 'start')]);
  assert.deepEqual(r.out, [1]); assert.equal(s.players[1].finished, true);
  assert.equal(s.phase, 'stroke'); assert.equal(s.pending, null); assert.equal(s.strokes, 1); assert.equal(s.turn, 0);
});
test('partners: first with last, second with second-to-last, certain as soon as they can be', () => {
  const six = newMatch({ count: 6, mode: 'teams' });
  ranked(six, [2, 0, 5]); assert.deepEqual(teams(six), []); assert.equal(partnerOf(six, 5), null);
  ranked(six, [3]); assert.deepEqual(teams(six), [[5, 3]]); assert.equal(partnerOf(six, 2), null);
  ranked(six, [1]); assert.deepEqual(teams(six), [[2, 4], [0, 1], [5, 3]]);
  assert.equal(partnerOf(six, 4), 2); assert.equal(six.players[4].rank, null);   // the last ball is paired before it gets there
  const four = newMatch({ count: 4, mode: 'teams' });
  ranked(four, [3, 1]); assert.deepEqual(teams(four), []);
  ranked(four, [0]); assert.deepEqual(teams(four), [[3, 2], [1, 0]]);
  const eight = newMatch({ count: 8, mode: 'teams' });
  ranked(eight, [0, 1, 2, 3, 4]); assert.deepEqual(teams(eight), [[3, 4]]);
  ranked(eight, [5]); assert.equal(teams(eight).length, 2);
  ranked(eight, [6]); assert.equal(teams(eight).length, 4);
  assert.equal(partnerOf(newMatch({ count: 2 }), 0), null);   // a race has no partners
});
test('the far stake: the ball that hits it is to be set down beside it, and so is one knocked into it', () => {
  const s = newMatch({ count: 3 }); s.players[0].next = 7; s.players[1].next = 7; s.players[2].next = 3;
  let r = resolveStroke(s, [post(0, 'turn')]);
  assert.deepEqual(r.atStake, [0]); assert.equal(r.stake, 'turn'); assert.equal(s.strokes, 1);
  r = resolveStroke(s, [hit(0, 1), post(1, 'turn')]);   // Blue knocks Red into it: Red is set down there, Blue is not moved
  assert.deepEqual(r.atStake, [1]); assert.deepEqual(r.others, [1]);
  assert.deepEqual(resolveStroke(newMatch({ count: 2 }), [post(0, 'turn')]).atStake, []);   // not its next target: nothing
  assert.deepEqual(resolveStroke(newMatch({ count: 2 }), []).atStake, []);
});
test('the far stake: a ball the same shot carries on into or through wicket 7 stays where it stopped', () => {
  const w7 = W('w7'), through = { 0: [0, w7.z - CLEAR - 0.01] }, jaws = { 0: [0, w7.z - 0.01] }, short = { 0: [0, w7.z + 0.5] };
  let s = newMatch({ count: 2 }); s.players[0].next = 7;
  let r = resolveStroke(s, [post(0, 'turn'), gate(0, 'w7', -1)], lie(through));   // off the stake and back through the wicket
  assert.equal(r.stake, 'turn'); assert.equal(r.wickets, 1); assert.deepEqual(r.atStake, []); assert.equal(s.players[0].next, 9);
  s = newMatch({ count: 2 }); s.players[0].next = 7;
  r = resolveStroke(s, [post(0, 'turn'), gate(0, 'w7', -1)], lie(jaws));       // stopped in its jaws: it has begun it
  assert.deepEqual(r.begun, [0]); assert.deepEqual(r.atStake, []);
  s = newMatch({ count: 2 }); s.players[0].next = 7;
  r = resolveStroke(s, [post(0, 'turn')], lie(short));                          // stopped short of the wicket: set down by the stake
  assert.deepEqual(r.atStake, [0]);
});
test('the far stake: a ball set down beside it has not left the lawn, so the stake still earns its shot', () => {
  const s = newMatch({ count: 2 }); s.players[0].next = 7;
  let r = resolveStroke(s, [post(0, 'turn')], lie({ 0: [2, 99] }, [0]));   // it glanced off the stake and ran out past the end
  assert.deepEqual(r.atStake, [0]); assert.deepEqual(r.off, []); assert.equal(r.offEnds, false);
  assert.equal(r.turnOver, false); assert.equal(s.strokes, 1); assert.equal(s.turn, 0);
  const t = newMatch({ count: 2 }); t.players[0].next = 7;
  r = resolveStroke(t, [post(0, 'turn')], lie({ 0: [0, 15], 1: [9, 9] }, [1]));   // another ball off the lawn still ends the turn
  assert.deepEqual(r.atStake, [0]); assert.deepEqual(r.off, [1]); assert.equal(r.offEnds, true); assert.equal(r.turnOver, true);
});
test('two balls at the far stake in one shot rank in the order it happened; a knocked ball earns its owner no shot', () => {
  const s = newMatch({ count: 4, mode: 'teams' });
  s.players[2].next = 7; s.players[3].next = 7;
  const r = resolveStroke(s, [post(3, 'turn'), post(2, 'turn')]);
  assert.deepEqual(r.ranked, [3, 2]); assert.deepEqual(s.order, [3, 2]); assert.equal(s.players[3].rank, 0); assert.equal(s.players[2].rank, 1);
  assert.equal(r.turnOver, true); assert.equal(s.players[3].next, 8);
});
test('teams: the home stake puts you out, your turn ends, play skips you, and one partner out is not a win', () => {
  const s = newMatch({ count: 4, mode: 'teams' }); ranked(s, [0, 1, 2, 3]);   // pairs [0,3] and [1,2]
  s.players[0].next = 15;
  const r = resolveStroke(s, [post(0, 'start')]);
  assert.deepEqual(r.out, [0]); assert.equal(s.phase, 'stroke'); assert.equal(s.winner, null); assert.equal(r.turnOver, true); assert.equal(s.turn, 1);
  resolveStroke(s, []); resolveStroke(s, []); resolveStroke(s, []);
  assert.equal(s.turn, 1);   // 2, 3, then past 0 (out) back to 1
});
test('teams: both partners out wins, and an opponent can put you out', () => {
  const s = newMatch({ count: 4, mode: 'teams' }); ranked(s, [0, 1, 2, 3]);
  s.players[0].next = 16; s.players[0].finished = true; s.players[3].next = 15;
  s.turn = 1;
  const r = resolveStroke(s, [post(3, 'start')]);   // player 1 knocks 3 into the home stake
  assert.deepEqual(r.out, [3]); assert.deepEqual(s.winner, [0, 3]); assert.equal(s.phase, 'over');
});
test('race: first to the home stake wins', () => {
  const s = newMatch({ count: 2 }); s.players[0].next = 15;
  const r = resolveStroke(s, [post(0, 'start')]);
  assert.deepEqual(s.winner, [0]); assert.equal(s.phase, 'over'); assert.deepEqual(r.out, [0]);
});
test('names and size: Far stake, Home stake, and eight players fit a move', () => {
  const s = newMatch({ count: 8, mode: 'teams', names: Array(8).fill('Fourteen chars') });
  s.players[0].next = 7; assert.equal(targetName(s), 'Far stake');
  s.players[0].next = 15; assert.equal(targetName(s), 'Home stake');
  assert.ok(JSON.stringify(s).length < 3000);
});

// ---- doubles (a race of four) and rounds ----
const home = (s, ...ids) => ids.forEach(i => { s.players[i].next = SEQ.length - 1; });   // on the home stake

test('doubles: a race of four and nothing else; sides and names', () => {
  for (const [n, d] of [[1, false], [2, false], [3, false], [4, true]]) assert.equal(newMatch({ count: n }).doubles, d);
  for (const n of [4, 6, 8]) assert.equal(newMatch({ count: n, mode: 'teams' }).doubles, false);   // teams find their partners at the far stake
  const s = newMatch({ count: 4 }), i = newMatch({ count: 3 });
  assert.equal(s.round, 1); assert.equal(s.winSide, null);
  assert.deepEqual(SIDES, [[0, 2], [1, 3]]);
  assert.deepEqual([0, 1, 2, 3].map(id => sideOf(s, id)), [0, 1, 0, 1]);
  assert.equal(sideOf(i, 1), null); assert.equal(sideOf(newMatch({ count: 4, mode: 'teams' }), 1), null);
  assert.equal(sideName(s, 0), 'Blue & Black'); assert.equal(sideName(s, 1), 'Red & Yellow');
});
test('standings: sides in doubles, players otherwise, sorted by wickets, stable by id', () => {
  const s = newMatch({ count: 4 });
  assert.deepEqual(standings(s).map(r => r.side), [0, 1]);          // tie: id order
  s.players[1].next = 3; s.players[3].next = 2; s.players[0].next = 1;
  let st = standings(s);
  assert.deepEqual(st[0], { side: 1, ids: [1, 3], name: 'Red & Yellow', wickets: 5, home: 0 });
  assert.equal(st[1].wickets, 1);
  const m = newMatch({ names: ['A', 'B', 'C'], count: 3 });
  m.players[2].next = 4; m.players[1].next = 4; home(m, 0); m.players[0].finished = true;
  st = standings(m);
  assert.deepEqual(st.map(r => r.ids[0]), [0, 1, 2]);                 // 0 has 14 wickets, then the 4-4 tie by id
  assert.deepEqual(st[0], { side: null, ids: [0], name: 'A', wickets: 14, home: 1 });
  assert.equal(st[2].home, 0);
});
test('standings in teams: every ball alone until all the partners are set, then the pairs', () => {
  const s = newMatch({ count: 6, mode: 'teams' });
  s.players[4].next = 2;
  assert.deepEqual(standings(s).map(r => r.ids), [[4], [0], [1], [2], [3], [5]]);
  ranked(s, [0, 1, 2, 3]);                                           // one of the three pairs is certain (third with fourth): still every ball alone
  assert.equal(teams(s).length, 1); assert.equal(standings(s).length, 6);
  ranked(s, [4]);                                                    // 5 can only be last: 0 & 5, 1 & 4, 2 & 3
  const st = standings(s);
  assert.deepEqual(st.map(r => r.ids), [[1, 4], [2, 3], [0, 5]]);    // 14 wickets each, in the order of their places; then 7 (5 has run none)
  assert.deepEqual(st[1], { side: 2, ids: [2, 3], name: 'Black & Yellow', wickets: 14, home: 0 });
  assert.deepEqual(st[2], { side: 0, ids: [0, 5], name: 'Blue & Orange', wickets: 7, home: 0 });
});
test('doubles: a hit on a partner gives the four options, like any ball', () => {
  const s = live({ count: 4 });
  const r = resolveStroke(s, [hit(0, 2)]);
  assert.equal(r.hit, 2); assert.equal(s.phase, 'choose'); assert.equal(s.strokes, 1);
});
test('doubles: one partner home is out, the turn ends, later turns skip them, the match goes on', () => {
  const s = newMatch({ count: 4 });
  home(s, 0); s.strokes = 2;
  const r = resolveStroke(s, [post(0, 'start')]);
  assert.deepEqual(r.out, [0]);
  assert.equal(r.turnOver, true); assert.equal(s.phase, 'stroke'); assert.equal(s.winner, null); assert.equal(s.winSide, null);
  assert.equal(s.turn, 1);
  for (const who of [2, 3, 1, 2]) { resolveStroke(s, []); assert.equal(s.turn, who); }   // 0 is never up again
});
test('doubles: a ball knocked home by someone else is out too', () => {
  const s = newMatch({ count: 4 });
  home(s, 2);
  const r = resolveStroke(s, [post(2, 'start')]);
  assert.deepEqual(r.out, [2]); assert.equal(s.players[2].finished, true); assert.equal(s.phase, 'stroke');
  assert.equal(r.turnOver, true); assert.equal(s.turn, 1);
});
test('doubles: both partners home ends the match for that side', () => {
  const s = newMatch({ count: 4 });
  home(s, 0, 2); s.players[0].finished = true;                       // Blue already home
  s.turn = 2;
  const r = resolveStroke(s, [post(2, 'start')]);
  assert.equal(s.phase, 'over'); assert.equal(s.winSide, 0); assert.deepEqual(s.winner, [0, 2]);
  assert.deepEqual(r.out, [2]); assert.equal(r.turnOver, true);
});
test('doubles: both partners home in one shot, the last one completes the side', () => {
  const s = newMatch({ count: 4 });
  home(s, 0, 2);
  const r = resolveStroke(s, [post(2, 'start'), post(0, 'start')]);
  assert.equal(s.winSide, 0); assert.deepEqual(s.winner, [0, 2]); assert.equal(s.phase, 'over'); assert.deepEqual(r.out, [2, 0]);
});
test('doubles: an opponent getting home alone does not end the match', () => {
  const s = newMatch({ count: 4 });
  home(s, 1);
  resolveStroke(s, []);                                              // Blue's turn passes
  const r = resolveStroke(s, [post(1, 'start')]);
  assert.equal(s.phase, 'stroke'); assert.equal(s.winner, null); assert.equal(s.winSide, null);
  assert.deepEqual(r.out, [1]);
});
test('a ball that is out can never be hit, and a ball that goes out cannot hit another on its way', () => {
  const s = newMatch({ count: 4 });
  s.players[2].finished = true;
  assert.equal(resolveStroke(s, [hit(0, 2)]).hit, null);
  const d = newMatch({ count: 4 }); home(d, 0);
  const r = resolveStroke(d, [post(0, 'start'), hit(0, 1)]);
  assert.equal(r.hit, null); assert.deepEqual(d.hit, []); assert.equal(d.turn, 1);
});
test('three players: first ball home wins and winSide stays null', () => {
  const s = newMatch({ count: 3 });
  home(s, 0);
  const r = resolveStroke(s, [post(0, 'start')]);
  assert.deepEqual(s.winner, [0]); assert.equal(s.winSide, null); assert.equal(s.phase, 'over'); assert.deepEqual(r.out, [0]);
});
test('teams of four are not doubles: the partners come from the far stake, and winSide stays null', () => {
  const s = newMatch({ count: 4, mode: 'teams' }); ranked(s, [0, 1, 2, 3]);   // 0 & 3, 1 & 2
  home(s, 0, 2); resolveStroke(s, [post(0, 'start'), post(2, 'start')]);      // Blue and Black out: they are not partners here
  assert.equal(s.winner, null); assert.equal(s.winSide, null); assert.equal(s.phase, 'stroke');
});
test('round counter increments when the turn order wraps, for 1 to 8 balls', () => {
  for (const [n, mode] of [[1, 'race'], [2, 'race'], [3, 'race'], [4, 'race'], [6, 'teams'], [8, 'teams']]) {
    const s = newMatch({ count: n, mode });
    for (let i = 0; i < n - 1; i++) { endTurn(s); assert.equal(s.round, 1, `${n} balls mid-round`); }
    endTurn(s); assert.equal(s.round, 2, `${n} balls wrap`);
    for (let i = 0; i < n; i++) endTurn(s);
    assert.equal(s.round, 3);
  }
});
test('round counter with a finished player skipped, and with an old snapshot', () => {
  const s = newMatch({ count: 4 });
  s.players[3].finished = true; s.players[0].finished = true;
  s.turn = 2; endTurn(s);                                            // 3 and 0 skipped, wraps to 1
  assert.equal(s.turn, 1); assert.equal(s.round, 2);
  endTurn(s); assert.equal(s.turn, 2); assert.equal(s.round, 2);
  const old = newMatch({ count: 2 }); delete old.round;
  old.turn = 1; endTurn(old); assert.equal(old.round, 2);          // missing round counts as 1
});

// ---- Brad and Cooper's dogs ----
const LOOKS2 = ['polo', 'brad'];
/** Play one turn for whoever is up: a plain shot that earns nothing, or a wicket first when bonus > 0. */
function playTurn(s, bonus = 0) {
  if (bonus) resolveStroke(s, [gate(s.turn, SEQ[s.players[s.turn].next].gate, SEQ[s.players[s.turn].next].dir)]);   // a wicket: one more shot
  resolveStroke(s, []);
}
test('Brad: turns are counted per player as they begin, and bonus shots do not move the count', () => {
  const s = newMatch({ names: ['Ann', 'Brad'] });
  assert.deepEqual(s.players.map(p => p.turnsBegun), [1, 0]);
  playTurn(s, 1); assert.equal(s.turn, 1); assert.deepEqual(s.players.map(p => p.turnsBegun), [1, 1]);   // Ann ran a wicket: still one turn
  playTurn(s, 1); playTurn(s); assert.deepEqual(s.players.map(p => p.turnsBegun), [2, 2]);
});
test('Brad: in the backyard his 3rd and 13th turns are lost before a shot, and nobody else\'s are', () => {
  const s = newMatch({ names: ['Ann', 'Brad'] }), hits = [];
  for (let n = 0; n < 60 && s.players[1].turnsBegun <= 14; n++) {
    if (dogMess(s, LOOKS2, 'yard')) { hits.push([s.turn, s.players[s.turn].turnsBegun]); const before = s.strokesPlayed; forfeitTurn(s); assert.equal(s.strokesPlayed, before, 'no shot taken'); assert.equal(s.turn, 0, 'play passes on'); continue; }
    playTurn(s, n % 3 === 0 ? 1 : 0);
  }
  assert.deepEqual(hits, DOG_TURNS.map(t => [1, t]));
});
test('Brad: never on the beach club, never for another look, and not once a shot has been played', () => {
  const s = newMatch({ names: ['Ann', 'Brad'] });
  while (s.players[1].turnsBegun < 3 || s.turn !== 1) playTurn(s);
  assert.equal(dogMess(s, LOOKS2, 'yard'), true);
  assert.equal(dogMess(s, LOOKS2, 'turf'), false); assert.equal(dogMess(s, ['polo', 'haus'], 'yard'), false);
  s.turnStrokes = 1; assert.equal(dogMess(s, LOOKS2, 'yard'), false); assert.throws(() => forfeitTurn(s));
});
test('Brad: the choice after a hit, and the shot that follows it, are still the same turn', () => {
  const s = newMatch({ names: ['Ann', 'Brad'] });
  while (s.players[1].turnsBegun < 3 || s.turn !== 1) playTurn(s);
  s.players[1].next = 1; resolveStroke(s, [hit(1, 0)]); assert.equal(dogMess(s, LOOKS2, 'yard'), false);   // choosing
  chooseAfterHit(s, 'lie'); assert.equal(s.phase, 'stroke'); assert.equal(dogMess(s, LOOKS2, 'yard'), false);
  assert.throws(() => forfeitTurn(s));
});
test('Brad: a turn skipped because his ball is out is not counted, in doubles and in teams', () => {
  const s = newMatch({ names: ['A', 'B', 'C', 'D'] });
  s.players[1].finished = true; endTurn(s); assert.equal(s.turn, 2); assert.equal(s.players[1].turnsBegun, 0);
  const t = newMatch({ count: 6, mode: 'teams' });
  t.players[1].finished = true; endTurn(t); assert.equal(t.turn, 2); assert.deepEqual(t.players.map(p => p.turnsBegun), [1, 0, 1, 0, 0, 0]);
});
test('doubles: each ball\'s partner is the other ball of its side, from the first shot; a race of two or three has no partners', () => {
  const d = newMatch({ count: 4 });
  assert.deepEqual([0, 1, 2, 3].map(id => partnerOf(d, id)), [2, 3, 0, 1]);
  d.players[2].finished = true;   // a partner who is home is still the partner
  assert.equal(partnerOf(d, 0), 2);
  assert.deepEqual(teams(d), [], 'the pairs made at the far stake are for Teams alone');
  for (const count of [2, 3]) { const r = newMatch({ count }); for (let id = 0; id < count; id++) assert.equal(partnerOf(r, id), null); }
});
