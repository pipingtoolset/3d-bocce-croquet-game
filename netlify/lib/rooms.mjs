// How long a room lives, how its record is kept small, and the daily clear-out of the rooms that are over. Pure
// functions over a room record plus one job over a store, so tests run all of it with a store kept in memory
// (netlify/functions/room.mjs answers the phones; netlify/functions/sweep.mjs runs the clear-out once a day).
// This folder is not netlify/functions on purpose: every file in that one becomes a function of its own.

const HOUR = 60 * 60 * 1000, DAY = 24 * HOUR;
/** A started match waits this long for its next move, counted from the last thing the room stored: a match in play never ends under its players. */
export const PLAY_MS = 14 * DAY;
/** A room nobody has started yet waits this long, counted from the last time someone joined it or gave a seat back. */
export const LOBBY_MS = 3 * DAY;
/** No room outlives this, counted from when it was made, however often it is played. */
export const CAP_MS = 60 * DAY;
/** The daily clear-out leaves a room alone until it has been over for this long (see sweepRooms). */
export const SWEEP_GRACE_MS = HOUR;
/** The newest moves kept whole. Every older one is cut down to a stub (see compact). */
export const KEEP_MOVES = 4;

const isMove = (e) => e.t === 'stroke' || e.t === 'throw' || e.t === 'forfeit';

/** When something last happened in the room: made, joined, a seat given back, started, or an event stored. */
export function lastActive(room) {
  const ev = Array.isArray(room.events) && room.events.length ? room.events[room.events.length - 1] : null;
  return Math.max(Number(room.createdAt) || 0, Number(room.touchedAt) || 0, Number(ev && ev.at) || 0);
}
/**
 * The moment the room is over. Started: PLAY_MS after its last event. Not started: LOBBY_MS after the last person
 * joined. Either way no later than CAP_MS after it was made. A room made when rooms lasted 24 hours from the start has
 * the same fields (createdAt, and at on every event), so it is read by the same rule and gets the longer life.
 */
export function expiresAt(room) {
  return Math.min(lastActive(room) + (room.started ? PLAY_MS : LOBBY_MS), (Number(room.createdAt) || 0) + CAP_MS);
}
export const expired = (room, now) => now >= expiresAt(room);

/** An event as the room keeps it once it is no longer one of the newest moves: what kind, whose, when, and nothing of the lawn. */
function stub(e, croquet) {
  const out = { t: e.t };
  if (typeof e.id === 'string') out.id = e.id;   // so a move sent twice is still recognised
  if (Number.isInteger(e.by)) out.by = e.by;
  if (Number.isInteger(e.seat)) out.seat = e.seat;
  if (Number.isFinite(e.at)) out.at = e.at;
  if (isMove(e)) {
    // A phone catching up reads one thing from the move before the last one: the croquet round it left (for the round card).
    const round = croquet && e.after && e.after.s ? e.after.s.round : undefined;
    out.after = croquet ? { s: Number.isFinite(round) ? { round } : {} } : {};
  }
  return out;
}
/**
 * Keep the room's record small. Every move carries a whole picture of the match (up to 8000 bytes), the record is
 * written again on every move, and a phone that opens the match again is sent all of it: a long match would grow into
 * megabytes, past the 6 MB a function may answer with. A phone handed more than one event at once reads the lie of the
 * last move only (remote() in both games skips a backlog to its last snapshot), and it is only ever handed a move by
 * itself when that move is the newest. So the last KEEP_MOVES moves stay whole and every event before them becomes a
 * stub. Events that are not moves (rematch, left, back) say nothing but their kind and seat, and are always stubs.
 * Nothing is removed and nothing changes place: an event's place in the list is its sequence number.
 */
export function compact(room) {
  const croquet = room.game === 'croquet', ev = room.events;
  let whole = 0;
  for (let i = ev.length - 1; i >= 0; i--) {
    const e = ev[i];
    if (!e || typeof e !== 'object' || typeof e.t !== 'string') continue;   // not an event this code wrote: left as it is
    if (isMove(e) && whole < KEEP_MOVES) { whole++; continue; }
    ev[i] = stub(e, croquet);
  }
  return room;
}

/**
 * The daily clear-out: remove the rooms that are over. Nothing depends on it for correctness (a phone that asks for a
 * room that is over is told it is gone, and room.mjs removes it there and then); it only stops rooms nobody asks for
 * again from lying in the store for good.
 *
 * Netlify Blobs has no "delete if unchanged", so a room cannot be taken away atomically. It does not have to be: a room
 * that is over can never be written again (every write reads the room through the same test first, and is refused), so
 * no move can land between the look and the removal. What is left is two computers' clocks disagreeing by a moment, and
 * for that a room is left alone until it has been over for SWEEP_GRACE_MS. Each room is read fresh just before it goes.
 *
 * A scheduled function gets 30 seconds. The job stops when its time is up and starts from a different place in the
 * list each run, so with more rooms than one run can read, a few days still cover them all.
 *
 * @param {{ keys: () => Promise<string[]>, read: (code: string) => Promise<{room: any}|null>, remove: (code: string) => Promise<void> }} store
 * @param {number} now
 * @param {{ budgetMs?: number, clock?: () => number, start?: number, batch?: number }} [o] start: 0 to 1, where in the list to begin
 * @returns {Promise<{ rooms: number, seen: number, removed: number, kept: number, skipped: number, done: boolean }>}
 */
export async function sweepRooms(store, now, o = {}) {
  const clock = o.clock || Date.now, until = clock() + (o.budgetMs ?? 20000), batch = o.batch || 8;
  const all = (await store.keys()).filter((k) => /^[A-Z0-9]{5}$/.test(k));
  const from = all.length ? Math.floor((o.start ?? Math.random()) * all.length) % all.length : 0;
  const keys = [...all.slice(from), ...all.slice(0, from)];
  const out = { rooms: all.length, seen: 0, removed: 0, kept: 0, skipped: 0, done: true };
  for (let i = 0; i < keys.length; i += batch) {
    if (clock() >= until) { out.done = false; break; }
    await Promise.all(keys.slice(i, i + batch).map(async (code) => {
      out.seen++;
      try {
        const rec = await store.read(code);
        if (!rec) return;   // gone already
        if (!rec.room || !Number.isFinite(rec.room.createdAt)) { out.skipped++; return; }   // not a room this code understands: leave it
        if (now < expiresAt(rec.room) + SWEEP_GRACE_MS) { out.kept++; return; }
        await store.remove(code); out.removed++;
      } catch { out.skipped++; }   // one room that cannot be read does not stop the rest
    }));
  }
  return out;
}
