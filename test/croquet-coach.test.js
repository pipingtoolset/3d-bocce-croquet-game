// The first-game guide for croquet (sims/croquet/coach.js): which tip is due at which moment, what is remembered, and,
// with the whole game run under Node on a stand-in screen, that the tips come at the right moments of a real first turn
// and change nothing but what the hint line and the pop card say.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COACH_KEY, STEPS, TIPS, freshMemo, readMemo, nextTip, skipped, createCoach, skipCoach, resetCoach, coachOn, browserStorage } from '../sims/croquet/coach.js';

/** Storage that lives in the test. broken: 'read' or 'write' makes that side throw, as a private window may. */
function memory(broken = '') {
  const m = new Map();
  return { m, getItem: k => { if (broken === 'read') throw new Error('no'); return m.has(k) ? m.get(k) : null; },
    setItem: (k, v) => { if (broken === 'write') throw new Error('full'); m.set(k, String(v)); }, removeItem: k => { m.delete(k); } };
}
const screen = () => { const seen = { hints: [], pops: [] }; return { seen, hud: { hint: t => seen.hints.push(t), pop: p => seen.pops.push(p), toast: () => { throw new Error('the guide does not use the toast'); } } }; };

// ---- the core ----
test('there is a tip for each of the five moments, three to five of them as one-line hints', () => {
  assert.deepEqual(STEPS, ['aim', 'power', 'wicket', 'hit', 'pass']);
  for (const k of STEPS) { assert.ok(TIPS[k].line.length > 20, k); assert.ok(['hint', 'pop'].includes(TIPS[k].via), k); }
  assert.ok(TIPS.pass.title && TIPS.pass.seconds > 0);
});
test('the words follow the house rules: shot, far stake, home stake, feet and inches', () => {
  const all = STEPS.map(k => `${TIPS[k].title || ''} ${TIPS[k].line}`).join(' ');
  assert.doesNotMatch(all, /\bstrokes?\b|\bturning stake\b|\bfinishing stake\b|\bpeg\b|\bhoops?\b|\broquet|\bmetres?\b|\bmeters?\b|\bcm\b|\bkm\b/i);
  assert.match(all, /far stake/); assert.match(all, /home stake/); assert.match(all, /feet and inches/); assert.match(all, /\bshot\b/);
  assert.match(TIPS.hit.line, /one of four/); assert.match(TIPS.hit.line, /foot on/); assert.match(TIPS.hit.line, /no foot/); assert.match(TIPS.hit.line, /mallet head away/); assert.match(TIPS.hit.line, /play it here/);
});
test('each tip is due once, and the guide is over when all five have been shown', () => {
  let memo = freshMemo();
  for (const k of STEPS) {
    const r = nextTip(memo, k);
    assert.equal(r.tip, TIPS[k]); assert.equal(r.moment, k);
    assert.equal(nextTip(r.memo, k).tip, null, `${k} came twice`);
    memo = r.memo;
  }
  assert.deepEqual(memo, { seen: STEPS, off: true });
  for (const k of STEPS) assert.equal(nextTip(memo, k).tip, null);
});
test('no tip for a bot or another phone, for a moment it does not know, or once skipped; and then nothing is remembered', () => {
  const memo = freshMemo();
  assert.deepEqual(nextTip(memo, 'aim', false), { memo, tip: null, moment: null });
  assert.equal(nextTip(memo, 'loft').tip, null);
  assert.equal(nextTip(null, 'aim').tip, null);
  assert.equal(nextTip(skipped(memo), 'aim').tip, null);
  assert.deepEqual(skipped({ seen: ['aim'], off: false }), { seen: ['aim'], off: true });
  assert.deepEqual(memo, freshMemo(), 'the memo given was changed');
});
test('given several moments, the first not yet shown is the one', () => {
  const a = nextTip(freshMemo(), ['wicket', 'aim']); assert.equal(a.moment, 'wicket');
  const b = nextTip(a.memo, ['wicket', 'aim']); assert.equal(b.moment, 'aim');
  assert.equal(nextTip(b.memo, ['wicket', 'aim']).tip, null);
  assert.deepEqual(b.memo.seen, ['aim', 'wicket'], 'kept in the order of the steps');
});
test('what storage holds is read with care', () => {
  for (const junk of [null, '', 'x', '7', '"done"', '{}', '{"seen":5}', '[]']) assert.deepEqual(readMemo(junk), freshMemo(), String(junk));
  assert.deepEqual(readMemo('{"seen":["power","nonsense","aim","aim"]}'), { seen: ['aim', 'power'], off: false });
  assert.deepEqual(readMemo('{"seen":[],"off":true}'), { seen: [], off: true });
  assert.equal(readMemo(JSON.stringify({ seen: STEPS })).off, true);
});

// ---- the guide with a screen and a memory ----
test('a hint tip stands in for the usual hint once, then the usual hint is back; a tip marked after follows the usual words', () => {
  const store = memory(), { hud, seen } = screen(), coach = createCoach({ hud, storage: store });
  assert.equal(coach.on, true);
  assert.equal(coach.hint('aim', 'Drag to aim'), true);
  assert.equal(coach.hint('aim', 'Drag to aim'), false);
  assert.equal(coach.hint('hit', 'You hit Red (Bob).'), true);
  assert.equal(coach.hint('hit', 'You hit Red (Bob).'), false);
  assert.deepEqual(seen.hints, [TIPS.aim.line, 'Drag to aim', `You hit Red (Bob). ${TIPS.hit.line}`, 'You hit Red (Bob).']);
  assert.deepEqual(JSON.parse(store.m.get(COACH_KEY)), { seen: ['aim', 'hit'], off: false });
  assert.ok(COACH_KEY.startsWith('sf.'));
});
test('the usual hint is still shown for a bot, and nothing is used up', () => {
  const { hud, seen } = screen(), coach = createCoach({ hud, storage: memory() });
  assert.equal(coach.hint('aim', 'Bot plays', false), false); assert.equal(coach.pop('pass', false), false);
  assert.deepEqual(seen, { hints: ['Bot plays'], pops: [] }); assert.deepEqual(coach.seen, []);
});
test('the card for the turn passing shows once, and never where a hint was asked for', () => {
  const { hud, seen } = screen(), coach = createCoach({ hud, storage: memory() });
  assert.equal(coach.hint('pass', 'usual'), false, 'a card tip must not come out as a hint');
  assert.equal(coach.pop('aim'), false, 'a hint tip must not come out as a card');
  assert.equal(coach.pop('pass'), true); assert.equal(coach.pop('pass'), false);
  assert.deepEqual(seen.pops, [{ icon: TIPS.pass.icon, title: 'Turn over', line: TIPS.pass.line, seconds: 5 }]);
  assert.deepEqual(seen.hints, ['usual']);
});
test('a second match on the same phone picks up where the first left off', () => {
  const store = memory(), one = createCoach({ hud: screen().hud, storage: store });
  one.hint('aim'); one.hint('power');
  const { hud, seen } = screen(), two = createCoach({ hud, storage: store });
  assert.deepEqual(two.seen, ['aim', 'power']);
  two.hint('aim', 'usual'); two.hint(['wicket', 'aim'], 'usual');
  assert.deepEqual(seen.hints, ['usual', TIPS.wicket.line]);
});
test('skipping stops it for good, and Settings can stop it or start it again', () => {
  const store = memory(), { hud, seen } = screen(), coach = createCoach({ hud, storage: store });
  coach.hint('aim', 'usual'); coach.skip();
  assert.equal(coach.on, false); coach.hint('power', 'usual'); coach.pop('pass');
  assert.deepEqual(seen, { hints: [TIPS.aim.line, 'usual'], pops: [] });
  assert.equal(coachOn(store), false);
  assert.equal(createCoach({ hud: screen().hud, storage: store }).on, false);
  assert.equal(resetCoach(store), true); assert.equal(coachOn(store), true); assert.equal(store.m.has(COACH_KEY), false);
  assert.equal(skipCoach(store), true); assert.equal(coachOn(store), false);
  assert.deepEqual(JSON.parse(store.m.get(COACH_KEY)), { seen: [], off: true });
});
test('with nowhere to remember, the guide says nothing: no storage, storage that cannot be read, storage that cannot be written', () => {
  for (const storage of [null, memory('read'), memory('write')]) {
    const { hud, seen } = screen(), coach = createCoach({ hud, storage });
    coach.hint('aim', 'usual'); coach.hint('power', 'usual'); coach.pop('pass'); coach.skip();
    assert.deepEqual(seen, { hints: ['usual', 'usual'], pops: [] });
  }
  assert.equal(browserStorage(), null, 'under Node there is no browser storage, so the game runs here with no guide');
  assert.equal(skipCoach(null), false); assert.equal(resetCoach(null), false); assert.equal(coachOn(null), false);
  const { hud, seen } = screen(); createCoach({ hud }).hint('aim', 'usual'); assert.deepEqual(seen.hints, ['usual']);
});

// ---- in the game itself, without a screen (as test/croquet-online.test.js runs it) ----
const anything = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'length' ? 0 : anything()), apply: () => anything(), set: () => true });
globalThis.document = /** @type {any} */ ({ createElement: () => ({ width: 0, height: 0, getContext: () => anything() }) });
globalThis.Image = /** @type {any} */ (class { constructor() { this.complete = true; this.naturalWidth = 0; } addEventListener() {} });
const { THREE } = await import('../lib/stage.js');
const { createCroquet } = await import('../sims/croquet/game.js');
const { WICKETS, SEQ } = await import('../sims/croquet/course.js');
const { CROQUET_VERSION } = await import('../sims/common/version.js');
const noop = () => {};
/** One phone, its player on seat 0 and bots on the rest. more.memory: where the guide remembers (left out: the game's own default). */
function phone(more = {}) {
  const stage = { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(50, 0.46, 0.1, 500), controls: { enabled: true },
    invalidate: noop, shadowFocus: noop, place: noop, goTo: noop, stepAnim: noop, setMood: noop, resetMood: noop, onFrame: () => noop };
  const seen = { hints: [], pops: [], toasts: [] };
  const hud = new Proxy({ hint: t => seen.hints.push(t), pop: p => { if (p) seen.pops.push(p); }, toast: t => seen.toasts.push(t), summary: () => null },
    { get: (t, k) => (k in t ? t[k] : k === 'drag' ? () => noop : noop) });
  const sent = [];
  let seed = 7; const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const game = createCroquet({ stage, hud, players: ['Ann', 'Bob', 'Cap', 'Polo'].map((name, i) => ({ name, look: ['polo', 'shades', 'cap', 'polo'][i] })), onExit: noop,
    net: more.net === false ? null : { mine: [0], send: ev => sent.push(ev) }, court: '', mode: 'teams', bots: [1, 2, 3], rng, ...('memory' in more ? { memory: more.memory } : {}) });
  const until = (ok, seconds = 60) => { for (let t = 0; t < seconds; t += 0.05) { if (ok()) return true; game.tick(0.05); } return ok(); };
  return { game, sent, until, seen };
}
const w1 = WICKETS.find(w => w.id === SEQ[0].gate);
/** A first turn: aim, set the power, run wicket 1, hit Red's ball, play it from there, and a soft shot that ends the turn. */
function firstTurn(p) {
  const { game, until } = p, marks = {};
  assert.ok(until(() => game.phase === 'aim', 10)); marks.aim = p.seen.hints.at(-1);
  game.pull(0.3); marks.power = p.seen.hints.at(-1);
  game.put(0, w1.x, w1.z - SEQ[0].dir * 0.5); game.stroke(0.38, SEQ[0].dir > 0 ? 0 : 180);
  assert.ok(until(() => game.phase === 'aim' && game.state.players[0].next === 1, 30), `wicket 1 was not run: next ${game.state.players[0].next}, phase ${game.phase}`);
  marks.wicket = p.seen.hints.at(-1);
  const me = game.world().get(0); game.put(1, me.x + 0.5, me.z); game.stroke(0.4, 90);
  assert.ok(until(() => game.phase === 'choose', 30), `no hit: phase ${game.phase}`); marks.hit = p.seen.hints.at(-1);
  game.choose('lie'); assert.equal(game.phase, 'aim'); marks.afterHit = p.seen.hints.at(-1);
  const pops = p.seen.pops.length; game.stroke(0.05, 270);
  assert.ok(until(() => game.state.turn !== 0, 30), 'the turn never passed'); marks.pass = p.seen.pops.slice(pops);
  return marks;
}
test('a first turn on a phone that has never played: each tip at its own moment, once', () => {
  const store = memory(), p = phone({ memory: store }), m = firstTurn(p);
  assert.equal(m.aim, TIPS.aim.line);
  assert.equal(m.power, TIPS.power.line);
  assert.equal(m.wicket, TIPS.wicket.line);
  assert.equal(m.hit, `You hit Red (Bob (bot)). ${TIPS.hit.line}`);
  assert.equal(m.afterHit, 'Drag left or right to aim, then set the power');
  assert.deepEqual(m.pass.map(x => x.title), ['Turn over']);
  assert.deepEqual(p.game.coach.seen, STEPS); assert.equal(p.game.coach.on, false);
  for (const k of STEPS.filter(k => TIPS[k].via === 'hint')) assert.equal(p.seen.hints.filter(h => h.includes(TIPS[k].line)).length, 1, `${k} was said more than once`);
  // the bots play on: nothing more from the guide
  assert.ok(p.until(() => p.game.state.turn === 0 && p.game.phase === 'aim', 600), 'the bots never gave the turn back');
  assert.equal(p.seen.pops.filter(x => x.title === 'Turn over').length, 1);
  assert.equal(p.seen.hints.at(-1), 'Drag left or right to aim, then set the power');
});
test('the next match on that phone has no tips, and a phone with nowhere to remember never had any', () => {
  const store = memory(); firstTurn(phone({ memory: store }));
  const usual = { aim: 'Drag left or right to aim, then set the power', power: 'Pull straight down for power and let go. Lean the pull off the line to curl it', hit: 'You hit Red (Bob (bot)).' };
  for (const more of [{ memory: store }, { memory: null }, {}]) {   // {}: the game's own default, which under Node is no storage
    const p = phone(more), m = firstTurn(p);
    assert.equal(m.aim, usual.aim); assert.equal(m.power, usual.power); assert.equal(m.wicket, usual.aim); assert.equal(m.hit, usual.hit);
    assert.deepEqual(m.pass, []); assert.deepEqual(p.seen.pops, []);
  }
});
test('the guide changes nothing about the match: the same lawn, the same moves to the room, the same toasts and the same rules version', () => {
  const a = phone({ memory: memory() }), b = phone({ memory: null });
  firstTurn(a); firstTurn(b);
  for (const p of [a, b]) assert.ok(p.until(() => p.game.state.turn === 0 && p.game.phase === 'aim', 600));
  assert.deepEqual(a.game.snapshot(), b.game.snapshot());
  assert.deepEqual(a.sent, b.sent);
  assert.ok(a.sent.length >= 6);
  assert.deepEqual(a.seen.toasts, b.seen.toasts);
  assert.equal(CROQUET_VERSION, 6);
});
test('no tip on a send or while placing a mallet head away: those steps keep their own words', () => {
  const p = phone({ memory: memory() }), { game, until } = p;
  assert.ok(until(() => game.phase === 'aim', 10));
  game.put(0, w1.x, w1.z - SEQ[0].dir * 0.5); game.stroke(0.38, SEQ[0].dir > 0 ? 0 : 180);
  assert.ok(until(() => game.phase === 'aim' && game.state.players[0].next === 1, 30));
  const me = game.world().get(0); game.put(1, me.x + 0.5, me.z); game.stroke(0.4, 90);
  assert.ok(until(() => game.phase === 'choose', 30));
  game.choose('foot');
  assert.match(p.seen.hints.at(-1), /^Foot on your ball\./);
  game.pull(0.2); assert.equal(p.seen.hints.at(-1), 'Pull down for power and let go to strike');
  assert.ok(!game.coach.seen.includes('power'), 'the power tip was spent on a send');
});
test('sharing one phone: the card for the turn passing waits for a turn that goes to someone not on this phone', () => {
  const p = phone({ memory: memory(), net: false }), { game, until } = p;   // no room: seat 0 is the only person, the bots are played here
  assert.ok(until(() => game.phase === 'aim', 10));
  game.stroke(0.05, 90);
  assert.ok(until(() => game.state.turn !== 0, 30));
  assert.deepEqual(p.seen.pops.map(x => x.title), ['Turn over']);   // a bot is up next: nobody's buttons are under the card
});
