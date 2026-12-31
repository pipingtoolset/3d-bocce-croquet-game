// The croquet game with the other players on their own phones, run here without a screen: what one phone does with the
// news the room sends it (someone left, someone came back, a shot played elsewhere) and which moves it hands over to be sent.
import { test } from 'node:test';
import assert from 'node:assert/strict';

// A canvas that takes any drawing and draws nothing: the yard and the name labels paint their textures on one.
const anything = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'length' ? 0 : anything()), apply: () => anything(), set: () => true });
globalThis.document = /** @type {any} */ ({ createElement: () => ({ width: 0, height: 0, getContext: () => anything() }) });
// The faces on the round map load as images: here each one is "in" at once, with nothing in it (the map draws an initial instead).
globalThis.Image = /** @type {any} */ (class { constructor() { this.complete = true; this.naturalWidth = 0; } addEventListener() {} });
const { THREE } = await import('../lib/stage.js');
const { createCroquet } = await import('../sims/croquet/game.js');
const { forfeitTurn } = await import('../sims/croquet/rules.js');
const { makeWorld, R, MASS, STAKES } = await import('../sims/croquet/course.js');
const { playMove, STAKE_SPOT } = await import('../sims/croquet/shots.js');

const noop = () => {};
const NAMES = ['Ann', 'Bob', 'Cap', 'Brad'], LOOK = ['polo', 'shades', 'cap', 'brad'];
/**
 * One phone in a match of four (Teams in Coop's backyard unless more says otherwise). seat: the seat its player holds.
 * bots: the seats a bot plays as the match stands. more: { mode, court, card }; card: the round card stays up until the
 * test closes it (without it no card shows, as when the screen has something else on it). onResult: told who won.
 * Returns the game, the moves it handed over to be sent, a way to run its clock until something is true, and what the
 * screen was asked to show: seen.cards (round cards), seen.clips (the win video), seen.banners, seen.scores, seen.pops,
 * and seen.down ('clip' or 'banner' each time one was taken off the screen).
 */
function phone(seat, bots, more = {}) {
  const stage = { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(50, 0.46, 0.1, 500), controls: { enabled: true },
    invalidate: noop, shadowFocus: noop, place: noop, goTo: noop, stepAnim: noop, setMood: noop, resetMood: noop, onFrame: () => noop };
  const seen = { cards: [], clips: [], banners: [], scores: [], pops: [], down: [] };
  const screen = {
    summary: spec => { if (!spec || !more.card) return null; seen.cards.push(spec); return { redraw: noop }; },
    bumper: clip => { if (clip) seen.clips.push(clip); else seen.down.push('clip'); },   // the test ends the clip by calling its onDone
    banner: b => { if (b) seen.banners.push(b); else seen.down.push('banner'); },
    score: items => { seen.scores.push(items); },
    pop: p => { if (p) seen.pops.push(p); },
  };
  const hud = new Proxy(screen, { get: (t, k) => (k in t ? t[k] : k === 'drag' ? () => noop : noop) });   // every other readout takes what it is given
  const sent = [];
  let seed = 7; const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;   // the bots' small errors, the same every run
  const game = createCroquet({ stage, hud, players: NAMES.map((name, i) => ({ name, look: LOOK[i] })), onExit: noop,
    net: { mine: [seat], send: ev => sent.push(ev) }, court: more.court || '', mode: more.mode || 'teams', bots, rng, onResult: more.onResult });
  /** Run the clock in small steps until ok() holds; false if it never does within that many seconds. */
  const until = (ok, seconds = 60) => { for (let t = 0; t < seconds; t += 0.05) { if (ok()) return true; game.tick(0.05); } return ok(); };
  return { game, sent, until, seen };
}
const copy = o => JSON.parse(JSON.stringify(o));
/** A shot from another phone that this one takes as it stands (it is not that ball's turn here), leaving the lawn as lie has it. */
const jump = lie => ({ t: 'stroke', by: 2, a: 0, p: 0.2, from: { x: 0, z: 2 }, line: 'Cap: a shot', toast: '', after: lie });
/** The lawn as it stands, but with Brad (seat 3) about to begin his third turn: the one Cooper's dogs cost him in the backyard. */
function bradsThird(game) { const lie = copy(game.snapshot()); lie.s.turn = 3; lie.s.strokes = 1; lie.s.hit = []; lie.s.turnStrokes = 0; lie.s.players[3].turnsBegun = 3; return lie; }
/** That lawn after the turn was lost. */
function lost(lie) { const after = copy(lie); forfeitTurn(after.s); return after; }
const inTheAir = g => g.phase === 'swing' || g.phase === 'roll';

test('walking into a match where all the room has stored is someone leaving: this phone can still play its own first shot', () => {
  // Bob left before anyone played. The room already lists his seat as a bot's, then its record of events arrives: that he left.
  const { game, until } = phone(0, [1, 2, 3]);
  game.remote([{ t: 'left', seat: 1 }]);
  assert.ok(until(() => game.phase === 'aim', 10), `stuck in "${game.phase}"`);
  assert.equal(game.state.turn, 0);
});
test('walking into a match where the first player has left and no shot is stored: this phone plays the bot on that ball', () => {
  const { game, sent, until } = phone(1, [0, 2, 3]);   // Ann (seat 0) left; Bob's phone is now the one that plays the bots
  game.remote([{ t: 'left', seat: 0 }]);
  assert.ok(until(() => sent.some(e => e.t === 'stroke' && e.by === 0), 30), `no bot shot for the first ball; stuck in "${game.phase}"`);
});
test('news that someone left, heard a second time while a bot shot is in the air, does not stop play', () => {
  const { game, sent, until } = phone(0, [1, 2, 3]);
  assert.ok(until(() => game.phase === 'aim', 10));
  game.stroke(0.12, 90);   // a soft shot to the side: the turn passes to the bot on seat 1
  assert.ok(until(() => game.state.turn === 1 && inTheAir(game), 30), 'the bot on seat 1 never played');
  const before = sent.length;
  game.remote([{ t: 'left', seat: 1 }]);   // a bot has that seat already: nothing new
  assert.ok(until(() => sent.length >= before + 3, 120), `play stopped after ${sent.length - before} more shot(s), in "${game.phase}"`);
});
test('news that changes nothing, heard while waiting for another person, leaves this phone waiting for them', () => {
  const { game, until } = phone(1, [2, 3]);   // Ann (seat 0, a person on her own phone) is to play
  assert.ok(until(() => game.phase === 'wait', 10));
  game.remote([{ t: 'left', seat: 2 }]);
  game.tick(5);
  assert.equal(game.phase, 'wait');
  assert.equal(game.state.turn, 0);
  assert.equal(game.state.strokesPlayed, 0);
});
test('a bot shot still in the air when its player comes back and plays is taken back, never sent', () => {
  const { game, sent, until } = phone(0, [1, 2, 3]);
  assert.ok(until(() => game.phase === 'aim', 10));
  game.stroke(0.12, 90);
  assert.ok(until(() => game.state.turn === 1 && game.phase !== 'swing' && game.phase !== 'roll' && sent.length === 1, 30));
  const lie = game.snapshot();   // the lawn after the first shot, as the room has it
  assert.ok(until(() => inTheAir(game), 30), 'the bot on seat 1 never played');
  // Bob is back and has played his own shot from that lie; both reach this phone while its bot shot for his ball is rolling
  const hers = JSON.parse(JSON.stringify(lie));
  hers.s.players[1].inPlay = true; hers.balls = hers.balls.filter(b => b.id !== 1).concat({ id: 1, x: 1, z: 3 });
  hers.s.turn = 2; hers.s.turns += 1; hers.s.strokesPlayed += 1; hers.s.hit = []; hers.s.strokes = 1;
  game.remote([{ t: 'back', seat: 1 }, { t: 'stroke', by: 1, a: 0, p: 0.2, from: { x: 0.1, z: 1.3716 }, line: 'Bob: his own shot', toast: 'Bob played', after: hers }]);
  assert.ok(until(() => sent.length >= 2, 60), 'play did not go on');
  assert.deepEqual(game.bots, [2, 3]);
  assert.equal(sent.filter(e => e.by === 1).length, 0, 'the bot shot for a ball whose player had played was sent');
  assert.equal(sent[1].by, 2);
  assert.equal(sent[1].after.s.strokesPlayed, hers.s.strokesPlayed + 1);   // the next shot was played from his lie
});

// ---- Brad's lost turn (Coop's backyard, his 3rd and 13th turns), the round card and the win video, with other phones in the match ----
test('Brad\'s lost turn, played on his own phone, is shown here as it happened: this phone takes the lie it left and sends nothing', () => {
  const { game, sent, until, seen } = phone(0, [1, 2]);   // Brad (seat 3) is a person on his own phone
  assert.ok(until(() => game.phase === 'aim', 10));
  const lie = bradsThird(game);
  game.remote([jump(lie)]);
  assert.ok(until(() => game.phase === 'wait' && game.state.turn === 3, 10), `stuck in "${game.phase}"`);
  game.remote([{ t: 'forfeit', by: 3, line: 'Brad stepped in what Cooper\'s dogs left and loses the turn', after: lost(lie) }]);
  assert.equal(game.mishap, true, 'the mishap is not shown'); assert.equal(seen.pops.length, 1);
  assert.ok(until(() => game.phase === 'aim', 10), `stuck in "${game.phase}"`);
  assert.equal(game.mishap, false); assert.equal(game.state.turn, 0); assert.equal(game.state.round, 2);
  assert.deepEqual(sent, [], 'it was his phone\'s to send');
});
test('a lost turn is sent by the phone that plays it, with that ball\'s seat: Brad\'s own phone, or the one playing the bots when a bot plays as Brad', () => {
  for (const [seat, bots, who] of [[3, [1, 2], 'Brad'], [0, [1, 2, 3], 'Brad (bot)']]) {
    const { game, sent, until } = phone(seat, bots);
    assert.ok(until(() => game.phase === (seat === 0 ? 'aim' : 'wait'), 10));
    game.remote([jump(bradsThird(game))]);
    assert.ok(until(() => game.mishap, 10), `seat ${seat}: no mishap; stuck in "${game.phase}"`);
    assert.ok(until(() => sent.length > 0, 10), `seat ${seat}: nothing sent; stuck in "${game.phase}"`);
    const ev = sent[0];
    assert.equal(ev.t, 'forfeit'); assert.equal(ev.by, 3); assert.equal(ev.line, `${who} stepped in what Cooper's dogs left and loses the turn`);
    assert.equal(ev.after.s.turn, 0); assert.equal(ev.after.s.players[3].turnsBegun, 3); assert.equal(ev.after.s.strokesPlayed, game.state.strokesPlayed, 'no shot was played');
    assert.ok(until(() => game.phase === (seat === 0 ? 'aim' : 'wait') && game.state.turn === 0, 10), `seat ${seat}: stuck in "${game.phase}"`);
    assert.equal(sent.filter(e => e.t === 'forfeit').length, 1, 'sent once');
  }
});
test('a phone that does not play the bots waits for a bot\'s lost turn to come from the room', () => {
  const { game, sent, until } = phone(1, [2, 3]);   // Ann (seat 0) holds the lowest seat: her phone plays the bots
  assert.ok(until(() => game.phase === 'wait', 10));
  game.remote([jump(bradsThird(game))]);
  game.tick(8);
  assert.equal(game.phase, 'wait'); assert.equal(game.mishap, false); assert.equal(game.state.turn, 3); assert.deepEqual(sent, []);
});
test('a bot\'s lost turn still being shown when its player comes back is dropped, never sent: the room\'s word stands', () => {
  // Brad is back and his own phone has played the lost turn: both reach this phone while its bot is still hopping off the lawn
  const a = phone(0, [1, 2, 3]);
  assert.ok(a.until(() => a.game.phase === 'aim', 10));
  const lie = bradsThird(a.game);
  a.game.remote([jump(lie)]);
  assert.ok(a.until(() => a.game.mishap, 10));
  a.game.remote([{ t: 'back', seat: 3 }, { t: 'forfeit', by: 3, line: 'Brad stepped in what Cooper\'s dogs left and loses the turn', after: lost(lie) }]);
  assert.ok(a.until(() => a.game.phase === 'aim' && a.game.state.turn === 0, 10), `stuck in "${a.game.phase}"`);
  assert.deepEqual(a.sent, []); assert.deepEqual(a.game.bots, [1, 2]);
  // Brad is back but has not played yet: the turn is his to lose on his own phone, and this phone waits for it
  const b = phone(0, [1, 2, 3]);
  assert.ok(b.until(() => b.game.phase === 'aim', 10));
  b.game.remote([jump(bradsThird(b.game))]);
  assert.ok(b.until(() => b.game.mishap, 10));
  b.game.remote([{ t: 'back', seat: 3 }]);
  b.game.tick(8);
  assert.equal(b.game.phase, 'wait'); assert.equal(b.game.state.turn, 3); assert.deepEqual(b.sent, []); assert.deepEqual(b.game.bots, [1, 2]);
});
test('the round card holds the next shot, a bot\'s too, until it closes, and news from the room waits behind it', () => {
  const { game, sent, until, seen } = phone(1, [2, 3], { card: true });   // Ann plays on her own phone; this is Bob's
  assert.ok(until(() => game.phase === 'wait', 10));
  // Ann's first shot comes in; Bob plays his; the bots on seats 2 and 3 are Ann's phone's to play, so their shots come from the room
  const one = copy(game.snapshot()); one.s.turn = 1; one.s.turns = 2; one.s.strokesPlayed = 1; one.s.players[1].turnsBegun = 1;
  game.remote([jump(one)]);
  assert.ok(until(() => game.phase === 'aim', 10), `stuck in "${game.phase}"`);
  game.stroke(0.12, 90);   // a soft shot to the side: Bob's turn is over
  assert.ok(until(() => sent.length === 1 && game.state.turn === 2 && game.phase === 'wait', 30), `stuck in "${game.phase}"`);
  // the last shot of the round, by the bot on seat 3, shown here as it was played: back to Ann, and round 2
  const end = copy(game.snapshot()); end.s.turn = 3; end.s.turns += 1; end.s.players[3].turnsBegun = 1;
  game.remote([jump(end)]);
  assert.ok(until(() => game.phase === 'wait' && game.state.turn === 3, 10));
  const next = copy(end); next.s.players[3].inPlay = true; next.balls.push({ id: 3, x: 0.4, z: 3 }); next.s.turn = 0; next.s.turns += 1; next.s.round = 2; next.s.strokesPlayed += 1; next.s.players[0].turnsBegun = 2;
  game.remote([{ t: 'stroke', by: 3, a: 0, p: 0.2, from: { x: 0.3, z: 1.5 }, line: 'Brad (bot): a shot', toast: '', after: next }]);
  assert.ok(until(() => game.summary, 30), `no round card; stuck in "${game.phase}"`);
  assert.equal(seen.cards.length, 1); assert.equal(seen.cards[0].rows.length, 4); assert.equal(seen.cards[0].seconds, 5);
  seen.cards[0].canvas.draw(anything(), 320, 420);   // the plan of the lawn draws, pins and all
  // Ann's next shot arrives while the card is up: it waits
  const later = copy(next); later.s.turn = 1; later.s.turns += 1; later.s.strokesPlayed += 1; later.s.players[1].turnsBegun = 2;
  game.remote([{ t: 'stroke', by: 0, a: 0, p: 0.2, from: { x: 0, z: 1.5 }, line: 'Ann: a shot', toast: '', after: later }]);
  game.tick(3);
  assert.equal(game.summary, true, 'the card went by itself'); assert.equal(game.state.turn, 0, 'a shot was played behind the card');
  seen.cards[0].onDone();
  assert.ok(until(() => game.phase === 'aim' && game.state.turn === 1, 30), `stuck in "${game.phase}"`);
  assert.equal(seen.cards.length, 1); assert.equal(sent.length, 1);
});
test('a round the bots finish on this phone shows the card too, and no bot plays until it closes', () => {
  const { game, sent, until, seen } = phone(0, [1, 2, 3], { card: true });
  assert.ok(until(() => game.phase === 'aim', 10));
  game.stroke(0.12, 90);
  assert.ok(until(() => game.summary, 240), `no round card; stuck in "${game.phase}" on turn ${game.state.turn}`);
  assert.equal(game.state.round, 2); assert.equal(game.state.turn, 0);
  const n = sent.length; game.tick(6);
  assert.equal(game.summary, true); assert.equal(sent.length, n);
  seen.cards[0].onDone();
  assert.ok(until(() => game.phase === 'aim', 10), `stuck in "${game.phase}"`);
});
test('the shell is told who won once a match, and again after a rematch from either phone', () => {
  const results = [], { game, until, seen } = phone(0, [1, 2], { onResult: r => results.push(r) });
  assert.ok(until(() => game.phase === 'aim', 10));
  assert.equal(results.length, 0);
  const won = copy(game.snapshot()); won.s.phase = 'over'; won.s.winner = [0, 2]; won.s.turns = 31; won.s.strokesPlayed = 80; won.s.players[0].next = 3;
  game.remote([jump(won)]);
  assert.ok(until(() => game.phase === 'over', 10));
  assert.equal(results.length, 1, 'told before the clip ends');
  assert.deepEqual(results[0], { game: 'croquet', mode: 'teams', winners: [0, 2], names: ['Ann', 'Cap (bot)'], wickets: [3, 0, 0, 0], key: '31-80' });
  seen.clips[0].onDone();   // the clip ends and the result goes up: the same win, not told twice
  assert.equal(seen.banners.length, 1); assert.equal(results.length, 1);
  seen.banners[0].actions.find(a => a.label === 'Rematch').onClick();
  assert.ok(until(() => game.phase === 'aim' && game.state.winner === null, 10));
  game.remote([jump(won)]);   // the rematch ends on the very same count
  assert.ok(until(() => game.phase === 'over', 10)); assert.equal(results.length, 2);
  game.remote([{ t: 'rematch' }]);   // a rematch from another phone
  assert.ok(until(() => game.phase === 'aim' && game.state.winner === null, 10));
  const lost = copy(won); lost.s.winner = [1, 3];
  game.remote([jump(lost)]);
  assert.ok(until(() => game.phase === 'over', 10)); assert.equal(results.length, 3);
  assert.deepEqual(results[2].winners, [1, 3]); assert.deepEqual(results[2].names, ['Bob (bot)', 'Brad']);
});
test('the win: the video once, then the result; after a rematch, started here or on another phone, the next win shows it again', () => {
  const { game, sent, until, seen } = phone(0, [1, 2]);
  assert.ok(until(() => game.phase === 'aim', 10));
  const won = copy(game.snapshot()); won.s.phase = 'over'; won.s.winner = [0, 2];
  game.remote([jump(won)]);
  assert.ok(until(() => game.phase === 'over', 10));
  assert.equal(seen.clips.length, 1); assert.equal(seen.clips[0].src, 'media/win-croquet.mp4'); assert.equal(seen.banners.length, 0, 'the result waits for the clip');
  seen.clips[0].onDone();
  assert.equal(seen.banners.length, 1); assert.equal(seen.banners[0].title, 'Blue and Black win!'); assert.equal(seen.clips.length, 1);
  seen.banners[0].actions.find(a => a.label === 'Rematch').onClick();   // this player taps Rematch
  assert.deepEqual(sent.map(e => e.t), ['rematch']);
  assert.ok(until(() => game.phase === 'aim' && game.state.winner === null, 10), `stuck in "${game.phase}"`);
  game.remote([jump(won)]);
  assert.ok(until(() => game.phase === 'over', 10));
  assert.equal(seen.clips.length, 2, 'the second match\'s win has its clip');
  game.remote([{ t: 'rematch' }]);   // someone else taps Rematch while that clip is still playing here
  assert.ok(until(() => game.phase === 'aim' && game.state.winner === null, 10), `stuck in "${game.phase}"`);
  seen.clips[1].onDone();   // the old clip ending late changes nothing
  assert.equal(game.phase, 'aim'); assert.equal(seen.banners.length, 1);
  game.remote([jump(won)]);
  assert.ok(until(() => game.phase === 'over', 10));
  assert.equal(seen.clips.length, 3);
});
test('a phone catching up on several shots at once shows a round card only when the last of them ended the round', () => {
  // a reload, or walking back in: the room's record arrives in one piece. Round 1 ended two shots ago and round 2 is under way
  const a = phone(1, [2, 3], { card: true });
  assert.ok(a.until(() => a.game.phase === 'wait', 10));
  const one = copy(a.game.snapshot()); one.s.turn = 3; one.s.turns = 4; one.s.strokesPlayed = 3; for (const p of one.s.players) p.turnsBegun = 1;
  const two = copy(one); two.s.turn = 0; two.s.turns = 5; two.s.strokesPlayed = 4; two.s.round = 2; two.s.players[0].turnsBegun = 2;
  const three = copy(two); three.s.turn = 1; three.s.turns = 6; three.s.strokesPlayed = 5; three.s.players[1].turnsBegun = 2;
  a.game.remote([jump(one), jump(two), jump(three)]);
  assert.ok(a.until(() => a.game.phase === 'aim' && a.game.state.turn === 1, 10), `stuck in "${a.game.phase}"`);
  assert.equal(a.seen.cards.length, 0, 'a card for a round that ended two shots ago');
  // the same record as far as the shot that ended the round: the card is the news
  const b = phone(1, [2, 3], { card: true });
  assert.ok(b.until(() => b.game.phase === 'wait', 10));
  b.game.remote([jump(one), jump(two)]);
  assert.ok(b.until(() => b.game.summary, 10), `no round card; stuck in "${b.game.phase}"`);
  assert.equal(b.seen.cards.length, 1); assert.equal(b.seen.cards[0].kicker, 'Round 1 complete');
  b.seen.cards[0].onDone();
  assert.ok(b.until(() => b.game.phase === 'wait' && b.game.state.turn === 0, 10), `stuck in "${b.game.phase}"`);
});
test('a phone that took the match as won, when the room says it goes on: the video and the result come down, and the real win has its video', () => {
  const { game, until, seen } = phone(0, [1, 2]);
  assert.ok(until(() => game.phase === 'aim', 10));
  const lie = copy(game.snapshot()), won = copy(lie); won.s.phase = 'over'; won.s.winner = [0, 2];
  const count = what => seen.down.filter(d => d === what).length;
  game.remote([jump(won)]);
  assert.ok(until(() => game.phase === 'over', 10)); assert.equal(seen.clips.length, 1);
  // the winning shot never reached the room, and the next shot the room sends is of a match still being played
  const on = copy(lie); on.s.turn = 3; on.s.turns += 1; on.s.strokesPlayed += 1;
  let clips = count('clip');
  game.remote([jump(on)]);
  assert.ok(until(() => game.phase === 'wait' && game.state.turn === 3, 10), `stuck in "${game.phase}"`);
  assert.equal(count('clip'), clips + 1, 'the video stayed up');
  seen.clips[0].onDone();   // the old clip ending late changes nothing
  assert.equal(seen.banners.length, 0); assert.equal(game.phase, 'wait');
  game.remote([jump(won)]);
  assert.ok(until(() => game.phase === 'over', 10));
  assert.equal(seen.clips.length, 2, 'the real win has no video');
  // the same with the result already on the screen
  seen.clips[1].onDone(); assert.equal(seen.banners.length, 1);
  const banners = count('banner');
  game.remote([jump(on)]);
  assert.ok(until(() => game.phase === 'wait' && game.state.turn === 3, 10), `stuck in "${game.phase}"`);
  assert.ok(count('banner') > banners, 'the result stayed up');
  game.remote([jump(won)]);
  assert.ok(until(() => game.phase === 'over', 10));
  assert.equal(seen.clips.length, 3);
});
test('a race of four is doubles: the scoreboard shows the two sides, and the win names the side', () => {
  const { game, until, seen } = phone(0, [], { mode: 'race' });
  assert.ok(until(() => game.phase === 'aim', 10));
  assert.equal(game.state.doubles, true);
  assert.deepEqual(seen.scores[seen.scores.length - 1].map(c => c.name), ['Blue & Black', 'Red & Yellow']);
  const won = copy(game.snapshot()); won.s.phase = 'over'; won.s.winner = [1, 3]; won.s.winSide = 1; won.s.players[1].finished = won.s.players[3].finished = true;
  game.remote([jump(won)]);
  assert.ok(until(() => game.phase === 'over', 10)); seen.clips[0].onDone();
  assert.equal(seen.banners[0].title, 'Red & Yellow win!'); assert.match(seen.banners[0].lines[0], /^Bob and Brad: both balls home/);
  const teams = phone(0, [1, 2, 3]);   // a Teams game of four is not doubles: a chip for every ball
  assert.ok(teams.until(() => teams.game.phase === 'aim', 10));
  assert.equal(teams.game.state.doubles, false); assert.equal(teams.seen.scores[teams.seen.scores.length - 1].length, 4);
});
test('the beach club: the aim line folds off the curb, a ball banks off it and stays on the lawn, with nobody watching from the walls', () => {
  const { game, sent, until } = phone(0, [1, 2, 3], { court: 'turf' });
  assert.ok(until(() => game.phase === 'aim', 10));
  assert.equal(/** @type {any} */ (game).crowd, undefined, 'no spectators on the walls');
  game.pull(0.9);   // the power is set: the dots follow the bank
  game.stroke(1, 90);   // a full swing straight at the side curb
  assert.ok(until(() => sent.length === 1, 60), `stuck in "${game.phase}"`);
  assert.match(sent[0].line, /curb/); assert.equal(sent[0].mood, undefined);
  const b = sent[0].after.balls.find(q => q.id === 0); assert.ok(Math.abs(b.x) < 4.2 && b.z > 0 && b.z < 16.8, 'still on the lawn');
});
test('a curled shot travels with its spin, and the phone that watches it lands on the same lie', () => {
  const a = phone(0, [2, 3]), b = phone(1, [2, 3]);   // Ann and Bob on their own phones, bots on the other two balls
  assert.ok(a.until(() => a.game.phase === 'aim', 10)); assert.ok(b.until(() => b.game.phase === 'wait', 10));
  const before = copy(a.game.snapshot());
  a.game.stroke(0.7, null, 0.8);
  assert.ok(a.until(() => a.sent.length === 1, 60), `stuck in "${a.game.phase}"`);
  const shot = a.sent[0], mine = shot.after.balls.find(q => q.id === 0);
  assert.equal(shot.s, 0.8); assert.equal(shot.k, undefined);
  // the same move, played through the physics from the lawn as it was, comes to rest on the very same spot
  const w = makeWorld('yard'); for (const q of before.balls) w.add(q.id, q.x, q.z, R, MASS);
  playMove(before.s, w, { by: shot.by, a: shot.a, p: shot.p, from: shot.from, s: shot.s });
  assert.deepEqual([w.get(0).x, w.get(0).z], [mine.x, mine.z]);
  b.game.remote([shot]);   // and the watching phone plays it through without a hitch
  assert.ok(b.until(() => b.game.phase !== 'wait' && !inTheAir(b.game), 60), `watching phone stuck in "${b.game.phase}"`);
  const straight = phone(0, [2, 3]); assert.ok(straight.until(() => straight.game.phase === 'aim', 10));
  straight.game.stroke(0.7, null, 0); assert.ok(straight.until(() => straight.sent.length === 1, 60));
  assert.equal(straight.sent[0].s, undefined, 'a straight pull sends no spin');
  assert.ok(mine.x - straight.sent[0].after.balls.find(q => q.id === 0).x > 0.01, 'the curled ball finished to the left of the straight one');
});
test('USCA: a ball off the backyard lawn ends the turn, and the phone says so', () => {
  const { game, sent, until } = phone(0, [1, 2, 3]);
  assert.ok(until(() => game.phase === 'aim', 10));
  game.stroke(1, 90);   // full power straight at the side boundary from the start
  assert.ok(until(() => sent.length >= 1, 60), `stuck in "${game.phase}"`);
  assert.match(sent[0].line, /off the lawn and comes back in: turn over/);
  assert.equal(sent[0].after.s.turn, 1);
});
test('each ball once a turn: a second ball gives the choice too, and the phone says so when a ball already hit is hit again', () => {
  const { game, sent, until } = phone(0, [1, 2, 3], { court: 'turf' });
  assert.ok(until(() => game.phase === 'aim', 10));
  for (const q of game.state.players) q.next = 1;   // every ball through wicket 1, so a hit earns the choice
  game.put(0, 2, 5); game.put(1, -2.5, 3); game.put(2, -2.5, 4); game.put(3, -2.5, 2);
  /** Set that ball 2 ft up the lawn from Blue and play Blue straight into it. */
  const into = o => { const b = game.world().get(0); game.put(o, b.x, b.z + 0.6); game.stroke(0.35, 0); };
  into(1); assert.ok(until(() => game.phase === 'choose', 30), `stuck in "${game.phase}"`);
  assert.match(sent[0].line, /Hit [^:·]+: send them, set up, or play it here/); assert.deepEqual(game.state.hit, [1]);
  game.choose('lie'); assert.ok(until(() => game.phase === 'aim', 10));
  into(2); assert.ok(until(() => sent.length >= 2 && game.phase === 'choose', 30), `stuck in "${game.phase}"`);
  assert.match(sent[1].line, /Hit [^:·]+: send them, set up, or play it here/); assert.deepEqual(game.state.hit, [1, 2]);
  assert.equal(game.state.turn, 0);
  game.choose('lie'); assert.ok(until(() => game.phase === 'aim', 10));
  into(1); assert.ok(until(() => sent.length >= 3, 30), `stuck in "${game.phase}"`);
  assert.match(sent[2].line, /Hit [^:·]+ again: already hit this turn, no extra shot/);
  assert.equal(sent[2].after.s.turn, 1); assert.deepEqual(sent[2].after.s.hit, []);
});
test('each ball once a turn: hit a ball, take the mallet head, hit a second ball: the second gives the choice too', () => {
  // Coop's own steps (2026-12-31), which gave nothing under one hit a turn. On both lawns.
  for (const court of ['', 'turf']) {
    const { game, sent, until } = phone(0, [1, 2, 3], { court });
    assert.ok(until(() => game.phase === 'aim', 10));
    for (const q of game.state.players) q.next = 1;   // every ball through wicket 1, so a hit earns the choice
    game.put(0, 2, 5); game.put(1, 2, 5.6); game.put(2, -3, 9); game.put(3, -3, 2);
    game.stroke(0.35, 0);   // into Red, 2 ft up the lawn
    assert.ok(until(() => game.phase === 'choose', 30), `stuck in "${game.phase}"`);
    game.choose('mallet'); assert.ok(until(() => game.phase === 'aim', 10));
    game.place(90);   // a mallet head from Red, to its side
    const b = game.world().get(0); game.put(2, b.x + 0.6, b.z);   // Black 2 ft further out that side
    game.stroke(court ? 0.4 : 0.6, 90);
    assert.ok(until(() => sent.length >= 2 && game.phase === 'choose', 30), `no choice after the second ball; in "${game.phase}"`);
    assert.match(sent[1].line, /Hit [^:\u00b7]+: send them, set up, or play it here/);
    assert.deepEqual(game.state.hit, [1, 2]); assert.equal(game.state.turn, 0);
    game.choose('lie'); assert.ok(until(() => game.phase === 'aim', 10));   // and the shot it earns is there to play
    assert.equal(game.state.turn, 0); assert.equal(game.state.strokes, 1);
  }
});
test('the far stake: the ball is set down just to its left for the shot home, and the phone says so', () => {
  const { game, sent, until } = phone(0, [1, 2, 3], { court: 'turf' });
  assert.ok(until(() => game.phase === 'aim', 10));
  game.state.players[0].next = 7; game.put(0, 0, STAKES.turn.z - 0.6);
  game.stroke(0.5, 0);
  assert.ok(until(() => sent.length >= 1, 60), `stuck in "${game.phase}"`);
  assert.match(sent[0].line, /Hit the far stake 1st: one more shot, from beside it/);
  const b = sent[0].after.balls.find(q => q.id === 0);
  assert.deepEqual([b.x, b.z], [STAKE_SPOT.x, STAKE_SPOT.z]);
  assert.equal(sent[0].after.s.turn, 0); assert.equal(sent[0].after.s.strokes, 1); assert.equal(sent[0].after.s.players[0].next, 8);
  // the phone that watches takes the same lie
  const other = phone(1, [2, 3], { court: 'turf' });
  assert.ok(other.until(() => other.game.phase === 'wait', 10), `the watching phone is in "${other.game.phase}"`);
  other.game.state.players[0].next = 7; other.game.put(0, 0, STAKES.turn.z - 0.6);
  other.game.remote([sent[0]]);
  assert.ok(other.until(() => other.game.state.players[0].next === 8 && other.game.phase !== 'roll' && other.game.phase !== 'swing', 60));
  const ob = other.game.world().get(0);
  assert.deepEqual([ob.x, ob.z], [STAKE_SPOT.x, STAKE_SPOT.z]);
});
