// Online-room backend for the two-phone games. All logic lives in handle(),
// which takes a tiny store adapter so tests can run it in memory.
import { webcrypto as crypto } from 'node:crypto';   // not a global on every Node runtime Netlify may pick
import { getStore } from '@netlify/blobs';
import { withCors } from '../lib/cors.mjs';
import { cleanCourt } from '../../sims/common/courts.js';   // the courts each game can be played on (bundled in)
import { CROQUET_VERSION } from '../../sims/common/version.js';   // the croquet rules this build plays
import { dayOf, storeFor } from '../../lib/tally.js';
import { expired, compact } from '../lib/rooms.mjs';   // how long a room lives, and how its record is kept small

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_BODY = 16 * 1024;
const MAX_EVENT_BYTES = 8000;
const MAX_EVENTS = 3000;
const RETRIES = 4;
const SEAT_RULES = { bocce: [2, 4], croquet: [2, 3, 4] };
const TEAM_SEATS = [4, 6, 8];   // a croquet Teams game: seats nobody takes are played by bots
const OLD_APP = [426, 'old-app', 'Reload to get the latest version.'];
const OLD_ROOM = [410, 'old-room', 'The game was updated. Start a new match.'];

class HttpError extends Error {
  constructor(status, error, message, extra) {
    super(message);
    this.status = status;
    this.error = error;
    this.extra = extra;
  }
}

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

function fail(status, error, message, extra) {
  throw new HttpError(status, error, message, extra);
}

function normCode(v) {
  return typeof v === 'string' ? v.trim().toUpperCase() : '';
}

function cleanName(v, seat) {
  // eslint-disable-next-line no-control-regex
  const s = typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f-\u009f]/g, '').trim() : '';
  return s ? s.slice(0, 14).trim() || `Player ${seat + 1}` : `Player ${seat + 1}`;
}

function cleanLook(v) {
  return typeof v === 'string' && /^[a-z]{2,12}$/.test(v) ? v : 'polo';
}

function publicRoom(r) {
  return {
    code: r.code,
    game: r.game,
    court: cleanCourt(r.game, r.court),
    seats: r.seats,
    started: r.started,
    createdAt: r.createdAt,
    players: r.players.map((p) => ({ seat: p.seat, name: p.name, look: p.look })),
    // croquet: the game being played, the rules version the room was made with (none on a room from before versions),
    // and the seats a bot is playing: the ones nobody took, and the ones whose player has left for now
    ...(r.game === 'croquet' ? { mode: r.mode === 'teams' ? 'teams' : 'race', v: r.v, bots: (r.bots || []).slice().sort((a, b) => a - b) } : {}),
  };
}

/**
 * Croquet only: is this phone playing the same rules as the room? The whole match state travels with every move and its
 * shape belongs to the rules version, so two versions cannot share a room. A phone behind the room is told to reload;
 * a phone ahead of it (the room was made before an update) is told the match cannot go on.
 */
function checkVersion(room, v) {
  if (room.game !== 'croquet') return;
  if (room.v === undefined) { if (v !== undefined) fail(...OLD_ROOM); return; }   // an old room: only old phones play it
  if (!Number.isInteger(v) || v < room.v) fail(...OLD_APP);
  if (v > room.v) fail(...OLD_ROOM);
}

function newCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(5));
  let s = '';
  for (const b of bytes) s += ALPHABET[b % ALPHABET.length];
  return s;
}

function isPlainObject(o) {
  return o !== null && typeof o === 'object' && !Array.isArray(o);
}

/** Read a live room. One that is over (expiresAt in ../lib/rooms.mjs) is removed and reported missing, so nothing is ever written to it again. */
async function load(store, code, now) {
  if (!/^[A-Z0-9]{5}$/.test(code)) return null;
  const rec = await store.read(code);
  if (!rec) return null;
  if (expired(rec.room, now)) {
    await store.remove(code);
    return null;
  }
  return rec;
}

/** Read-modify-write with retry on a lost race. mutate(room) returns the response payload. */
async function update(store, code, now, mutate) {
  for (let i = 0; i < RETRIES; i++) {
    const rec = await load(store, code, now);
    if (!rec) fail(404, 'no-room', 'That room does not exist or has expired.');
    const room = structuredClone(rec.room);
    const out = mutate(room);
    if (out.noWrite || (await store.write(code, room, rec.etag))) return out.body(room);
  }
  return fail(409, 'busy', 'The room is busy. Please try again.');
}

async function createRoom(body, store, now, tally) {
  const game = body.game;
  if (!Object.hasOwn(SEAT_RULES, game)) fail(400, 'bad-game', 'Game must be bocce or croquet.');
  const croquet = game === 'croquet', mode = croquet && body.mode === 'teams' ? 'teams' : 'race';
  if (croquet && body.v !== CROQUET_VERSION) fail(...OLD_APP);
  const rules = croquet && mode === 'teams' ? TEAM_SEATS : SEAT_RULES[game];
  const seats = body.seats;
  if (!rules.includes(seats)) fail(400, 'bad-seats', `${croquet && mode === 'teams' ? 'A Teams game' : game} needs ${rules.join(', ')} players.`);
  for (let i = 0; i < 20; i++) {
    const code = newCode();
    const token = crypto.randomUUID();
    const room = {
      code,
      game,
      court: cleanCourt(game, body.court),   // an unknown or missing court (an older phone) gets the game's first court
      seats,
      started: false,
      createdAt: now,
      players: [{ seat: 0, name: cleanName(body.name, 0), look: cleanLook(body.look), token }],
      events: [],
      ...(croquet ? { mode, v: CROQUET_VERSION, bots: [] } : {}),
    };
    // etag null = create only; false means the code is taken (or expired-but-present: check).
    if (await store.write(code, room, null)) {
      await tally(`made/${dayOf(now)}/${crypto.randomUUID()}`);
      return json(201, { code, seat: 0, token, room: publicRoom(room) });
    }
    const existing = await store.read(code);
    if (existing && expired(existing.room, now)) await store.remove(code);
  }
  return fail(503, 'busy', 'Could not allocate a room code. Please try again.');
}

async function joinRoom(body, store, now) {
  const code = normCode(body.code);
  let token = '';
  let seat = -1;
  const res = await update(store, code, now, (room) => {
    seat = -1;   // (a lost race runs this again)
    checkVersion(room, body.v);
    if (room.started) fail(409, 'started', 'That match has already started.');
    const taken = new Set(room.players.map((p) => p.seat));
    for (let s = 0; s < room.seats; s++) {
      if (!taken.has(s)) {
        seat = s;
        break;
      }
    }
    if (seat < 0) fail(409, 'full', 'That room is full.');
    token = crypto.randomUUID();
    room.players.push({ seat, name: cleanName(body.name, seat), look: cleanLook(body.look), token });
    room.players.sort((a, b) => a.seat - b.seat);
    room.touchedAt = now;   // the room waits for its start from the last person who joined
    return { body: (r) => ({ code, seat, token, room: publicRoom(r) }) };
  });
  return json(200, res);
}

async function startRoom(body, store, now, tally) {
  const code = normCode(body.code);
  let began = '';   // the match this call started (not one that was already on)
  const res = await update(store, code, now, (room) => {
    began = '';
    const host = room.players.find((p) => p.seat === 0);
    if (!host || typeof body.token !== 'string' || host.token !== body.token) {
      fail(403, 'not-host', 'Only the host can start the match.');
    }
    if (room.started) return { noWrite: true, body: (r) => ({ room: publicRoom(r) }) };
    if (room.game === 'bocce') {
      if (room.players.length < room.seats) fail(409, 'not-ready', 'Bocce needs every seat filled.');
    } else if (room.mode === 'teams') {
      // Teams keeps its 4, 6 or 8 balls: every seat nobody took is played by a bot, and the host may start alone
      const taken = new Set(room.players.map((p) => p.seat));
      room.bots = Array.from({ length: room.seats }, (_, s) => s).filter((s) => !taken.has(s));
    } else {
      if (room.players.length < 2) fail(409, 'not-ready', 'Croquet needs at least 2 players.');
      room.seats = room.players.length;
    }
    room.started = true;
    room.touchedAt = now;   // the 14 days run from here until the first move
    began = `${room.game}-${room.players.length}`;
    return { body: (r) => ({ room: publicRoom(r) }) };
  });
  if (began) await tally(`room/${dayOf(now)}/${began}/${crypto.randomUUID()}`);
  return json(200, res);
}

async function sendEvent(body, store, now) {
  const code = normCode(body.code);
  const ev = body.event;
  if (!isPlainObject(ev)) fail(400, 'bad-event', 'Event must be an object.');
  if (new TextEncoder().encode(JSON.stringify(ev)).length > MAX_EVENT_BYTES) {
    fail(413, 'too-big', 'That event is too large.');
  }
  if (!Number.isInteger(body.seq) || body.seq < 0) fail(400, 'bad-request', 'seq must be a non-negative integer.');
  // Only the moves the games know. A stroke or a throw must carry its aim, its power and the lie it left; a forfeit (a
  // croquet turn lost without a shot: Brad and Cooper's dogs) must carry the lie it left.
  if (!['stroke', 'throw', 'forfeit', 'rematch', 'left', 'back'].includes(ev.t)) fail(400, 'bad-event', 'Unknown kind of event.');
  if (ev.t === 'forfeit' && !isPlainObject(ev.after)) fail(400, 'bad-event', 'A lost turn needs its result.');
  if (ev.id !== undefined && (typeof ev.id !== 'string' || ev.id.length > 48)) fail(400, 'bad-event', 'Bad event id.');
  if (ev.t === 'stroke' || ev.t === 'throw') {
    if (!Number.isFinite(ev.a) || !Number.isFinite(ev.p) || ev.p < 0 || ev.p > 1 || !isPlainObject(ev.after)) fail(400, 'bad-event', 'A move needs its aim, power and result.');
    if (ev.l !== undefined && (!Number.isFinite(ev.l) || ev.l < 0 || ev.l > 1)) fail(400, 'bad-event', 'Loft runs from 0 to 1.');
  }
  if (ev.t === 'stroke') {   // croquet: a send says which kind (foot on the striker's ball, or none) and which ball is sent
    if (ev.k !== undefined && ev.k !== 'foot' && ev.k !== 'roll') fail(400, 'bad-event', 'Unknown kind of shot.');
    if (ev.k !== undefined ? !(Number.isInteger(ev.o) && ev.o >= 0 && ev.o <= 7) : ev.o !== undefined) fail(400, 'bad-event', 'A send names the ball it sends, and only a send does.');
    // side spin from a pull off the line: a plain shot only (a send is played as Coop's house rules have it), -1..1
    if (ev.s !== undefined && (ev.k !== undefined || !Number.isFinite(ev.s) || ev.s < -1 || ev.s > 1)) fail(400, 'bad-event', 'Spin is -1 to 1, and only on a plain shot.');
  }
  const res = await update(store, code, now, (room) => {
    const me = typeof body.token === 'string' ? room.players.find((p) => p.token === body.token) : null;
    if (!me) fail(403, 'bad-token', 'Your seat in this room could not be verified.');
    checkVersion(room, body.v);
    // The seats a bot is playing. Only croquet has them (a croquet room from before versions has none, and plays as it did).
    const bots = room.game === 'croquet' && room.v !== undefined ? room.bots : null;
    if (ev.t === 'back' && !bots) fail(400, 'bad-event', 'Unknown kind of event.');
    if (!room.started) fail(409, 'not-started', 'The match has not started yet.');
    // The same event sent twice (the first reply was lost on the way back) is answered, not stored again.
    if (ev.id) {
      const at = room.events.findIndex((e) => e.id === ev.id && e.seat === me.seat);
      if (at >= 0) return { noWrite: true, body: (r) => ({ seq: at, total: r.events.length, repeat: true }) };
    }
    let by = me.seat;
    if (bots) {
      const away = bots.includes(me.seat);
      // coming back from a seat that never left: nothing to do, and nothing for the other phones to hear
      if (ev.t === 'back' && !away) return { noWrite: true, body: (r) => ({ seq: -1, total: r.events.length }) };
      // a bot has this player's ball until they come back
      if (away && (ev.t === 'stroke' || ev.t === 'forfeit' || ev.t === 'rematch')) fail(403, 'away', 'You left this match. Rejoin it to play.');
      // A bot's shot (or its lost turn) is played by one phone, the driver: the lowest seat that still has a person in it. Its move keeps the bot's seat as by.
      if ((ev.t === 'stroke' || ev.t === 'forfeit') && bots.includes(ev.by)) {
        // (counted over the seats people hold: a race keeps its seat numbers when a guest gives one back before the start)
        const driver = room.players.map((p) => p.seat).sort((x, y) => x - y).find((s) => !bots.includes(s));
        if (me.seat !== driver) fail(403, 'not-driver', 'Another phone is playing the bots.');
        by = ev.by;
      }
    }
    // Walking out, or coming back, is true whatever this phone had seen of the room, so it is never refused as out of date.
    if (ev.t !== 'left' && ev.t !== 'back' && body.seq !== room.events.length) {
      fail(409, 'stale', 'Your view is out of date.', { total: room.events.length });
    }
    if (room.events.length >= MAX_EVENTS) fail(409, 'room-full-of-events', 'This match has reached its event limit.');
    if (bots && ev.t === 'left' && !bots.includes(me.seat)) room.bots = [...bots, me.seat];
    if (bots && ev.t === 'back') room.bots = bots.filter((s) => s !== me.seat);
    // seat, by and at are the server's word, whatever the phone sent
    room.events.push({ ...ev, ...(ev.t === 'stroke' || ev.t === 'throw' || ev.t === 'forfeit' ? { by } : {}), seat: me.seat, at: now });
    compact(room);   // only the newest moves keep their picture of the match, so the record stays small however long the match is
    return { body: (r) => ({ seq: r.events.length - 1, total: r.events.length }) };
  });
  return json(200, res);
}

/** Before the match starts a player can give the seat back; the host leaving closes the room. */
async function leaveRoom(body, store, now) {
  const code = normCode(body.code);
  const rec = await load(store, code, now);
  if (!rec) return json(200, { left: true });
  const me = typeof body.token === 'string' ? rec.room.players.find((p) => p.token === body.token) : null;
  if (!me) fail(403, 'bad-token', 'Your seat in this room could not be verified.');
  if (rec.room.started) return json(200, { left: false });
  if (me.seat === 0) { await store.remove(code); return json(200, { left: true, closed: true }); }
  await update(store, code, now, (room) => {
    if (room.started) return { noWrite: true, body: () => ({}) };
    room.players = room.players.filter((p) => p.token !== body.token);
    room.touchedAt = now;
    return { body: () => ({}) };
  });
  return json(200, { left: true });
}

async function poll(url, store, now) {
  const code = normCode(url.searchParams.get('code'));
  const sinceRaw = Number(url.searchParams.get('since') ?? 0);
  const since = Number.isInteger(sinceRaw) && sinceRaw > 0 ? sinceRaw : 0;
  const rec = await load(store, code, now);
  if (!rec) fail(404, 'no-room', 'That room does not exist or has expired.');
  const { events } = rec.room;
  return json(200, { room: publicRoom(rec.room), events: events.slice(since), total: events.length });
}

/** put(key), if given, keeps a count (lib/tally.js): a room made, a match started with so many people. No code and no name goes in. */
export async function handle(request, store, now = Date.now(), put = null) {
  // a count that fails or is slow never holds up a room
  const tally = async (key) => {
    if (!put) return;
    let timer;
    try { await Promise.race([put(key), new Promise((done) => { timer = setTimeout(done, 1500); })]); } catch { /* not counted */ } finally { clearTimeout(timer); }
  };
  try {
    const url = new URL(request.url);
    if (request.method === 'GET') return await poll(url, store, now);
    if (request.method !== 'POST') {
      throw new HttpError(405, 'method-not-allowed', 'Use GET or POST.');
    }
    const text = await request.text();
    if (text.length > MAX_BODY || new TextEncoder().encode(text).length > MAX_BODY) {
      throw new HttpError(413, 'too-big', 'Request body is too large.');
    }
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      throw new HttpError(400, 'bad-request', 'Body must be valid JSON.');
    }
    if (!isPlainObject(body)) throw new HttpError(400, 'bad-request', 'Body must be a JSON object.');
    switch (body.op) {
      case 'create': return await createRoom(body, store, now, tally);
      case 'join': return await joinRoom(body, store, now);
      case 'start': return await startRoom(body, store, now, tally);
      case 'event': return await sendEvent(body, store, now);
      case 'leave': return await leaveRoom(body, store, now);
      default: throw new HttpError(400, 'bad-request', 'Unknown op.');
    }
  } catch (err) {
    if (err instanceof HttpError) {
      return json(err.status, { error: err.error, message: err.message, ...(err.extra || {}) });
    }
    return json(500, { error: 'server-error', message: 'Something went wrong on the server.' });
  }
}

export function blobsAdapter() {
  const store = getStore({ name: 'rooms', consistency: 'strong' });
  return {
    async read(code) {
      const r = await store.getWithMetadata(code, { type: 'json' });
      // some stores (the local emulator) give no etag: '' then means "write without a condition"
      return r ? { room: r.data, etag: r.etag || '' } : null;
    },
    async write(code, room, etag) {
      const res = await store.setJSON(code, room, etag === null ? { onlyIfNew: true } : etag ? { onlyIfMatch: etag } : {});
      return !res || res.modified !== false;
    },
    async remove(code) {
      await store.delete(code);
    },
    /** Every room code in the store (the list comes in pages of 1000; this reads them all). For the daily clear-out. */
    async keys() {
      const out = [];
      for await (const page of store.list({ paginate: true })) for (const b of page.blobs) out.push(b.key);
      return out;
    },
  };
}

// the phone app's pages live inside the app, not on the site: it may read the answers (netlify/lib/cors.mjs)
export default async (req) => withCors(req, () => handle(req, blobsAdapter(), Date.now(), (key) => getStore(storeFor(req.url)).set(key, '1')));

export const config = { path: '/api/room' };
