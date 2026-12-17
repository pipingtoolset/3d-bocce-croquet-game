// Counting who plays (lib/tally.js, lib/count.js, netlify/functions/count.mjs): what is kept, what is refused, what the report says.
import test from 'node:test';
import assert from 'node:assert/strict';
import { dayOf, addDays, report, storeFor } from '../lib/tally.js';
import { counter, COUNT_KEY } from '../lib/count.js';
import { handleCount } from '../netlify/functions/count.mjs';
import { handle } from '../netlify/functions/room.mjs';

const ID = '11111111-1111-4111-8111-111111111111', at = Date.parse('2027-01-05T03:00:00Z');   // 9 in the evening of the 4th in Kansas City
const post = (body, headers = {}) => new Request('https://game.test/api/count', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers });
const memory = () => { const m = new Map(); return { m, getItem: k => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); }, removeItem: k => { m.delete(k); } }; };

test('days are told by one clock, and previews count apart', () => {
  assert.equal(dayOf(at), '2027-01-04'); assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(storeFor('https://3d-bocce-croquet-game.netlify.app/api/count'), 'stats');
  assert.equal(storeFor('https://x--3d-bocce-croquet-game.netlify.app/api/count'), 'stats-preview');
  assert.equal(storeFor('http://localhost:8888/api/count'), 'stats-preview');
});

test('the function keeps the kind, the day and the phone, and refuses everything else', async () => {
  const keys = [], put = async k => { keys.push(k); };
  assert.equal((await handleCount(post({ kind: 'play', id: ID, name: 'Ann' }), put, at)).status, 204);
  assert.deepEqual(keys, [`play/2027-01-04/${ID}`]);
  for (const bad of [{ kind: 'room', id: ID }, { kind: 'open', id: 'Ann' }, { kind: 'open', id: `${ID}/x` }, null, 'zz']) assert.equal((await handleCount(post(bad), put, at)).status, 400);
  assert.equal((await handleCount(post('x'.repeat(300)), put, at)).status, 413);
  assert.equal((await handleCount(post({ kind: 'open', id: ID }, { origin: 'https://other.test' }), put, at)).status, 403);
  assert.equal((await handleCount(new Request('https://game.test/api/count'), put, at)).status, 405);
  assert.equal((await handleCount(post({ kind: 'open', id: ID }), async () => { throw new Error('down'); }, at)).status, 503);
  assert.equal(keys.length, 1);
});

test('a phone counts once a day for each kind, and again the next day under the same number', async () => {
  const storage = memory(), sent = []; let now = at;
  const c = counter({ storage, nav: {}, now: () => now, newId: () => ID, send: async (u, o) => { sent.push(JSON.parse(o.body)); return { ok: true }; } });
  await Promise.all([c.hit('open'), c.hit('open'), c.hit('play')]); await c.hit('open'); await c.hit('play');
  assert.deepEqual(sent, [{ kind: 'open', id: ID }, { kind: 'play', id: ID }]);
  now += 864e5; await c.hit('open'); assert.equal(sent.length, 3); assert.equal(sent[2].id, ID);
  c.forget(); assert.equal(storage.m.has(COUNT_KEY), false);
});

test('a count that did not arrive is sent again; a phone that says no, or keeps nothing, sends nothing', async () => {
  let ok = false, n = 0; const send = async () => { n++; return { ok }; };
  const c = counter({ storage: memory(), nav: {}, send }); await c.hit('open'); ok = true; await c.hit('open'); await c.hit('open'); assert.equal(n, 2);
  n = 0;
  for (const o of [{ storage: null, nav: {} }, { storage: memory(), nav: {}, allowed: () => false }, { storage: memory(), nav: { globalPrivacyControl: true } }, { storage: memory(), nav: { doNotTrack: '1' } }, { storage: memory(), nav: { webdriver: true } }]) await counter({ send, ...o }).hit('open');
  assert.equal(n, 0);
});

test('the room function counts a room made and a match started once, by people, and a broken count never stops a room', async () => {
  for (const broken of [false, true]) {
    const m = new Map(), keys = [], put = async k => { if (broken) throw new Error('down'); keys.push(k); };
    const store = { read: async c => (m.has(c) ? { room: structuredClone(m.get(c)), etag: 'e' } : null), write: async (c, r) => { m.set(c, r); return true; }, remove: async c => { m.delete(c); } };
    const call = async body => { const r = await handle(new Request('https://game.test/api/room', { method: 'POST', body: JSON.stringify(body) }), store, at, put); return { status: r.status, body: await r.json() }; };
    const a = (await call({ op: 'create', game: 'bocce', seats: 2, name: 'Ann' })).body; await call({ op: 'join', code: a.code, name: 'Bob' });
    assert.equal((await call({ op: 'start', code: a.code, token: 'no' })).status, 403);
    assert.equal((await call({ op: 'start', code: a.code, token: a.token })).status, 200); assert.equal((await call({ op: 'start', code: a.code, token: a.token })).status, 200);
    if (broken) continue;
    assert.equal(keys.length, 2); assert.match(keys[0], /^made\/2027-01-04\/[0-9a-f-]{36}$/); assert.match(keys[1], /^room\/2027-01-04\/bocce-2\/[0-9a-f-]{36}$/);
    assert.ok(!keys.join().includes(a.code) && !keys.join().includes('Ann'));
  }
});

test('the report: players, rooms, and next-day return over new players whose next day is over', () => {
  const keys = ['play/2027-01-03/old', 'play/2027-01-04/old', 'open/2027-01-05/old',   // played before the stretch: a player, not a new one
    'open/2027-01-04/a', 'play/2027-01-04/a', 'open/2027-01-05/a', 'play/2027-01-04/b', 'open/2027-01-06/b',   // a came back the next day, b a day late
    'play/2027-01-06/c', 'open/2027-01-07/c', 'open/2027-01-04/looker',   // c's next day is today, not over
    'made/2027-01-04/1', 'made/2027-01-04/2', 'room/2027-01-04/croquet-3/1', 'room/2027-01-05/bocce-2/2', 'room/2027-01-20/croquet-5/3'];
  const r = report(keys, { from: '2027-01-04', to: '2027-01-15', today: '2027-01-07' });
  assert.equal(r.players, 4); assert.deepEqual([r.fresh, r.back, r.returned], [2, 1, 0.5]);
  assert.deepEqual(r.rooms, { made: 2, started: 2, withThree: 1, byPeople: { 2: 1, 3: 1 } });
  assert.equal(report([], { from: '2027-01-04', to: '2027-01-15', today: '2027-01-07' }).returned, null);
});
