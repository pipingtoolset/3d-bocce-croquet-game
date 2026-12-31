import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWorld, R, MASS, START, LAWN, MALLET_HEAD, WICKETS, STAKES, speedFor } from '../sims/croquet/course.js';
import { newMatch } from '../sims/croquet/rules.js';
import { FOOT_SHARE, ROLL_SHARE, STAKE_SPOT, dir, enter, placeAgainst, placeMalletHead, launch, sendSpeed, advance, bringIn, removeOut, setByStake, playMove } from '../sims/croquet/shots.js';

// two balls on the level beach-club turf, off the centre line so no wicket is in the way
const two = (court = 'turf') => { const w = makeWorld(court), a = w.add(0, 1.5, 3, R, MASS), b = w.add(1, 1.5, 5, R, MASS); return { w, a, b }; };
const apart = (p, q) => Math.hypot(p.x - q.x, p.z - q.z);
const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

test('a heading of 0 looks up the lawn and a positive one turns toward +x', () => {
  assert.ok(near(dir(0).x, 0) && near(dir(0).z, 1)); assert.ok(near(dir(90).x, 1) && near(dir(90).z, 0));
});
test('a ball comes into play in front of the start stake, beside any ball already there', () => {
  const s = newMatch({ count: 2 }), w = makeWorld('yard');
  const a = enter(s, w, 0), b = enter(s, w, 1);
  assert.deepEqual([a.x, a.z], [START.x, START.z]); assert.equal(b.z, START.z); assert.ok(apart(a, b) >= 2 * R);
  assert.equal(s.players[0].inPlay, true); assert.equal(s.players[1].inPlay, true); assert.equal(w.balls.length, 2);
});
test('foot-on send: the striker does not move at all, the other ball goes down the line, and no hit is recorded', () => {
  const { w, a, b } = two(); placeAgainst(w, a, b, 0); const at = { x: a.x, z: a.z };
  launch(w, { by: 0, a: 0, p: 0.5, from: at, k: 'foot', o: 1 }); w.settle();
  assert.deepEqual({ x: a.x, z: a.z }, at); assert.ok(b.z > 6, `sent ball stopped at ${b.z}`); assert.ok(Math.abs(b.x - 1.5) < 0.01);
  assert.ok(!w.events.some(e => e.type === 'hit'));
});
test('no-foot send: both roll down the line and the sent ball goes about three times as far', () => {
  const { w, a, b } = two(); placeAgainst(w, a, b, 0); const a0 = a.z, b0 = b.z;
  launch(w, { by: 0, a: 0, p: 0.5, from: { x: a.x, z: a.z }, k: 'roll', o: 1 }); w.settle();
  const ratio = (b.z - b0) / (a.z - a0);
  assert.ok(a.z > a0 + 0.3); assert.ok(ratio > 2.2 && ratio < 3.8, `ratio ${ratio}`);
  assert.ok(!w.events.some(e => e.type === 'hit'));
});
test('the sent ball leaves at the share of a normal shot\'s speed that its kind gives', () => {
  assert.ok(near(sendSpeed(0.5, 'foot'), FOOT_SHARE * speedFor(0.5))); assert.ok(near(sendSpeed(0.5, 'roll'), ROLL_SHARE.other * speedFor(0.5)));
  assert.equal(FOOT_SHARE, 0.9); assert.deepEqual(ROLL_SHARE, { other: 0.85, striker: 0.5 });
});
test('a normal shot through launch is today\'s strike', () => {
  const w1 = makeWorld('yard'), b1 = w1.add(0, 0, 0, R, MASS);
  launch(w1, { by: 0, a: 10, p: 0.6, from: { x: 1.5, z: 3 } }); w1.settle();
  const w2 = makeWorld('yard'), b2 = w2.add(0, 1.5, 3, R, MASS), u = dir(10), sp = speedFor(0.6);
  w2.strike(b2, u.x * sp, u.z * sp); w2.settle();
  assert.deepEqual([b1.x, b1.z], [b2.x, b2.z]);
});
test('the same move gives the same result', () => {
  const run = () => { const { w, a, b } = two('yard'); placeAgainst(w, a, b, 25); launch(w, { by: 0, a: 25, p: 0.8, from: { x: a.x, z: a.z }, k: 'roll', o: 1 }); w.settle(); return [a.x, a.z, b.x, b.z]; };
  assert.deepEqual(run(), run());
});
test('launch clears the events of the shot before', () => {
  const { w, a } = two(); w.events.push({ type: 'old' });
  launch(w, { by: 0, a: 0, p: 0.2, from: { x: a.x, z: a.z } });
  assert.ok(!w.events.some(e => e.type === 'old'));
});
test('placeAgainst: touching, behind the other ball on the line of aim', () => {
  const { w, a, b } = two();
  assert.equal(placeAgainst(w, a, b, 0), 0);
  assert.ok(near(apart(a, b), 2 * R + 0.0005)); assert.ok(a.z < b.z); assert.ok(near(a.x, b.x));
  placeAgainst(w, a, b, 90); assert.ok(a.x < b.x); assert.ok(near(a.z, b.z));
});
test('placeAgainst steps the aim round a third ball or a wire that is in the way', () => {
  const { w, a, b } = two(); const c = w.add(2, 1.5, 5 - 2 * R - 0.0005, R, MASS);   // sitting where the striker would go for an aim of 0
  const used = placeAgainst(w, a, b, 0);
  assert.notEqual(used, 0); assert.ok(Math.abs(used) <= 180); assert.ok(apart(a, c) >= 2 * R); assert.ok(near(apart(a, b), 2 * R + 0.0005));
  const wk = WICKETS[0], w2 = makeWorld('yard'), s2 = w2.add(0, 0, 0, R, MASS), o2 = w2.add(1, wk.x + 0.1, wk.z + 2 * R + 0.0005, R, MASS);   // straight behind it is a wire
  placeAgainst(w2, s2, o2, 0);
  for (const p of w2.posts) assert.ok(apart(s2, p) >= R + p.r, `on ${p.id}`);
});
test('placeMalletHead: nine inches clear on the side asked for', () => {
  const { w, a, b } = two();
  assert.equal(placeMalletHead(w, a, b, 90), 90);
  assert.ok(near(apart(a, b) - 2 * R, MALLET_HEAD)); assert.ok(a.x > b.x); assert.ok(near(a.z, b.z));
  assert.ok(near(MALLET_HEAD, 0.2286, 1e-6));   // 9 inches
});
test('placeMalletHead at the boundary, on a third ball, or on a wire ends up inside the lawn and clear', () => {
  const w = makeWorld('yard'), a = w.add(0, 0, 0, R, MASS), b = w.add(1, LAWN.half - 0.05, 10, R, MASS);
  const used = placeMalletHead(w, a, b, 90);   // straight out over the boundary
  assert.notEqual(used, 90); assert.ok(Math.abs(a.x) <= LAWN.half - R && a.z >= R && a.z <= LAWN.len - R); assert.ok(near(apart(a, b) - 2 * R, MALLET_HEAD));
  const t = two(), c = t.w.add(2, 1.5 + 2 * R + MALLET_HEAD, 5, R, MASS);   // a third ball on the spot asked for
  placeMalletHead(t.w, t.a, t.b, 90);
  assert.ok(apart(t.a, c) >= 2 * R); assert.ok(near(apart(t.a, t.b) - 2 * R, MALLET_HEAD));
  const wk = WICKETS[0], w3 = makeWorld('yard'), s3 = w3.add(0, 0, 0, R, MASS), o3 = w3.add(1, wk.x + 0.1, wk.z - 2 * R - MALLET_HEAD, R, MASS);   // the spot asked for is a wire
  placeMalletHead(w3, s3, o3, 0);
  for (const p of w3.posts) assert.ok(apart(s3, p) >= R + p.r, `on ${p.id}`);
});
test('advance rolls the world on, and stops a ball that is 2.5 m past the boundary', () => {
  const w = makeWorld('yard'), b = w.add(0, LAWN.half - 0.5, 8, R, MASS);   // the backyard: the beach club's curb keeps every ball in
  w.strike(b, 6, 0);
  assert.equal(advance(w, 30), true); assert.ok(b.x > LAWN.half - 0.5);
  while (advance(w, 300));
  assert.ok(b.x > LAWN.half + 2.5 && b.x < LAWN.half + 2.6, `stopped at ${b.x - LAWN.half} m past the line`); assert.equal(w.moving, false);
});
test('bringIn: a ball off the lawn comes back a mallet head inside and clear of others, and reports who moved', () => {
  const w = makeWorld('yard'), a = w.add(0, LAWN.half + 1, 5, R, MASS), b = w.add(1, LAWN.half - MALLET_HEAD, 5, R, MASS), c = w.add(2, 0, 5, R, MASS);
  assert.deepEqual(bringIn(w), [0]);
  assert.ok(near(a.x, LAWN.half - MALLET_HEAD)); assert.ok(apart(a, b) >= 2 * R); assert.deepEqual([c.x, c.z], [0, 5]);
  assert.deepEqual(bringIn(w), []);
});
test('removeOut takes a finished player\'s ball off the lawn', () => {
  const s = newMatch({ count: 3 }), w = makeWorld('yard'); for (const id of [0, 1, 2]) enter(s, w, id);
  s.players[1].finished = true;
  assert.deepEqual(removeOut(s, w), [1]); assert.deepEqual(w.balls.map(b => b.id), [0, 2]); assert.equal(w.get(1), undefined);
});
test('playMove scores through the rules: a straight ball from the start runs wicket 1', () => {
  const s = newMatch({ count: 1 }), w = makeWorld('yard'); enter(s, w, 0);
  const b = w.get(0), r = playMove(s, w, { by: 0, a: 0, p: 0.4, from: { x: b.x, z: b.z } });
  assert.equal(r.result.wickets, 1); assert.equal(s.players[0].next, 1); assert.deepEqual(r.moved, []); assert.equal(w.moving, false);
});
test('playMove brings a ball in, and takes a ball that went out off the lawn', () => {
  const s = newMatch({ count: 2 }), w = makeWorld('yard'); enter(s, w, 0); enter(s, w, 1);
  const b = w.get(0); b.x = LAWN.half - 1; b.z = 8;
  const r = playMove(s, w, { by: 0, a: 90, p: 1, from: { x: b.x, z: b.z } });   // a full swing straight off the side
  assert.deepEqual(r.moved, [0]); assert.ok(near(b.x, LAWN.half - MALLET_HEAD));
  // the same swing on the beach club banks off the curb: nothing leaves the lawn, so nothing is brought in
  const s2 = newMatch({ count: 1 }), w2 = makeWorld('turf'); enter(s2, w2, 0);
  const b2 = w2.get(0); b2.x = LAWN.half - 1; b2.z = 8;
  const r2 = playMove(s2, w2, { by: 0, a: 90, p: 1, from: { x: b2.x, z: b2.z } });
  assert.deepEqual(r2.moved, []); assert.ok(Math.abs(b2.x) <= LAWN.half - R + 1e-9); assert.ok(w2.events.some(e => e.type === 'wall'), 'it banked');
  s.players[1].next = 15; const o = w.get(1); o.x = 0; o.z = 2;   // ball 1 lies up the lawn from the home stake, which is all it has left
  const t = playMove(s, w, { by: 1, a: 180, p: 0.5, from: { x: 0, z: 2 } });
  assert.deepEqual(t.result.out, [1]); assert.equal(w.get(1), undefined); assert.deepEqual(s.winner, [1]);
});
// ---- the far stake: the ball that hits it is set down just to its left, facing home (Coop, 2026-12-31) ----
const FAR_STAKE = STAKES.turn, W7 = WICKETS.find(k => k.id === 'w7');
/** A match of that many, every ball in play, Blue through wicket 7 and lying 2 ft in front of the far stake. */
function atFarStake(court, count = 2) {
  const s = newMatch({ count }), w = makeWorld(court);
  for (const p of s.players) enter(s, w, p.id);
  s.players[0].next = 7; const b = w.get(0); b.x = 0; b.z = FAR_STAKE.z - 0.6;
  return { s, w, b };
}
test('the spot by the far stake: a mallet head to its left as the player faces home, level with it, on the lawn', () => {
  assert.ok(near(FAR_STAKE.x - STAKE_SPOT.x, MALLET_HEAD) && STAKE_SPOT.z === FAR_STAKE.z);
  // left, facing home: wickets 3 and 5, on the right-hand side going out, are on that side of the lawn (-x)
  assert.ok(STAKE_SPOT.x < FAR_STAKE.x && WICKETS.find(k => k.id === 'w3').x < 0);
  assert.ok(Math.abs(STAKE_SPOT.x) < LAWN.half - MALLET_HEAD && STAKE_SPOT.z < LAWN.len - MALLET_HEAD);
});
for (const court of ['yard', 'turf']) test(`hitting the far stake on ${court}: the ball is set down on the spot and plays its next shot from there`, () => {
  const { s, w, b } = atFarStake(court);
  const { result, moved } = playMove(s, w, { by: 0, a: 0, p: 0.5, from: { x: b.x, z: b.z } });
  assert.equal(result.stake, 'turn'); assert.deepEqual(result.atStake, [0]); assert.deepEqual(moved, []);
  assert.deepEqual([b.x, b.z], [STAKE_SPOT.x, STAKE_SPOT.z]);
  assert.equal(s.turn, 0); assert.equal(s.strokes, 1); assert.equal(s.players[0].next, 8);
});
test('from the spot the shot home is open: a straight ball runs wicket 7 on the level turf, and the stake is on its right', () => {
  const { s, w, b } = atFarStake('turf');
  playMove(s, w, { by: 0, a: 0, p: 0.3, from: { x: b.x, z: b.z } });
  const a = Math.atan2(W7.x - b.x, W7.z - b.z) * 180 / Math.PI, u = dir(a);
  // the stake lies on the right of the line of aim (a right-handed player stands on its left), clear of the swing
  const side = (FAR_STAKE.x - b.x) * u.z - (FAR_STAKE.z - b.z) * u.x;
  assert.ok(side < -0.15, `the stake is ${(-side).toFixed(2)} m to the right of the line`);
  const { result } = playMove(s, w, { by: 0, a, p: 0.3, from: { x: b.x, z: b.z } });
  assert.equal(result.wickets, 1, 'it did not run wicket 7'); assert.equal(s.players[0].next, 9);
});
test('a ball that glances off the far stake and runs off the lawn is set down by the stake, and the turn goes on', () => {
  const { s, w, b } = atFarStake('yard');
  // aimed to clip the stake's edge at full power: it carries on past the end of the lawn
  const a = Math.atan2(0.055, FAR_STAKE.z - b.z) * 180 / Math.PI;
  const { result, moved } = playMove(s, w, { by: 0, a, p: 1, from: { x: b.x, z: b.z } });
  assert.equal(result.stake, 'turn'); assert.equal(result.offEnds, false); assert.deepEqual(moved, []);
  assert.deepEqual([b.x, b.z], [STAKE_SPOT.x, STAKE_SPOT.z]); assert.equal(s.turn, 0); assert.equal(s.strokes, 1);
});
test('setByStake: a second ball, or one that finds a ball lying on the spot, goes a ball\'s width further left', () => {
  const w = makeWorld('turf'), a = w.add(0, 2, 2, R, MASS), b = w.add(1, 3, 3, R, MASS), c = w.add(2, -3, 3, R, MASS);
  assert.deepEqual(setByStake(w, [1, 0, 7]), [1, 0]);   // in the order given; a ball that is not on the lawn is passed over
  assert.deepEqual([b.x, b.z], [STAKE_SPOT.x, STAKE_SPOT.z]);
  assert.ok(a.z === STAKE_SPOT.z && a.x < b.x && apart(a, b) >= 2 * R, `second ball at ${a.x}`);
  assert.deepEqual(setByStake(w, [2]), [2]);
  assert.ok(c.z === STAKE_SPOT.z && c.x < a.x && apart(c, a) >= 2 * R && apart(c, b) >= 2 * R, `third ball at ${c.x}`);
  assert.deepEqual([b.x, b.z], [STAKE_SPOT.x, STAKE_SPOT.z]);   // nobody already there was moved
});
test('a ball knocked into the far stake by another is set down beside it too; the ball that knocked it stays put', () => {
  const { s, w } = atFarStake('turf', 3);
  s.players[0].next = 3; s.players[1].next = 7;
  const blue = w.get(0), red = w.get(1); red.x = 0; red.z = FAR_STAKE.z - 0.3; blue.x = 0; blue.z = FAR_STAKE.z - 1.2;
  const { result } = playMove(s, w, { by: 0, a: 0, p: 0.35, from: { x: blue.x, z: blue.z } });
  assert.equal(result.hit, 1); assert.deepEqual(result.atStake, [1]); assert.equal(s.players[1].next, 8);
  assert.deepEqual([red.x, red.z], [STAKE_SPOT.x, STAKE_SPOT.z]);
  assert.ok(apart(blue, STAKE_SPOT) > 2 * R, 'Blue was moved as well');
});
test('placeAgainst on the curbed lawn never sets the striker\'s ball down in the concrete; in the backyard it may sit just past the boundary', () => {
  const w = makeWorld('turf'), a = w.add(0, 0, 3, R, MASS), b = w.add(1, LAWN.half - R, 10, R, MASS);   // the other ball lies against the curb
  const used = placeAgainst(w, a, b, -90);   // sent straight off the curb, the striker's ball would be inside it
  assert.notEqual(used, -90); assert.ok(Math.abs(a.x) <= LAWN.half - R + 1e-12 && a.z >= R && a.z <= LAWN.len - R, 'inside the curb'); assert.ok(near(apart(a, b), 2 * R + 0.0005));
  const y = makeWorld('yard'), ya = y.add(0, 0, 3, R, MASS), yb = y.add(1, LAWN.half - R, 10, R, MASS);
  assert.equal(placeAgainst(y, ya, yb, -90), -90); assert.ok(ya.x > LAWN.half, 'no curb: just past the boundary, and brought in after the shot');
});
