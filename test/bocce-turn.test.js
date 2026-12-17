import test from 'node:test';
import assert from 'node:assert/strict';
import { newMatch, pallinoThrown, ballThrown } from '../sims/bocce/rules.js';
import { turnWords, turnLine, seatTag } from '../sims/bocce/turn.js';

const PAL = { x: 0, z: 10 };
const at = (s, d) => ballThrown(s, PAL, [...s.balls.map(b => ({ x: b.x, z: b.z })), { x: 0, z: PAL.z - d }]);

test('the audit case: Green throws all four without beating Red, then Red is told to take the phone, not to throw again', () => {
  const s = newMatch({ mode: 2, names: ['Red', 'Green'] }); pallinoThrown(s, PAL, true);
  at(s, 0.3);                                  // Red, close
  for (let i = 0; i < 4; i++) { assert.equal(s.turn.team, 1); at(s, 1 + i); }
  assert.equal(s.turn.team, 0); assert.equal(s.inTeam, 0);
  const w = turnWords(s);
  assert.equal(w.act, 'Pass to Red'); assert.equal(w.left, '3 balls left'); assert.equal(w.point, 'Red has the point');
  assert.ok(!/again/i.test(turnLine(s)));
});
test('"Throw again" only for the same player throwing again', () => {
  const s = newMatch({ mode: 2 }); pallinoThrown(s, PAL, true);
  at(s, 0.5); at(s, 1);                        // Red in, Green throws and stays out
  assert.equal(turnWords(s).act, 'Throw again');
});
test('who holds the point and who throws next are separate facts', () => {
  const s = newMatch({ mode: 2 }); pallinoThrown(s, PAL, true);
  at(s, 1); at(s, 0.5);                        // Green takes the point: Red throws next
  const w = turnWords(s); assert.equal(w.act, 'Pass to Red'); assert.equal(w.point, 'Green has the point');
});
test('2 v 2: a team-mate taking over is a pass, never "throw again"', () => {
  const s = newMatch({ mode: 4 }); pallinoThrown(s, PAL, true);
  at(s, 0.5);                                  // Red 1 in
  at(s, 1);                                    // Green 1 out: Green throws again, by the other team-mate
  assert.equal(s.turn.team, 1); assert.notEqual(s.turn.player, 1);
  assert.equal(turnWords(s).act, 'Pass to team-mate');
});
test('level: the same side throws again, by a team-mate in 2 v 2', () => {
  const s = newMatch({ mode: 4 }); pallinoThrown(s, PAL, true);
  at(s, 1); at(s, 1);                          // level
  assert.equal(s.inTeam, null); assert.equal(turnWords(s).point, 'Level'); assert.equal(turnWords(s).act, 'Pass to team-mate');
});
test('on separate phones there is no phone to pass: the side throws', () => {
  const s = newMatch({ mode: 2 }); pallinoThrown(s, PAL, true); at(s, 0.3);
  assert.equal(turnWords(s, false).act, 'Green throws');
});
test('the pallino and the first ball', () => {
  const s = newMatch({ mode: 2 }); assert.equal(turnWords(s).act, 'Throw the pallino');
  pallinoThrown(s, PAL, true); assert.equal(turnWords(s).act, 'First ball'); assert.equal(turnWords(s).left, '4 balls left');
});
test('seat tags', () => { assert.equal(seatTag(1, 2), 'Green'); assert.equal(seatTag(2, 4), 'Red 2'); });
test('once the next thrower has taken the phone it is just their throw', () => {
  const s = newMatch({ mode: 2 }); pallinoThrown(s, PAL, true); at(s, 0.3);
  assert.equal(turnWords(s, true, true).act, 'Your throw'); assert.equal(turnWords(s, true, false).act, 'Pass to Green');
});
