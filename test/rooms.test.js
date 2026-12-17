// Rooms that last two weeks (netlify/lib/rooms.mjs): when a room is over, the daily clear-out, and the record kept small
// enough to be written on every move and sent whole to a phone that opens the match again.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handle } from '../netlify/functions/room.mjs';
import { PLAY_MS, LOBBY_MS, CAP_MS, SWEEP_GRACE_MS, KEEP_MOVES, expiresAt, expired, lastActive, compact, sweepRooms } from '../netlify/lib/rooms.mjs';
import { CROQUET_VERSION } from '../sims/common/version.js';

const V = CROQUET_VERSION, HOUR = 3600e3, DAY = 24 * HOUR, T = 1797000000000;
/** The rooms, in memory: what blobsAdapter in room.mjs answers, with a count of what was asked of it. */
function memStore() {
  const m = new Map(); let n = 0;
  return {
    m, reads: 0, hooks: { beforeRemove: null },
    async read(code) { this.reads++; const r = m.get(code); return r ? { room: structuredClone(r.room), etag: r.etag } : null; },
    async write(code, room, etag) {
      const cur = m.get(code);
      if (etag === null ? cur : !cur || cur.etag !== etag) return false;
      m.set(code, { room: structuredClone(room), etag: `e${++n}` }); return true;
    },
    async remove(code) { if (this.hooks.beforeRemove) await this.hooks.beforeRemove(code); m.delete(code); },
    async keys() { return [...m.keys()]; },
  };
}
const post = body => new Request('http://x/api/room', { method: 'POST', body: JSON.stringify(body) });
const get = qs => new Request(`http://x/api/room?${qs}`);
const call = async (store, req, now) => { const res = await handle(req, store, now); return { status: res.status, body: await res.json() }; };
const bytes = v => new TextEncoder().encode(JSON.stringify(v)).length;
/** A room with two people in it, started unless told otherwise, made at `at`. */
async function room(s, at = T, { game = 'bocce', start = true } = {}) {
  const v = game === 'croquet' ? V : undefined;
  const c = await call(s, post({ op: 'create', game, seats: 2, v, name: 'Ann' }), at), code = c.body.code;
  const j = await call(s, post({ op: 'join', code, v, name: 'Bob' }), at);
  if (start) await call(s, post({ op: 'start', code, token: c.body.token }), at);
  return { code, host: c.body.token, guest: j.body.token, v };
}
const toss = (extra = {}) => ({ t: 'throw', a: 1, p: 0.5, after: { m: { score: [0, 0] }, balls: [] }, ...extra });
const send = (s, r, token, seq, event, now) => call(s, post({ op: 'event', code: r.code, token, seq, v: r.v, event }), now);
const alive = async (s, code, now) => (await call(s, get(`code=${code}`), now)).status === 200;

// ---------------------------------------------------------------- how long a room lasts
test('the numbers: 14 days of play, 3 days to start, 60 days at most', () => {
  assert.equal(PLAY_MS, 14 * DAY); assert.equal(LOBBY_MS, 3 * DAY); assert.equal(CAP_MS, 60 * DAY);
});
test('a started match waits 14 days from its last move, to the millisecond, and every move starts the wait again', async () => {
  const s = memStore(), r = await room(s);
  assert.equal(await alive(s, r.code, T + PLAY_MS - 1), true);            // started and never played: 14 days from the start
  const moved = T + 13 * DAY;
  assert.equal((await send(s, r, r.host, 0, toss(), moved)).status, 200);
  assert.equal(await alive(s, r.code, T + PLAY_MS + DAY), true);          // past 14 days from the start, and still in play
  assert.equal(await alive(s, r.code, moved + PLAY_MS - 1), true);
  assert.equal(s.m.has(r.code), true);
  const gone = await call(s, get(`code=${r.code}`), moved + PLAY_MS);
  assert.equal(gone.status, 404); assert.equal(gone.body.error, 'no-room');
  assert.equal(s.m.has(r.code), false, 'the room that is over was not removed');
});
test('the 14 days run from the start, not from when the room was made', async () => {
  const s = memStore(), c = await call(s, post({ op: 'create', game: 'bocce', seats: 2 }), T), code = c.body.code;
  await call(s, post({ op: 'join', code }), T + 2 * DAY);
  assert.equal((await call(s, post({ op: 'start', code, token: c.body.token }), T + 4 * DAY)).status, 200);
  assert.equal(await alive(s, code, T + 4 * DAY + PLAY_MS - 1), true);
  assert.equal(await alive(s, code, T + 4 * DAY + PLAY_MS), false);
});
test('a room nobody starts is over 3 days after the last person joined, and a join after that is refused', async () => {
  const s = memStore(), c = await call(s, post({ op: 'create', game: 'croquet', mode: 'teams', seats: 4, v: V }), T), code = c.body.code;
  assert.equal(await alive(s, code, T + LOBBY_MS - 1), true);
  assert.equal((await call(s, post({ op: 'join', code, v: V }), T + 2 * DAY)).status, 200);   // a friend turns up on day 2
  assert.equal(await alive(s, code, T + LOBBY_MS + DAY), true);                              // so the room waits on
  assert.equal(await alive(s, code, T + 2 * DAY + LOBBY_MS - 1), true);
  const late = await call(s, post({ op: 'join', code, v: V }), T + 2 * DAY + LOBBY_MS);
  assert.equal(late.status, 404); assert.equal(late.body.error, 'no-room'); assert.equal(s.m.has(code), false);
  // one that nobody joined at all
  const lone = await call(s, post({ op: 'create', game: 'bocce', seats: 2 }), T);
  assert.equal(await alive(s, lone.body.code, T + LOBBY_MS), false);
});
test('no room outlives 60 days, however often it is played', async () => {
  const s = memStore(), r = await room(s);
  let seq = 0;
  for (let day = 10; day < 60; day += 10) assert.equal((await send(s, r, seq % 2 ? r.guest : r.host, seq++, toss(), T + day * DAY)).status, 200);
  assert.equal(await alive(s, r.code, T + CAP_MS - 1), true);
  const late = await send(s, r, r.guest, seq, toss(), T + CAP_MS);
  assert.equal(late.status, 404); assert.equal(late.body.error, 'no-room');
});
test('a room that is over takes no move, no start and no leave, and its code can be given out again', async () => {
  const s = memStore(), r = await room(s), over = T + PLAY_MS;
  assert.equal((await send(s, r, r.host, 0, toss(), over)).body.error, 'no-room');
  assert.equal((await send(s, r, r.host, 0, { t: 'left' }, over)).body.error, 'no-room');
  const w = await room(s, T, { start: false });
  assert.equal((await call(s, post({ op: 'start', code: w.code, token: w.host }), T + LOBBY_MS)).body.error, 'no-room');
  assert.deepEqual((await call(s, post({ op: 'leave', code: w.code, token: w.host }), T + LOBBY_MS)).body, { left: true });
});
test('a room made when rooms lasted 24 hours keeps working, and lives by the new rule', async () => {
  const s = memStore();
  // exactly what the old function stored: no touchedAt, whole events
  s.m.set('OLD24', { etag: 'e0', room: { code: 'OLD24', game: 'bocce', court: 'shell', seats: 2, started: true, createdAt: T,
    players: [{ seat: 0, name: 'Ann', look: 'polo', token: 'ta' }, { seat: 1, name: 'Bob', look: 'cap', token: 'tb' }],
    events: [{ t: 'throw', a: 1, p: 0.5, after: { m: {}, balls: [] }, by: 0, seat: 0, at: T + HOUR }] } });
  const r = { code: 'OLD24' };
  assert.equal(await alive(s, 'OLD24', T + 5 * DAY), true, 'an old room died at 24 hours');
  const seen = await call(s, get('code=OLD24&since=0'), T + 5 * DAY);
  assert.equal(seen.body.total, 1); assert.deepEqual(seen.body.events[0].after, { m: {}, balls: [] });
  assert.equal((await send(s, r, 'tb', 1, toss(), T + 5 * DAY)).body.seq, 1);
  assert.equal(await alive(s, 'OLD24', T + 5 * DAY + PLAY_MS - 1), true);
  assert.equal(await alive(s, 'OLD24', T + 5 * DAY + PLAY_MS), false);
  // and one that was never started, from before rooms noted when someone joined
  const lobby = { code: 'OLDLB', game: 'bocce', seats: 2, started: false, createdAt: T, players: [], events: [] };
  assert.equal(lastActive(lobby), T); assert.equal(expiresAt(lobby), T + LOBBY_MS); assert.equal(expired(lobby, T + LOBBY_MS - 1), false);
});

// ---------------------------------------------------------------- the daily clear-out
test('the clear-out removes the rooms that are over, an hour after they ended, and nothing else', async () => {
  const s = memStore();
  const fresh = await room(s, T + 20 * DAY), played = await room(s, T), over = await room(s, T), justOver = await room(s, T + HOUR / 2);
  const lobby = await room(s, T, { start: false }), waiting = await room(s, T + 13 * DAY, { start: false });
  await send(s, played, played.host, 0, toss(), T + 10 * DAY);            // a move on day 10: alive until day 24
  s.m.set('note', { etag: 'x', room: { hello: 1 } }); s.m.set('ABCDE', { etag: 'x', room: { hello: 1 } });   // not rooms
  const now = T + PLAY_MS + HOUR, out = await sweepRooms(s, now, { start: 0 });
  assert.deepEqual(out, { rooms: 7, seen: 7, removed: 2, kept: 4, skipped: 1, done: true });
  assert.equal(s.m.has(over.code), false); assert.equal(s.m.has(lobby.code), false);
  for (const r of [fresh, played, justOver, waiting]) assert.equal(s.m.has(r.code), true);
  assert.equal(s.m.has('note'), true); assert.equal(s.m.has('ABCDE'), true);
  // the room that ended half an hour ago is past its hour of grace on the next run
  assert.equal((await sweepRooms(s, now + HOUR, { start: 0 })).removed, 1);
  assert.equal(s.m.has(justOver.code), false);
  assert.equal(SWEEP_GRACE_MS, HOUR);
});
test('the clear-out reads every room again before removing it: a room that had a move since the list was made stays', async () => {
  const s = memStore(), r = await room(s, T);
  const keys = s.keys.bind(s);
  // the list is made, and then a move lands on day 13 (the room is alive then) before the job gets to the room
  s.keys = async () => { const k = await keys(); await send(s, r, r.host, 0, toss(), T + 13 * DAY); return k; };
  const out = await sweepRooms(s, T + PLAY_MS + 2 * HOUR, { start: 0 });
  assert.equal(out.removed, 0); assert.equal(out.kept, 1); assert.equal(s.m.has(r.code), true);
  assert.equal(await alive(s, r.code, T + PLAY_MS + 2 * HOUR), true);
});
test('nothing can be written to a room between the clear-out looking at it and removing it', async () => {
  const s = memStore(), r = await room(s, T), now = T + PLAY_MS + SWEEP_GRACE_MS;
  let tried = null;
  s.hooks.beforeRemove = async () => { s.hooks.beforeRemove = null; tried = await send(s, r, r.host, 0, toss(), now); };
  await sweepRooms(s, now, { start: 0 });
  assert.equal(tried.status, 404, 'a room that was over took a move');
  assert.equal(s.m.has(r.code), false);
});
test('the clear-out stops when its time is up and starts somewhere else the next day', async () => {
  const s = memStore();
  for (let i = 0; i < 40; i++) await room(s, T);
  let t = 0; const clock = () => t;
  const read = s.read.bind(s); s.read = async code => { t += 100; return read(code); };   // every read costs a tenth of a second
  const now = T + PLAY_MS + SWEEP_GRACE_MS;
  const first = await sweepRooms(s, now, { clock, budgetMs: 1000, batch: 4, start: 0 });
  assert.equal(first.done, false); assert.equal(first.rooms, 40); assert.equal(first.removed, 12); assert.equal(s.m.size, 28);
  let runs = 1;
  while (s.m.size && runs < 10) { t = 0; await sweepRooms(s, now, { clock, budgetMs: 1000, batch: 4, start: 0.5 }); runs++; }
  assert.equal(s.m.size, 0); assert.ok(runs <= 5, `${runs} runs`);
  assert.deepEqual(await sweepRooms(memStore(), now), { rooms: 0, seen: 0, removed: 0, kept: 0, skipped: 0, done: true });
});
test('a room that cannot be read does not stop the clear-out', async () => {
  const s = memStore(), a = await room(s, T), b = await room(s, T);
  const read = s.read.bind(s); s.read = async code => { if (code === a.code) throw new Error('store down'); return read(code); };
  const out = await sweepRooms(s, T + PLAY_MS + SWEEP_GRACE_MS, { start: 0 });
  assert.equal(out.skipped, 1); assert.equal(out.removed, 1); assert.equal(s.m.has(a.code), true); assert.equal(s.m.has(b.code), false);
});

// ---------------------------------------------------------------- the record kept small
test('only the newest moves keep their picture of the match; every event keeps its place, its kind, its seat and its id', async () => {
  const s = memStore(), r = await room(s, T, { game: 'croquet' });
  const lawn = round => ({ s: { round, players: 'x'.repeat(3000) }, balls: [{ id: 0, x: 1, z: 2 }] });
  const n = 12;
  for (let i = 0; i < n; i++) {
    const who = i % 2 ? r.guest : r.host;
    const ok = await send(s, r, who, i, { t: i === 5 ? 'forfeit' : 'stroke', id: `m${i}`, a: 1, p: 0.5, s: 0.2, from: { x: 0, z: 0 }, line: `shot ${i}`, after: lawn(i + 1) }, T + i);
    assert.deepEqual(ok.body, { seq: i, total: i + 1 });
  }
  const all = (await call(s, get(`code=${r.code}&since=0`), T + 99)).body;
  assert.equal(all.total, n); assert.equal(all.events.length, n);
  all.events.forEach((e, i) => {
    assert.equal(e.id, `m${i}`); assert.equal(e.t, i === 5 ? 'forfeit' : 'stroke'); assert.equal(e.seat, i % 2); assert.equal(e.by, i % 2); assert.equal(e.at, T + i);
    if (i >= n - KEEP_MOVES) { assert.deepEqual(e.after, lawn(i + 1)); assert.equal(e.line, `shot ${i}`); assert.equal(e.s, 0.2); }
    else assert.deepEqual(e, { t: e.t, id: `m${i}`, by: i % 2, seat: i % 2, at: T + i, after: { s: { round: i + 1 } } });   // the round is all a phone catching up reads from it
  });
  // since still counts places: the tail is the same events
  assert.deepEqual((await call(s, get(`code=${r.code}&since=${n - 2}`), T + 99)).body.events, all.events.slice(n - 2));
  // a move from long ago, sent again (its reply was lost), is still answered and not stored twice
  const again = await send(s, r, r.host, 0, { t: 'stroke', id: 'm2', a: 1, p: 0.5, after: lawn(3) }, T + 100);
  assert.equal(again.body.repeat, true); assert.equal(again.body.seq, 2); assert.equal(again.body.total, n);
});
test('a rematch, someone leaving and someone coming back are kept in their places, with nothing but kind and seat', async () => {
  const s = memStore(), r = await room(s, T, { game: 'croquet' });
  const st = (round = 1) => ({ t: 'stroke', a: 1, p: 0.5, after: { s: { round }, balls: [] } });
  await send(s, r, r.host, 0, st(), T + 1);
  await send(s, r, r.guest, 1, { t: 'left', id: '1-x', junk: 'x'.repeat(5000) }, T + 2);
  await send(s, r, r.host, 2, { ...st(), by: 1 }, T + 3);   // the host plays the ball of the one who left: by stays that seat
  await send(s, r, r.guest, 0, { t: 'back', id: '1-back', junk: 'y'.repeat(5000) }, T + 4);
  await send(s, r, r.guest, 4, { t: 'rematch', junk: 'z'.repeat(5000) }, T + 5);
  for (let i = 5; i < 12; i++) assert.equal((await send(s, r, i % 2 ? r.guest : r.host, i, st(2), T + 1 + i)).status, 200);
  const all = (await call(s, get(`code=${r.code}&since=0`), T + 99)).body;
  assert.deepEqual(all.events.slice(0, 5), [{ t: 'stroke', by: 0, seat: 0, at: T + 1, after: { s: { round: 1 } } }, { t: 'left', id: '1-x', seat: 1, at: T + 2 },
    { t: 'stroke', by: 1, seat: 0, at: T + 3, after: { s: { round: 1 } } }, { t: 'back', id: '1-back', seat: 1, at: T + 4 }, { t: 'rematch', seat: 1, at: T + 5 }]);
  assert.deepEqual(all.room.bots, []);   // left then back: the seat is a person's again
  assert.ok(bytes(s.m.get(r.code).room) < 2500, `${bytes(s.m.get(r.code).room)} bytes`);
});
test('bocce: a stub keeps no lie at all, and a move that is not a number of the room\'s own making is not copied into it', () => {
  const rec = { game: 'bocce', events: Array.from({ length: 6 }, (_, i) => ({ t: 'throw', a: 1, p: 1, l: 0.2, by: 'x', seat: i % 2, at: T + i, after: { m: { big: 'x'.repeat(500) } } })) };
  compact(rec);
  assert.deepEqual(rec.events[0], { t: 'throw', seat: 0, at: T, after: {} }); assert.deepEqual(rec.events[1], { t: 'throw', seat: 1, at: T + 1, after: {} });
  assert.equal(rec.events[2].l, 0.2); assert.equal(rec.events[5].after.m.big.length, 500);
  const cq = { game: 'croquet', events: [{ t: 'stroke', after: { s: { round: { huge: 'x'.repeat(999) } } } }, ...Array.from({ length: KEEP_MOVES }, () => ({ t: 'stroke', after: {} }))] };
  assert.deepEqual(compact(cq).events[0], { t: 'stroke', after: { s: {} } });
  // run twice, it changes nothing more
  const once = JSON.stringify(compact(rec)); assert.equal(JSON.stringify(compact(rec)), once);
});
test('the longest match a room can hold, every move as big as a move may be, stays under a megabyte', async () => {
  const s = memStore(), c = await call(s, post({ op: 'create', game: 'croquet', mode: 'teams', seats: 8, v: V, name: 'WWWWWWWWWWWWWW' }), T), r = { code: c.body.code, v: V };
  await call(s, post({ op: 'start', code: r.code, token: c.body.token }), T);
  const pad = 'x'.repeat(7600);
  const big = i => ({ t: 'stroke', id: `0-${'z'.repeat(40)}-${String(i).padStart(4, '0')}`.slice(0, 48), by: 7, a: 359.99, p: 0.5, from: { x: 1, z: 2 }, after: { s: { round: 999, pad }, balls: [] } });
  assert.ok(bytes(big(0)) > 7700 && bytes(big(0)) <= 8000);
  // fill the room to its 3000 events the quick way (3000 posts of 8 KB would only test the test), then store real moves on top
  const rec = s.m.get(r.code);
  rec.room.events = Array.from({ length: 2990 }, (_, i) => ({ ...big(i), seat: 0, at: T + i }));
  for (let i = 2990; i < 3000; i++) assert.equal((await send(s, r, c.body.token, i, big(i), T + i)).status, 200);
  const stored = bytes(s.m.get(r.code).room);
  assert.ok(stored < 1e6, `${stored} bytes stored`);
  assert.ok(2990 * bytes(big(0)) > 23e6);   // what it was before: some 23 MB, four times what a function may answer with
  const reopened = await call(s, get(`code=${r.code}&since=0`), T + 4000);
  assert.equal(reopened.body.total, 3000); assert.ok(bytes(reopened.body) < 1e6, `${bytes(reopened.body)} bytes sent to a phone opening the match again`);
  assert.equal((await send(s, r, c.body.token, 3000, big(3000), T + 4001)).body.error, 'room-full-of-events');
});

// ---------------------------------------------------------------- a real match, through the room, opened again on another phone
const anything = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'length' ? 0 : anything()), apply: () => anything(), set: () => true });
globalThis.document = /** @type {any} */ ({ createElement: () => ({ width: 0, height: 0, getContext: () => anything() }) });
globalThis.Image = /** @type {any} */ (class { constructor() { this.complete = true; this.naturalWidth = 0; } addEventListener() {} });
const { THREE } = await import('../lib/stage.js');
const { createCroquet } = await import('../sims/croquet/game.js');
const noop = () => {};
/** One phone in a Teams match of four in Coop's backyard, with no screen (as in croquet-online.test.js). */
function phone(seat, bots) {
  const stage = { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(50, 0.46, 0.1, 500), controls: { enabled: true },
    invalidate: noop, shadowFocus: noop, place: noop, goTo: noop, stepAnim: noop, setMood: noop, resetMood: noop, onFrame: () => noop };
  const hud = new Proxy({ summary: () => null }, { get: (t, k) => (k in t ? t[k] : k === 'drag' ? () => noop : noop) });
  const sent = []; let seed = 7; const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const game = createCroquet({ stage, hud, players: ['Ann', 'Bob', 'Cap', 'Haus'].map((name, i) => ({ name, look: ['polo', 'shades', 'cap', 'haus'][i] })), onExit: noop,
    net: { mine: [seat], send: ev => sent.push(ev) }, court: '', mode: 'teams', bots, rng });
  return { game, sent };
}
const MOVES = 60;
test(`a croquet match of ${MOVES} moves, sent through the room: a phone that opens it again lands on the same lawn as one sent every move whole`, async () => {
  const s = memStore(), c = await call(s, post({ op: 'create', game: 'croquet', mode: 'teams', seats: 4, v: V, name: 'Ann' }), T), r = { code: c.body.code, v: V };
  await call(s, post({ op: 'start', code: r.code, token: c.body.token }), T);
  // Ann's phone plays her ball and the three bots; everything it hands over goes to the room, as the Outbox would send it
  const ann = phone(0, [1, 2, 3]), whole = [];
  for (let t = 0; whole.length < MOVES && t < 6000; t += 0.05) {
    if (ann.game.phase === 'aim') ann.game.stroke(0.45, 0);
    else if (ann.game.phase === 'choose') ann.game.choose('lie');
    else ann.game.tick(0.05);
    while (ann.sent.length) {
      const ev = ann.sent.shift(), ok = await send(s, r, c.body.token, whole.length, ev, T + 1000 * whole.length);
      assert.equal(ok.status, 200, JSON.stringify(ok.body)); assert.equal(ok.body.seq, whole.length);
      whole.push(JSON.parse(JSON.stringify(ev)));
    }
  }
  assert.equal(whole.length >= MOVES, true, `only ${whole.length} moves were played`);
  const got = (await call(s, get(`code=${r.code}&since=0`), T + 1e7)).body;
  assert.equal(got.total, whole.length);
  // the same phone, its page opened again: it is handed the room's record from the beginning
  const last = whole[whole.length - 1].after;
  /** A phone handed these events as its page opens: the lawn it shows once it has caught up (before it plays on from there). */
  const opened = events => {
    const p = phone(0, [1, 2, 3]); p.game.remote(JSON.parse(JSON.stringify(events)));
    for (let t = 0; t < 30 && p.game.state.strokesPlayed !== last.s.strokesPlayed; t += 0.05) p.game.tick(0.05);
    return p.game.snapshot();
  };
  const fromRoom = opened(got.events), fromWhole = opened(whole);
  assert.deepEqual(fromRoom, fromWhole);
  assert.deepEqual(fromRoom, last);
  // and a phone that was only a few moves behind, or one
  assert.deepEqual(opened(got.events.slice(-3)), last);
  assert.deepEqual(opened(got.events.slice(-1)).s, last.s);
  // what it saved: the room's record, and what a phone opening the match again is sent
  const before = bytes(whole), after = bytes(got.events);
  assert.ok(after < before / 3, `${after} bytes, against ${before} with every move whole`);
  if (process.env.ROOM_SIZES) console.log(`${whole.length} moves: ${before} bytes whole (${Math.round(before / whole.length)} a move), ${after} bytes as the room keeps them`);
});
