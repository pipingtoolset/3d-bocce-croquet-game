import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handle } from '../netlify/functions/room.mjs';
import { CROQUET_VERSION } from '../sims/common/version.js';

function memStore() {
  const m = new Map();
  let n = 0;
  return {
    m,
    hooks: { beforeWrite: null },
    async read(code) {
      const r = m.get(code);
      return r ? { room: structuredClone(r.room), etag: r.etag } : null;
    },
    async write(code, room, etag) {
      if (this.hooks.beforeWrite) { const h = this.hooks.beforeWrite; this.hooks.beforeWrite = null; await h(); }
      const cur = m.get(code);
      if (etag === null ? cur : !cur || cur.etag !== etag) return false;
      m.set(code, { room: structuredClone(room), etag: `e${++n}` });
      return true;
    },
    async remove(code) { m.delete(code); },
  };
}

const post = (body) => new Request('http://x/api/room', { method: 'POST', body: JSON.stringify(body) });
const get = (qs) => new Request(`http://x/api/room?${qs}`);
async function call(store, req, now) {
  const res = await handle(req, store, now);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  return { status: res.status, body: await res.json() };
}

const V = CROQUET_VERSION;   // the croquet rules version a phone sends
async function started(store, game = 'bocce', seats = 2, now = Date.now()) {
  const v = game === 'croquet' ? V : undefined;
  const c = await call(store, post({ op: 'create', game, seats, v, name: 'Ann' }), now);
  const j = await call(store, post({ op: 'join', code: c.body.code, v, name: 'Bob' }), now);
  await call(store, post({ op: 'start', code: c.body.code, token: c.body.token }), now);
  return { code: c.body.code, host: c.body.token, guest: j.body.token };
}

test('create returns code, seat 0, token and public room', async () => {
  const s = memStore();
  const r = await call(s, post({ op: 'create', game: 'bocce', seats: 2, name: '  Ann\u0007 ', look: 'Bad!' }), 5);
  assert.equal(r.status, 201);
  assert.match(r.body.code, /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{5}$/);
  assert.equal(r.body.seat, 0);
  assert.ok(r.body.token);
  assert.deepEqual(r.body.room.players, [{ seat: 0, name: 'Ann', look: 'polo' }]);
  assert.equal(r.body.room.createdAt, 5);
});

test('validates game and seats; default and clamped names', async () => {
  const s = memStore();
  assert.equal((await call(s, post({ op: 'create', game: 'chess', seats: 2 }))).status, 400);
  assert.equal((await call(s, post({ op: 'create', game: 'bocce', seats: 3 }))).status, 400);
  assert.equal((await call(s, post({ op: 'create', game: 'croquet', seats: 5, v: V }))).status, 400);
  assert.equal((await call(s, post({ op: 'create', game: 'croquet', seats: 3, v: V }))).status, 201);
  const r = await call(s, post({ op: 'create', game: 'bocce', seats: 4, name: 'x'.repeat(40), look: 'mallet' }));
  assert.equal(r.body.room.players[0].name.length, 14);
  assert.equal(r.body.room.players[0].look, 'mallet');
  const d = await call(s, post({ op: 'create', game: 'bocce', seats: 2, name: '   ' }));
  assert.equal(d.body.room.players[0].name, 'Player 1');
});

test('bad requests', async () => {
  const s = memStore();
  assert.equal((await call(s, post({ op: 'nope' }))).body.error, 'bad-request');
  assert.equal((await handle(new Request('http://x/api/room', { method: 'POST', body: 'zz' }), s)).status, 400);
  assert.equal((await handle(new Request('http://x/api/room', { method: 'DELETE' }), s)).status, 405);
  const big = await handle(new Request('http://x/api/room', { method: 'POST', body: 'a'.repeat(17000) }), s);
  assert.equal(big.status, 413);
});

test('join takes lowest free seat, then full, then started', async () => {
  const s = memStore();
  const c = await call(s, post({ op: 'create', game: 'bocce', seats: 2 }));
  const j = await call(s, post({ op: 'join', code: c.body.code, name: 'Bob' }));
  assert.equal(j.status, 200);
  assert.equal(j.body.seat, 1);
  assert.equal(j.body.room.players.length, 2);
  const f = await call(s, post({ op: 'join', code: c.body.code }));
  assert.equal(f.status, 409);
  assert.equal(f.body.error, 'full');
  assert.equal((await call(s, post({ op: 'join', code: 'ZZZZZ' }))).body.error, 'no-room');
  await call(s, post({ op: 'start', code: c.body.code, token: c.body.token }));
  const st = await call(s, post({ op: 'join', code: c.body.code }));
  assert.equal(st.body.error, 'started');
});

test('start is host only; bocce needs all seats; idempotent', async () => {
  const s = memStore();
  const c = await call(s, post({ op: 'create', game: 'bocce', seats: 2 }));
  const nr = await call(s, post({ op: 'start', code: c.body.code, token: c.body.token }));
  assert.equal(nr.status, 409);
  assert.equal(nr.body.error, 'not-ready');
  const j = await call(s, post({ op: 'join', code: c.body.code }));
  const nh = await call(s, post({ op: 'start', code: c.body.code, token: j.body.token }));
  assert.equal(nh.status, 403);
  assert.equal(nh.body.error, 'not-host');
  const ok = await call(s, post({ op: 'start', code: c.body.code, token: c.body.token }));
  assert.equal(ok.body.room.started, true);
  const again = await call(s, post({ op: 'start', code: c.body.code, token: c.body.token }));
  assert.equal(again.status, 200);
});

test('croquet start trims seats to players joined, needs 2', async () => {
  const s = memStore();
  const c = await call(s, post({ op: 'create', game: 'croquet', seats: 4, v: V }));
  assert.equal((await call(s, post({ op: 'start', code: c.body.code, token: c.body.token }))).body.error, 'not-ready');
  await call(s, post({ op: 'join', code: c.body.code, v: V }));
  const ok = await call(s, post({ op: 'start', code: c.body.code, token: c.body.token }));
  assert.equal(ok.body.room.seats, 2);
  assert.equal(ok.body.room.started, true);
  assert.equal(ok.body.room.mode, 'race'); assert.deepEqual(ok.body.room.bots, []);   // a race starts with no bots
});

test('events: seq acceptance, stale, server-set seat and at, since slicing', async () => {
  const s = memStore();
  const T = Date.now();
  const { code, host, guest } = await started(s, 'bocce', 2, T);
  const e0 = await call(s, post({ op: 'event', code, token: host, seq: 0, event: { t: 'throw', a: 1, p: 0.5, after: {}, by: 1, seat: 1, at: 1 } }), T + 5000);
  assert.deepEqual(e0.body, { seq: 0, total: 1 });
  const stale = await call(s, post({ op: 'event', code, token: guest, seq: 0, event: { t: 'rematch' } }), T + 5001);
  assert.equal(stale.status, 409);
  assert.equal(stale.body.error, 'stale');
  assert.equal(stale.body.total, 1);
  await call(s, post({ op: 'event', code, token: guest, seq: 1, event: { t: 'rematch' } }), T + 6000);
  const all = await call(s, get(`code=${code.toLowerCase()}&since=0`));
  assert.equal(all.body.total, 2);
  assert.deepEqual(all.body.events, [{ t: 'throw', a: 1, p: 0.5, after: {}, by: 0, seat: 0, at: T + 5000 }, { t: 'rematch', seat: 1, at: T + 6000 }]);
  const tail = await call(s, get(`code=${code}&since=1`));
  assert.deepEqual(tail.body.events, [{ t: 'rematch', seat: 1, at: T + 6000 }]);
  assert.equal((await call(s, get(`code=${code}&since=2`))).body.events.length, 0);
  assert.equal((await call(s, get('code=NOPE1&since=0'))).status, 404);
});

test('event rejections: bad token, not started, oversize, non-object, cap', async () => {
  const s = memStore();
  const c = await call(s, post({ op: 'create', game: 'bocce', seats: 2 }));
  const early = await call(s, post({ op: 'event', code: c.body.code, token: c.body.token, seq: 0, event: { t: 'rematch' } }));
  assert.equal(early.body.error, 'not-started');
  const { code, host } = await started(s);
  assert.equal((await call(s, post({ op: 'event', code, token: 'nope', seq: 0, event: { t: 'rematch' } }))).body.error, 'bad-token');
  const big = await call(s, post({ op: 'event', code, token: host, seq: 0, event: { t: 'rematch', d: 'x'.repeat(8000) } }));
  assert.equal(big.status, 413);
  assert.equal(big.body.error, 'too-big');
  assert.equal((await call(s, post({ op: 'event', code, token: host, seq: 0, event: [1] }))).status, 400);
  const rec = s.m.get(code);
  rec.room.events = Array.from({ length: 3000 }, () => ({}));
  const cap = await call(s, post({ op: 'event', code, token: host, seq: 3000, event: { t: 'rematch' } }));
  assert.equal(cap.body.error, 'room-full-of-events');
});

test('tokens never appear except the caller own from create/join', async () => {
  const s = memStore();
  const c = await call(s, post({ op: 'create', game: 'bocce', seats: 2 }));
  const j = await call(s, post({ op: 'join', code: c.body.code }));
  const st = await call(s, post({ op: 'start', code: c.body.code, token: c.body.token }));
  const ev = await call(s, post({ op: 'event', code: c.body.code, token: c.body.token, seq: 0, event: { t: 'rematch' } }));
  const gt = await call(s, get(`code=${c.body.code}`));
  for (const r of [st, ev, gt]) {
    const txt = JSON.stringify(r.body);
    assert.ok(!txt.includes(c.body.token) && !txt.includes(j.body.token));
  }
  assert.ok(!JSON.stringify(c.body.room).includes(c.body.token));
  assert.ok(!JSON.stringify(j.body.room).includes(j.body.token));
  assert.ok(!JSON.stringify(j.body.room).includes(c.body.token));
});

test('a room nobody starts or joins is over after 3 days and is removed (the rest of a room\'s life: rooms.test.js)', async () => {
  const s = memStore();
  const c = await call(s, post({ op: 'create', game: 'bocce', seats: 2 }), 1000);
  const day = 24 * 60 * 60 * 1000;
  assert.equal((await call(s, get(`code=${c.body.code}`), 1000 + 3 * day - 1)).status, 200);   // well past the 24 hours a room used to last
  const gone = await call(s, get(`code=${c.body.code}`), 1000 + 3 * day);
  assert.equal(gone.status, 404);
  assert.equal(s.m.has(c.body.code), false);
});

test('codes are case-insensitive and trimmed', async () => {
  const s = memStore();
  const c = await call(s, post({ op: 'create', game: 'bocce', seats: 2 }));
  const j = await call(s, post({ op: 'join', code: ` ${c.body.code.toLowerCase()} ` }));
  assert.equal(j.status, 200);
  assert.equal(j.body.code, c.body.code);
});

test('a lost race is retried and no join is lost', async () => {
  const s = memStore();
  const c = await call(s, post({ op: 'create', game: 'bocce', seats: 4 }));
  // Another joiner sneaks in between our read and write.
  s.hooks.beforeWrite = async () => {
    await handle(post({ op: 'join', code: c.body.code, name: 'Rival' }), s);
  };
  const j = await call(s, post({ op: 'join', code: c.body.code, name: 'Me' }));
  assert.equal(j.status, 200);
  assert.equal(j.body.seat, 2);
  assert.equal(j.body.room.players.length, 3);
});

test('events: only known moves, by is the sender, a repeat is answered not stored, leave frees a seat', async () => {
  const T = 1797000000000;
  const s = memStore();
  const c = await call(s, post({ op: 'create', game: 'croquet', seats: 4, v: V, name: 'A', look: 'polo' }), T);
  const code = c.body.code, host = c.body.token;
  const j = await call(s, post({ op: 'join', code, v: V, name: 'B', look: 'cap' }), T + 1);
  const j2 = await call(s, post({ op: 'join', code, v: V, name: 'C', look: 'cap' }), T + 2);
  // a guest gives the seat back before the start
  assert.equal((await call(s, post({ op: 'leave', code, token: j2.body.token }), T + 3)).body.left, true);
  assert.deepEqual((await call(s, get(`code=${code}&since=0`), T + 4)).body.room.players.map(p => p.name), ['A', 'B']);
  await call(s, post({ op: 'start', code, token: host }), T + 5);
  assert.equal((await call(s, post({ op: 'event', code, token: host, seq: 0, v: V, event: { t: 'hack' } }), T + 6)).body.error, 'bad-event');
  assert.equal((await call(s, post({ op: 'event', code, token: host, seq: 0, v: V, event: { t: 'stroke', a: 'x', p: 2 } }), T + 6)).body.error, 'bad-event');
  const mv = { t: 'stroke', id: '0-abc-1', by: 3, a: 10, p: 0.4, after: { s: {}, balls: [] } };
  const first = await call(s, post({ op: 'event', code, token: host, seq: 0, v: V, event: mv }), T + 7);
  assert.equal(first.body.seq, 0);
  // the reply was lost and the phone sends it again, now with a stale seq: answered with where it landed
  const again = await call(s, post({ op: 'event', code, token: host, seq: 0, v: V, event: mv }), T + 8);
  assert.equal(again.status, 200); assert.equal(again.body.seq, 0); assert.equal(again.body.repeat, true);
  const all = await call(s, get(`code=${code}&since=0`), T + 9);
  assert.equal(all.body.total, 1); assert.equal(all.body.events[0].by, 0); assert.equal(all.body.events[0].seat, 0);
  // another seat cannot reuse that id to hide a move
  const other = await call(s, post({ op: 'event', code, token: j.body.token, seq: 1, v: V, event: { ...mv, id: '0-abc-1' } }), T + 10);
  assert.equal(other.body.seq, 1);
  // walking out is accepted even from a phone that is behind the room
  const gone = await call(s, post({ op: 'event', code, token: j.body.token, seq: 0, v: V, event: { t: 'left', id: '1-x-1' } }), T + 10);
  assert.equal(gone.status, 200); assert.equal(gone.body.seq, 2);
  // after the start, leave changes nothing on the server (the phone sends a 'left' event instead)
  assert.equal((await call(s, post({ op: 'leave', code, token: j.body.token }), T + 11)).body.left, false);
  // the host leaving an unstarted room closes it
  const c2 = await call(s, post({ op: 'create', game: 'bocce', seats: 2, name: 'A', look: 'polo' }), T);
  await call(s, post({ op: 'leave', code: c2.body.code, token: c2.body.token }), T + 1);
  assert.equal((await call(s, get(`code=${c2.body.code}&since=0`), T + 2)).status, 404);
});

test('a room keeps the court it was made for; an unknown or missing court gets the game\'s first court', async () => {
  const s = memStore();
  const turf = await call(s, post({ op: 'create', game: 'bocce', court: 'turf', seats: 2, name: 'Ann' }));
  assert.equal(turf.body.room.court, 'turf');
  const j = await call(s, post({ op: 'join', code: turf.body.code, name: 'Bob' }));
  assert.equal(j.body.room.court, 'turf');
  const st = await call(s, post({ op: 'start', code: turf.body.code, token: turf.body.token }));
  assert.equal(st.body.room.court, 'turf');
  assert.equal((await call(s, post({ op: 'create', game: 'croquet', court: 'turf', seats: 3, v: V }))).body.room.court, 'turf');
  assert.equal((await call(s, post({ op: 'create', game: 'croquet', seats: 3, v: V }))).body.room.court, 'yard');      // no court named
  assert.equal((await call(s, post({ op: 'create', game: 'bocce', court: 'yard', seats: 2 }))).body.room.court, 'shell');  // croquet's court is not a bocce court
  assert.equal((await call(s, post({ op: 'create', game: 'croquet', court: '<b>', seats: 2, v: V }))).body.room.court, 'yard');
});

// ---- croquet: Teams rooms, bot seats and who plays them, leaving and coming back, the rules version ----
const teams = (s, seats = 4, now) => call(s, post({ op: 'create', game: 'croquet', mode: 'teams', seats, v: V, name: 'A' }), now);
const stroke = (by, extra = {}) => ({ t: 'stroke', by, a: 1, p: 0.5, after: {}, ...extra });
const ev = (s, code, token, seq, event) => call(s, post({ op: 'event', code, token, seq, v: V, event }));
const roomOf = async (s, code) => (await call(s, get(`code=${code}&since=0`))).body;
/** A started Teams room: the host in seat 0, one guest in seat 1, and bots in the rest. */
async function teamsStarted(s, seats = 4) {
  const c = await teams(s, seats), code = c.body.code, j = await call(s, post({ op: 'join', code, v: V, name: 'B' }));
  await call(s, post({ op: 'start', code, token: c.body.token }));
  return { code, host: c.body.token, guest: j.body.token };
}

test('croquet modes and seats', async () => {
  const s = memStore();
  assert.equal((await teams(s, 5)).status, 400); assert.equal((await teams(s, 2)).status, 400);
  const r = await teams(s, 6); assert.equal(r.status, 201);
  assert.equal(r.body.room.mode, 'teams'); assert.equal(r.body.room.v, V); assert.deepEqual(r.body.room.bots, []);
  assert.equal((await teams(s, 8)).status, 201);
  assert.equal((await call(s, post({ op: 'create', game: 'croquet', seats: 3, v: V }))).body.room.mode, 'race');
  assert.equal((await call(s, post({ op: 'create', game: 'croquet', mode: 'golf', seats: 3, v: V }))).body.room.mode, 'race');
  assert.equal((await call(s, post({ op: 'create', game: 'croquet', seats: 6, v: V }))).status, 400);   // a race is 2 to 4
});
test('a Teams room starts with the host alone and every empty seat becomes a bot', async () => {
  const s = memStore(), c = await teams(s, 4); await call(s, post({ op: 'join', code: c.body.code, v: V }));
  const st = await call(s, post({ op: 'start', code: c.body.code, token: c.body.token }));
  assert.equal(st.body.room.seats, 4); assert.deepEqual(st.body.room.bots, [2, 3]);
  const alone = await teams(s, 8), go = await call(s, post({ op: 'start', code: alone.body.code, token: alone.body.token }));
  assert.equal(go.status, 200); assert.equal(go.body.room.seats, 8); assert.deepEqual(go.body.room.bots, [1, 2, 3, 4, 5, 6, 7]);
});
test('only the driver plays a bot, and by is kept for a bot seat', async () => {
  const s = memStore(), { code, host, guest } = await teamsStarted(s);
  const no = await ev(s, code, guest, 0, stroke(2));
  assert.equal(no.status, 403); assert.equal(no.body.error, 'not-driver');
  assert.equal((await ev(s, code, host, 0, stroke(2))).body.seq, 0);     // the host is the lowest seat with a person: it plays the bots
  assert.equal((await ev(s, code, host, 1, stroke(1))).body.seq, 1);     // seat 1 is a person: nobody plays for them
  assert.equal((await ev(s, code, guest, 2, stroke(0))).body.seq, 2);
  const { events } = await roomOf(s, code);
  assert.deepEqual(events.map(e => [e.by, e.seat]), [[2, 0], [0, 0], [1, 1]]);
});
test('left makes the seat a bot, back makes it a person, and the driver moves on', async () => {
  const s = memStore(), { code, host, guest } = await teamsStarted(s);
  assert.equal((await ev(s, code, host, 0, { t: 'left' })).body.seq, 0);
  assert.deepEqual((await roomOf(s, code)).room.bots, [0, 2, 3]);
  const away = await ev(s, code, host, 1, stroke(0)); assert.equal(away.status, 403); assert.equal(away.body.error, 'away');
  assert.equal((await ev(s, code, host, 1, { t: 'rematch' })).body.error, 'away');
  assert.equal((await ev(s, code, host, 1, { t: 'left' })).body.seq, 1);   // leaving twice is stored, and the list does not grow
  assert.deepEqual((await roomOf(s, code)).room.bots, [0, 2, 3]);
  assert.equal((await ev(s, code, guest, 2, stroke(0))).body.seq, 2);     // the guest is the driver now, and plays the host's ball
  assert.equal((await ev(s, code, guest, 3, stroke(3))).body.seq, 3);
  const back = await ev(s, code, host, 0, { t: 'back' });                 // coming back is true whatever this phone had seen
  assert.equal(back.status, 200); assert.equal(back.body.seq, 4);
  assert.deepEqual((await roomOf(s, code)).room.bots, [2, 3]);
  assert.equal((await ev(s, code, guest, 5, stroke(0))).body.seq, 5);     // seat 0 is a person again: by is the sender
  assert.equal((await ev(s, code, guest, 6, stroke(2))).body.error, 'not-driver');
  const all = await roomOf(s, code);
  assert.deepEqual(all.events.map(e => [e.t, e.by, e.seat]), [['left', undefined, 0], ['left', undefined, 0], ['stroke', 0, 1], ['stroke', 3, 1], ['back', undefined, 0], ['stroke', 1, 1]]);
  const nothing = await ev(s, code, guest, 6, { t: 'back' });             // back from a seat that never left is answered, not stored
  assert.equal(nothing.status, 200); assert.equal(nothing.body.seq, -1); assert.equal(nothing.body.total, 6);
  assert.equal((await roomOf(s, code)).total, 6);
});
test('when everyone has left nobody plays the bots, and the first one back does', async () => {
  const s = memStore(), { code, host, guest } = await teamsStarted(s);
  await ev(s, code, host, 0, { t: 'left' }); await ev(s, code, guest, 1, { t: 'left' });
  assert.deepEqual((await roomOf(s, code)).room.bots, [0, 1, 2, 3]);
  assert.equal((await ev(s, code, guest, 2, stroke(2))).body.error, 'away');
  await ev(s, code, guest, 2, { t: 'back' });
  assert.equal((await ev(s, code, guest, 3, stroke(0))).body.seq, 3);     // seat 1 is the only person: it plays every bot, the host's ball too
  assert.equal((await roomOf(s, code)).events[3].by, 0);
});
test('a race room: a person who leaves is replaced by a bot too', async () => {
  const s = memStore(), { code, host, guest } = await started(s, 'croquet', 3);
  assert.deepEqual((await roomOf(s, code)).room.bots, []);
  await ev(s, code, guest, 0, { t: 'left' });
  assert.deepEqual((await roomOf(s, code)).room.bots, [1]);
  assert.equal((await ev(s, code, host, 1, stroke(1))).body.seq, 1);
  assert.equal((await roomOf(s, code)).events[1].by, 1);
});
test('a race room with a gap in its seats: the lowest seat that holds a person plays the bots', async () => {
  const s = memStore(), a = await call(s, post({ op: 'create', game: 'croquet', seats: 4, v: V, name: 'A' })), code = a.body.code;
  const b = await call(s, post({ op: 'join', code, v: V, name: 'B' })), c = await call(s, post({ op: 'join', code, v: V, name: 'C' }));
  await call(s, post({ op: 'leave', code, token: b.body.token }));        // seat 1 is given back before the start: the players hold seats 0 and 2
  await call(s, post({ op: 'start', code, token: a.body.token }));
  assert.deepEqual((await roomOf(s, code)).room.players.map(p => p.seat), [0, 2]);
  await ev(s, code, a.body.token, 0, { t: 'left' });                      // the host walks out: seat 2 holds the only person left
  const played = await ev(s, code, c.body.token, 1, stroke(0));           // ...who plays the host's ball
  assert.equal(played.status, 200); assert.equal((await roomOf(s, code)).events[1].by, 0);
  await ev(s, code, a.body.token, 2, { t: 'back' }); await ev(s, code, c.body.token, 3, { t: 'left' });
  const other = await ev(s, code, a.body.token, 4, stroke(2));            // and the other way round: the host plays the ball of seat 2
  assert.equal(other.status, 200); assert.equal((await roomOf(s, code)).events[4].by, 2);
});
test('a bot move that lost the race is refused as stale', async () => {
  const s = memStore(), { code, host, guest } = await teamsStarted(s);
  await ev(s, code, guest, 0, { t: 'rematch' });
  const late = await ev(s, code, host, 0, stroke(2));
  assert.equal(late.status, 409); assert.equal(late.body.error, 'stale'); assert.equal(late.body.total, 1);
  assert.equal((await roomOf(s, code)).total, 1);
});
test('the shot kind is checked', async () => {
  const s = memStore(), { code, host } = await teamsStarted(s);
  assert.equal((await ev(s, code, host, 0, stroke(0, { k: 'foot', o: 1 }))).status, 200);
  assert.equal((await ev(s, code, host, 1, stroke(0, { k: 'roll', o: 7 }))).status, 200);
  for (const bad of [{ k: 'kick', o: 1 }, { k: 'roll' }, { k: 'foot', o: 9 }, { k: 'foot', o: -1 }, { k: 'foot', o: 1.5 }, { k: 'foot', o: '1' }, { o: 1 }]) {
    const r = await ev(s, code, host, 2, stroke(0, bad));
    assert.equal(r.status, 400, JSON.stringify(bad)); assert.equal(r.body.error, 'bad-event');
  }
  const { events } = await roomOf(s, code);
  assert.deepEqual(events.map(e => [e.k, e.o]), [['foot', 1], ['roll', 7]]);
});
test('side spin: -1 to 1 on a plain shot, never on a send', async () => {
  const s = memStore(), { code, host } = await teamsStarted(s);
  assert.equal((await ev(s, code, host, 0, stroke(0, { s: -0.4 }))).status, 200);
  assert.equal((await ev(s, code, host, 1, stroke(0, { s: 1 }))).status, 200);
  for (const bad of [{ s: 1.01 }, { s: -2 }, { s: '0.5' }, { s: null }, { k: 'foot', o: 1, s: 0.5 }, { k: 'roll', o: 2, s: -0.1 }]) {
    const r = await ev(s, code, host, 2, stroke(0, bad));
    assert.equal(r.status, 400, JSON.stringify(bad)); assert.equal(r.body.error, 'bad-event');
  }
  assert.deepEqual((await roomOf(s, code)).events.map(e => e.s), [-0.4, 1]);
});
test('a stroke with eight balls on the lawn fits the event limit', async () => {
  const s = memStore(), c = await teams(s, 8); await call(s, post({ op: 'start', code: c.body.code, token: c.body.token }));
  // the biggest state a match can carry: eight long names, every ball hit this turn, every ball ranked, a full list of balls
  const players = Array.from({ length: 8 }, (_, i) => ({ id: i, name: 'WWWWWWWWWWWWWW', color: 'Yellow', next: 15, inPlay: true, finished: false, rank: i }));
  const state = { mode: 'teams', players, turn: 7, strokes: 2, hit: [0, 1, 2, 3, 4, 5, 6], phase: 'choose', pending: { ball: 6 }, send: { kind: 'roll', ball: 6 }, order: [0, 1, 2, 3, 4, 5, 6, 7], winner: [0, 7], turns: 2999, strokesPlayed: 29999 };
  const balls = Array.from({ length: 8 }, (_, i) => ({ id: i, x: -3.8099999999999996, z: 15.239999999999998 }));
  const big = stroke(7, { id: '7-zzzzzzzzz-9999', k: 'roll', o: 6, from: { x: -3.8099999999999996, z: 15.239999999999998 }, after: { s: state, balls, line: 'x'.repeat(200), toast: 'x'.repeat(200) } });
  assert.ok(JSON.stringify(big).length < 4000, `${JSON.stringify(big).length} bytes`);   // the limit is 8000
  assert.equal((await ev(s, c.body.code, c.body.token, 0, big)).status, 200);
});
test('versions: an old phone is told to reload, an old room is told to start again, bocce does not care', async () => {
  const s = memStore();
  const old = await call(s, post({ op: 'create', game: 'croquet', seats: 2 }));
  assert.equal(old.status, 426); assert.equal(old.body.error, 'old-app'); assert.equal(old.body.message, 'Reload to get the latest version.');
  assert.equal((await call(s, post({ op: 'create', game: 'croquet', seats: 2, v: 1 }))).status, 426);
  const c = await teams(s, 4), code = c.body.code;
  assert.equal((await call(s, post({ op: 'join', code }))).body.error, 'old-app');
  assert.equal((await call(s, post({ op: 'join', code, v: 1 }))).status, 426);
  assert.equal((await roomOf(s, code)).room.players.length, 1);   // neither took a seat
  await call(s, post({ op: 'start', code, token: c.body.token }));
  assert.equal((await call(s, post({ op: 'event', code, token: c.body.token, seq: 0, v: 1, event: stroke(0) }))).status, 426);
  assert.equal((await call(s, post({ op: 'event', code, token: c.body.token, seq: 0, event: stroke(0) }))).body.error, 'old-app');
  assert.equal((await roomOf(s, code)).total, 0);
  // a croquet room made before the update has no version on it
  const o = await call(s, post({ op: 'create', game: 'croquet', seats: 4, v: V })), oc = o.body.code;
  for (const key of ['v', 'mode', 'bots']) delete s.m.get(oc).room[key];
  const j = await call(s, post({ op: 'join', code: oc, v: V }));
  assert.equal(j.status, 410); assert.equal(j.body.error, 'old-room'); assert.equal(j.body.message, 'The game was updated. Start a new match.');
  const oj = await call(s, post({ op: 'join', code: oc })); assert.equal(oj.status, 200);   // an old phone in an old room: as before
  await call(s, post({ op: 'start', code: oc, token: o.body.token }));
  assert.equal((await call(s, post({ op: 'event', code: oc, token: o.body.token, seq: 0, event: stroke(3) }))).body.seq, 0);
  assert.equal((await call(s, post({ op: 'event', code: oc, token: oj.body.token, seq: 1, event: { t: 'left' } }))).body.seq, 1);
  assert.equal((await call(s, post({ op: 'event', code: oc, token: o.body.token, seq: 2, v: V, event: stroke(0) }))).body.error, 'old-room');
  const seen = await roomOf(s, oc);
  assert.equal(seen.room.v, undefined); assert.deepEqual(seen.room.bots, []); assert.equal(seen.events[0].by, 0); assert.equal(seen.total, 2);
  // bocce has no version: it is not asked for and not looked at
  const b = await started(s, 'bocce', 2);
  assert.equal((await call(s, post({ op: 'event', code: b.code, token: b.host, seq: 0, event: { t: 'throw', a: 1, p: 0.5, after: {} } }))).body.seq, 0);
  assert.equal((await call(s, post({ op: 'event', code: b.code, token: b.guest, seq: 1, v: 99, event: { t: 'throw', a: 1, p: 0.5, after: {} } }))).body.seq, 1);
  assert.equal((await call(s, post({ op: 'create', game: 'bocce', seats: 2, v: 99 }))).status, 201);
});
test('bocce: left does not make a bot, and there is no coming back', async () => {
  const s = memStore(), { code, host, guest } = await started(s, 'bocce', 2);
  assert.equal((await call(s, post({ op: 'event', code, token: guest, seq: 0, event: { t: 'left' } }))).body.seq, 0);
  const r = await roomOf(s, code);
  assert.equal('bots' in r.room, false); assert.equal('mode' in r.room, false); assert.equal('v' in r.room, false);
  assert.equal((await call(s, post({ op: 'event', code, token: guest, seq: 1, event: { t: 'throw', a: 1, p: 0.5, after: {} } }))).body.seq, 1);   // as today: the server does not stop them
  const back = await call(s, post({ op: 'event', code, token: guest, seq: 2, event: { t: 'back' } }));
  assert.equal(back.status, 400); assert.equal(back.body.error, 'bad-event');
  assert.equal((await call(s, post({ op: 'event', code, token: host, seq: 2, event: { t: 'throw', a: 1, p: 0.5, after: {}, k: 'kick', by: 1 } }))).body.seq, 2);   // k means nothing to bocce
});

test('events: a lost turn (forfeit) needs its result, and by is the sender', async () => {
  const T = 1797000000000, s = memStore();
  const c = await call(s, post({ op: 'create', game: 'croquet', seats: 2, v: V, name: 'A', look: 'polo' }), T);
  const code = c.body.code, host = c.body.token;
  const j = await call(s, post({ op: 'join', code, v: V, name: 'Brad', look: 'brad' }), T + 1);
  await call(s, post({ op: 'start', code, token: host }), T + 2);
  assert.equal((await call(s, post({ op: 'event', code, token: j.body.token, seq: 0, v: V, event: { t: 'forfeit' } }), T + 3)).body.error, 'bad-event');
  const ok = await call(s, post({ op: 'event', code, token: j.body.token, seq: 0, v: V, event: { t: 'forfeit', id: '1-dog-3', by: 0, after: { s: {}, balls: [] } } }), T + 4);
  assert.equal(ok.status, 200); assert.equal(ok.body.seq, 0);
  const all = await call(s, get(`code=${code}&since=0`), T + 5);
  assert.equal(all.body.events[0].t, 'forfeit'); assert.equal(all.body.events[0].by, 1);
});

const forfeit = by => ({ t: 'forfeit', by, after: { s: {}, balls: [] } });
test('a lost turn follows the rules of a shot: the driver plays it for a bot, nobody else does, and not a player who left', async () => {
  const s = memStore(), { code, host, guest } = await teamsStarted(s);
  const no = await ev(s, code, guest, 0, forfeit(2));
  assert.equal(no.status, 403); assert.equal(no.body.error, 'not-driver');
  assert.equal((await ev(s, code, host, 0, forfeit(2))).body.seq, 0);      // the driver, for the bot in seat 2: by stays 2
  assert.equal((await ev(s, code, guest, 1, forfeit(0))).body.seq, 1);     // a person's own lost turn: by is the sender, whatever it said
  assert.equal((await ev(s, code, guest, 0, forfeit(1))).body.error, 'stale');
  await ev(s, code, guest, 2, { t: 'left' });
  const away = await ev(s, code, guest, 3, forfeit(1)); assert.equal(away.status, 403); assert.equal(away.body.error, 'away');
  const { events } = await roomOf(s, code);
  assert.deepEqual(events.map(e => [e.t, e.by, e.seat]), [['forfeit', 2, 0], ['forfeit', 1, 1], ['left', undefined, 1]]);
});

