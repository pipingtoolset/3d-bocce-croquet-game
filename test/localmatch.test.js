// A match on a shared phone survives a reload (audit A1): the record, the checks on it, and the two games carried on from one.
import test from 'node:test';
import assert from 'node:assert/strict';

const anything = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'length' ? 0 : anything()), apply: () => anything(), set: () => true });
globalThis.document = /** @type {any} */ ({ createElement: () => ({ width: 0, height: 0, getContext: () => anything() }) });
globalThis.Image = /** @type {any} */ (class { constructor() { this.complete = true; this.naturalWidth = 0; } addEventListener() {} });
const { THREE } = await import('../lib/stage.js');
const { createBocce } = await import('../sims/bocce/game.js');
const { createCroquet } = await import('../sims/croquet/game.js');
const rules = await import('../sims/bocce/rules.js');
const { cleanMatch, matchRecord, matchStore, describeMatch, MATCH_KEY } = await import('../lib/localmatch.js');

const noop = () => {}, copy = o => JSON.parse(JSON.stringify(o));
const FT = (ft, inch) => (ft * 12 + inch) * 0.0254;
function screen() {
  const stage = { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(50, 0.46, 0.1, 500), controls: { enabled: true },
    invalidate: noop, shadowFocus: noop, place: noop, goTo: noop, stepAnim: noop, setMood: noop, resetMood: noop, onFrame: () => noop };
  const seen = { handoffs: [], summaries: [] };
  const hud = new Proxy({ handoff: h => seen.handoffs.push(h), summary: sp => { if (sp) seen.summaries.push(sp); return null; } }, { get: (t, k) => (k in t ? t[k] : k === 'drag' ? () => noop : noop) });
  return { stage, hud, seen };
}
const memory = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };

/** The audit's frame-one fixture, played by the rules: each side's balls stop at these distances from the pallino, in turn order. */
function fixtureFrame() {
  const m = rules.newMatch({ mode: 2, names: ['Player 1 (Red)', 'Player 1 (Green)'] }), PAL = { x: 0, z: 12 };
  const left = [[FT(12, 6), FT(25, 10), FT(28, 10), FT(36, 1)], [FT(18, 9), FT(19, 10), FT(35, 1), FT(38, 8)]];
  rules.pallinoThrown(m, PAL, true);
  const spots = [];
  while (m.phase === 'ball') { const d = left[m.turn.team].shift(); spots.push({ x: 0, z: PAL.z - d }); rules.ballThrown(m, PAL, spots.slice()); }
  return m;
}
test('the audit fixture scores one point to Red, from the settled distances alone', () => {
  const m = fixtureFrame();
  assert.equal(m.phase, 'frameEnd'); assert.deepEqual(m.score, [1, 0]); assert.equal(m.last.winner, 0); assert.equal(m.last.points, 1);
  rules.nextFrame(m);
  assert.equal(m.frame, 2); assert.deepEqual(m.score, [1, 0]); assert.equal(m.turn.team, 0, 'Red won the frame and throws the pallino'); assert.deepEqual(m.thrown, [0, 0]); assert.equal(rules.ballsLeft(m, 0), 4); assert.equal(rules.ballsLeft(m, 1), 4);
});

/** A record as the shell writes it, for a bocce match in this state. */
const bocceRecord = m => matchRecord({ game: 'bocce', court: 'shell', players: [{ name: 'Player 1', look: 'polo' }, { name: 'Player 1', look: 'brad' }] },
  { m: copy(m), balls: m.balls.map(b => ({ x: b.x, z: b.z, team: b.team, out: false })), pallino: m.pallino ? { ...m.pallino } : null }, 1);

test('a saved bocce match in the middle of a change of ends carries on at 1-0, frame two, every time it is opened', () => {
  const end = fixtureFrame(), rec = cleanMatch(copy(bocceRecord(end)));
  assert.ok(rec, 'a finished frame is a good record');
  for (let reload = 0; reload < 3; reload++) {   // reload during "Walking to the other end", three times over
    const { stage, hud, seen } = screen(); let saved = null;
    const g = createBocce({ stage, hud, players: rec.players, net: null, court: rec.court, handoff: true, onSave: s => { saved = s; }, resume: rec.snap });
    g.tick(0.5);
    assert.equal(g.phase, 'summary', 'the frame result is shown again'); assert.deepEqual(g.state.score, [1, 0], `reload ${reload}: never scored twice`);
    assert.equal(seen.summaries[0].hold, true, 'on a shared phone the card waits for Continue');
    g.next(); g.tick(3);
    assert.equal(g.state.frame, 2); assert.deepEqual(g.state.score, [1, 0]); assert.equal(g.state.end, 1 - end.end, 'the other end');
    assert.equal(g.state.turn.team, 0); assert.equal(g.state.phase, 'pallino');
    assert.equal(g.phase, 'hand', 'after a reload the phone asks for the next thrower first'); assert.match(seen.handoffs[0].name, /\(Red\)/);
    const again = cleanMatch(copy(matchRecord({ game: 'bocce', court: 'shell', players: rec.players }, saved, 2)));
    assert.ok(again && again.snap.m.frame === 2 && again.snap.m.score.join() === '1,0', 'the change of ends was saved');
    g.dispose();
  }
});

test('a headless bocce frame played by throws is saved after each throw, and a reload mid-frame resumes the same lie', () => {
  const { stage, hud } = screen(); const saves = [];
  const players = [{ name: 'Ann', look: 'polo' }, { name: 'Bob', look: 'brad' }];
  const g = createBocce({ stage, hud, players, net: null, court: 'shell', onSave: s => saves.push(copy(s)) });
  const until = ok => { for (let t = 0; t < 40 && !ok(); t += 0.05) g.tick(0.05); return ok(); };
  for (let k = 0; k < 4; k++) { assert.ok(until(() => g.phase === 'aim'), `stuck in ${g.phase}`); g.throw(0.55, k * 2 - 3); assert.ok(until(() => saves.length > k), 'saved once the ball stopped'); }
  const last = saves[saves.length - 1], rec = cleanMatch(copy(matchRecord({ game: 'bocce', court: 'shell', players }, last, 1)));
  assert.ok(rec, 'a mid-frame record passes the checks');
  const two = screen(), h = createBocce({ stage: two.stage, hud: two.hud, players, net: null, court: 'shell', resume: rec.snap });
  h.tick(0.5);
  assert.deepEqual(h.state.thrown, last.m.thrown); assert.deepEqual(h.state.turn, last.m.turn);
  assert.deepEqual(h.snapshot().balls.map(b => [b.x.toFixed(4), b.z.toFixed(4)]), last.balls.map(b => [b.x.toFixed(4), b.z.toFixed(4)]));
  g.dispose(); h.dispose();
});

test('a croquet practice is saved after every shot and carries on from the lie it left', () => {
  const players = [{ name: 'Ann', look: 'polo' }, { name: 'Polo (bot)', look: 'shades' }, { name: 'Cap (bot)', look: 'cap' }, { name: 'Brad (bot)', look: 'brad' }];
  const about = { game: 'croquet', court: 'yard', players, mode: 'teams', bots: [1, 2, 3] };
  const { stage, hud } = screen(); const saves = [];
  let seed = 3; const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const g = createCroquet({ stage, hud, players, net: null, court: 'yard', mode: 'teams', bots: [1, 2, 3], rng, memory: null, onSave: s => saves.push(copy(s)) });
  // play Ann's shots (a wicket earns another) until the bots have had theirs: every scored shot is saved, bots' too
  for (let k = 0; k < 400 && saves.length < 4; k++) { if (g.phase === 'aim') g.stroke(0.6, null); g.tick(0.05); }
  assert.ok(saves.length >= 4, `${saves.length} saves, phase ${g.phase}, turn ${g.state.turn}`);
  assert.ok(saves.some(x => x.s.turn !== 0), 'the bots\' shots were saved too');
  const rec = cleanMatch(copy(matchRecord(about, saves[saves.length - 1], 1)));
  assert.ok(rec, 'the croquet record passes the checks');
  const two = screen(), h = createCroquet({ stage: two.stage, hud: two.hud, players, net: null, court: 'yard', mode: 'teams', bots: [1, 2, 3], rng, memory: null, resume: rec.snap });
  assert.equal(h.state.turn, rec.snap.s.turn); assert.equal(h.state.strokesPlayed, rec.snap.s.strokesPlayed);
  assert.deepEqual(h.snapshot().balls, rec.snap.balls);
  assert.match(describeMatch(rec).title, /practice/);
  g.dispose(); h.dispose();
});

test('a record that is old, edited, cut short or not a match is thrown away, never half-loaded', () => {
  const good = bocceRecord(fixtureFrame());
  assert.ok(cleanMatch(copy(good)));
  const bad = [null, 'x', [], { ...copy(good), v: 0 }, { ...copy(good), rules: 99 }, { ...copy(good), court: 'moon' }, { ...copy(good), game: 'darts' }, { ...copy(good), players: [] }];
  const edit = f => { const r = copy(good); f(r); return r; };
  bad.push(edit(r => { r.snap.m.score = [11, 0]; }));          // a win that was never played
  bad.push(edit(r => { r.snap.balls.pop(); }));                // a ball missing
  bad.push(edit(r => { r.snap.m.thrown = [9, 0]; }));          // more balls than a player has
  bad.push(edit(r => { r.snap.m.turn = { team: 0, player: 1 }; r.snap.m.phase = 'ball'; }));
  bad.push(edit(r => { delete r.snap.m.lastThrower; }));
  for (const [i, r] of bad.entries()) assert.equal(cleanMatch(r), null, `case ${i}`);
});

test('the store: written, read back, dropped; a broken record is removed; with no storage nothing happens', () => {
  const mem = memory(), st = matchStore(mem), m = fixtureFrame(), rec = bocceRecord(m);
  st.put({ game: 'bocce', court: 'shell', players: rec.players }, rec.snap, 5);
  assert.equal(st.get().snap.m.score[0], 1);
  st.drop(); assert.equal(st.get(), null);
  mem.setItem(MATCH_KEY, '{broken'); assert.equal(st.get(), null); assert.equal(mem.getItem(MATCH_KEY), null);
  const none = matchStore(null); none.put({ game: 'bocce', court: 'shell', players: rec.players }, rec.snap); assert.equal(none.get(), null);
});

test('a croquet phone shared by two people asks for the next one when the turn passes, and never online', () => {
  const players = [{ name: 'Sam (Blue)', look: 'polo' }, { name: 'Sam (Red)', look: 'brad' }];
  const { stage, hud, seen } = screen();
  const g = createCroquet({ stage, hud, players, net: null, court: 'turf', mode: 'race', memory: null, handoff: true });
  for (let k = 0; k < 600 && g.phase !== 'hand'; k++) { if (g.phase === 'aim') g.stroke(0.15, 90); g.tick(0.05); }   // a soft shot off to the side: the turn passes
  assert.equal(g.phase, 'hand'); assert.equal(seen.handoffs.length, 1); assert.equal(seen.handoffs[0].name, 'Sam (Red)'); assert.match(seen.handoffs[0].line, /Red ball/);
  g.ready(); g.tick(0.5); assert.equal(g.phase, 'aim'); assert.equal(g.state.turn, 1);
  g.dispose();
  const on = screen(), o = createCroquet({ stage: on.stage, hud: on.hud, players, net: { mine: [0], send: noop }, court: 'turf', mode: 'race', memory: null, handoff: true });
  for (let k = 0; k < 600 && o.state.turn === 0; k++) { if (o.phase === 'aim') o.stroke(0.15, 90); o.tick(0.05); }
  assert.equal(on.seen.handoffs.length, 0, 'online every player has their own phone'); o.dispose();
});
