// Browser client for the online rooms (/api/room). No dependencies.

import { CROQUET_VERSION } from '../sims/common/version.js';
import { API, EDITION, SITE } from './edition.js';

const URL_PATH = `${API}/api/room`;   // the page's own site, or the site by name inside the phone app (lib/edition.js)
const v = CROQUET_VERSION;   // sent when making or joining a room and with every move: the room refuses a phone on other croquet rules
const SEAT_KEY = 'sf.room';

/**
 * @typedef {{ seat: number, name: string, look: string }} RoomPlayer
 * @typedef {{ code: string, game: string, court: string, seats: number, started: boolean, createdAt: number, players: RoomPlayer[],
 *   mode?: string, v?: number, bots?: number[] }} Room   (mode, v and bots: croquet rooms only)
 * @typedef {Record<string, any>} GameEvent
 */

/**
 * @param {string} method
 * @param {string} url
 * @param {object} [body]
 * @returns {Promise<any>}
 */
async function request(method, url, body) {
  let res;
  try {
    res = await fetch(url, {
      method,
      cache: 'no-store',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    throw Object.assign(new Error('Network problem. Check your connection.'), { code: 'network', status: 0 });
  }
  let data = null;
  try {
    data = await res.json();
  } catch (e) {
    data = null;
  }
  if (!res.ok) {
    const err = Object.assign(new Error((data && data.message) || `Request failed (${res.status})`), {
      code: (data && data.error) || 'http-error',
      status: res.status,
    });
    if (data && typeof data.total === 'number') err.total = data.total;
    throw err;
  }
  return data;
}

export const api = {
  /** @param {{game: string, mode?: string, court?: string, seats: number, name?: string, look?: string}} o */
  create: (o) => request('POST', URL_PATH, { op: 'create', v, ...o }),
  /** @param {{code: string, name?: string, look?: string}} o */
  join: (o) => request('POST', URL_PATH, { op: 'join', v, ...o }),
  /** @param {{code: string, token: string}} o */
  start: (o) => request('POST', URL_PATH, { op: 'start', ...o }),
  /** @param {{code: string, token: string, seq: number, event: GameEvent}} o */
  send: (o) => request('POST', URL_PATH, { op: 'event', v, ...o }),
  /** @param {string} code @param {number} since */
  /** @param {{code: string, token: string}} o */
  leave: (o) => request('POST', URL_PATH, { op: 'leave', ...o }),
  poll: (code, since) =>
    request('GET', `${URL_PATH}?code=${encodeURIComponent(code)}&since=${since}`),
};

/**
 * How long to wait before asking the room again. A match can now last two weeks, and a phone (or a tab on a desk) can
 * sit open on it for days: asking every 1.2 seconds all that time is some 70,000 requests a day for nothing. So the
 * asking slows down when the room has been quiet, and goes back to full speed the moment anything happens: news from
 * the room, a move made here, a touch, or the page coming back into view (RoomSession.wake).
 * @param {{ idle: number, hidden?: boolean, failed?: boolean }} o idle: ms since anything last happened
 */
export function pollDelay({ idle, hidden = false, failed = false }) {
  const ms = idle < QUIET_MS ? (hidden ? 4000 : 1200) : idle < ASLEEP_MS ? (hidden ? 10000 : 4000) : hidden ? 60000 : 15000;
  return failed ? Math.max(5000, ms) : ms;   // any failure slows the asking down until one succeeds
}
export const QUIET_MS = 5 * 60 * 1000, ASLEEP_MS = 30 * 60 * 1000;

export class RoomSession {
  /**
   * @param {{ code: string, seat: number, token: string,
   *   onRoom?: (room: Room) => void,
   *   onEvents?: (events: GameEvent[], firstIndex: number) => void,
   *   onError?: (err: Error) => void }} o
   */
  constructor(o) {
    this.code = o.code;
    this.seat = o.seat;
    this.token = o.token;
    this.onRoom = o.onRoom || (() => {});
    this.onEvents = o.onEvents || (() => {});
    this.onError = o.onError || (() => {});
    this._total = 0;
    this._room = null;
    this._roomJson = '';
    this._timer = null;
    this._running = false;
    this._polling = false;
    this._failed = false;
    this._sent = new Set(); this._landed = new Set();
    this._queue = Promise.resolve();
    this._active = Date.now();   // when something last happened here: news from the room, a move, a touch, the page shown again
    this._wait = 0;              // the wait the timer is running on
    this._wake = () => { if (typeof document === 'undefined' || !document.hidden) this.wake(); };
  }

  get total() { return this._total; }
  get room() { return this._room; }

  start() {
    if (this._running) return;
    this._running = true;
    this._active = Date.now();
    if (typeof document !== 'undefined' && document.addEventListener) { document.addEventListener('visibilitychange', this._wake); document.addEventListener('pointerdown', this._wake, true); }
    this._tick();
  }

  /** Something happened on this phone: ask at full speed again, and at once if the asking had slowed down. */
  wake() {
    this._active = Date.now();
    if (this._running && this._timer && this._wait > 1200) { clearTimeout(this._timer); this._tick(); }
  }

  stop() {
    this._running = false;
    if (this._timer) clearTimeout(this._timer);
    this._timer = null;
    if (typeof document !== 'undefined' && document.removeEventListener) { document.removeEventListener('visibilitychange', this._wake); document.removeEventListener('pointerdown', this._wake, true); }
  }

  _schedule() {
    if (!this._running) return;
    if (this._timer) clearTimeout(this._timer);
    const hidden = typeof document !== 'undefined' && !!document.hidden;
    this._wait = pollDelay({ idle: Date.now() - this._active, hidden, failed: this._failed });
    this._timer = setTimeout(() => this._tick(), this._wait);
  }

  async _tick() {
    this._timer = null;
    if (!this._running) return;
    await this._pollOnce();
    this._schedule();
  }

  /** One poll, never overlapping another. Errors go to onError. */
  async _pollOnce() {
    if (this._polling) return;
    this._polling = true;
    const since = this._total;
    try {
      const data = await api.poll(this.code, since);
      this._failed = false;
      if (!this._running) return;
      this._apply(data, since);
    } catch (err) {
      this._failed = true;   // any failure slows the polling down until one succeeds (pollDelay)
      if (err.code === 'no-room') this.stop();   // the room is gone: nothing more to ask for
      this.onError(err);
    } finally {
      this._polling = false;
    }
  }

  /** @param {{room: any, events: any[], total: number}} data @param {number} since the index the request asked from */
  _apply(data, since) {
    const json = JSON.stringify(data.room);
    if (json !== this._roomJson) {
      this._roomJson = json;
      this._active = Date.now();   // someone joined, left or started
      this._room = data.room;
      this.onRoom(data.room);
    }
    // a send may have moved _total on while this poll was in the air: take only what is still new
    const skip = this._total - since;
    if (skip < 0) return;
    const fresh = [];
    let firstIndex = this._total;
    data.events.slice(skip).forEach((ev, i) => {
      const idx = since + skip + i;
      if (ev && ev.id && this._sent.has(ev.id) && ev.seat === this.seat) { this._landed.add(ev.id); return; }   // this phone's own move
      if (!fresh.length) firstIndex = idx;
      fresh.push(ev);
    });
    this._total = Math.max(this._total, since + data.events.length);
    if (data.events.length > skip) this._active = Date.now();   // the room is in play
    if (fresh.length) this.onEvents(fresh, firstIndex);
  }

  /**
   * Send an event. Serialised with other sends. Each event carries an id, so sending the same event object again
   * (after a reply was lost) is safe: the server stores it once and this phone never sees its own move come back.
   * @param {GameEvent} event
   * @returns {Promise<{seq: number, total: number}>}
   */
  send(event) {
    if (!event.id) event.id = `${this.seat}-${Date.now().toString(36)}-${(this._n = (this._n || 0) + 1)}`;
    this._sent.add(event.id);
    this.wake();   // an answer to this move may be seconds away
    const run = async () => {
      if (this._landed.has(event.id)) return { seq: -1, total: this._total };
      const seq = this._total;
      try {
        const res = await api.send({ code: this.code, token: this.token, seq, event });
        if (res.seq === this._total) this._total = res.seq + 1;   // otherwise the next poll fills the gap and skips this id
        return res;
      } catch (err) {
        if (err.code === 'stale') {
          await this._pollOnce();
          if (this._landed.has(event.id)) return { seq: -1, total: this._total };   // it had landed after all
        }
        throw err;
      }
    };
    const p = this._queue.then(run, run);
    this._queue = p.catch(() => {});
    return p;
  }
}


/**
 * The moves made on this phone that the room has not stored yet. They go out one at a time, in the order they were
 * made: the next one waits until the one before it has landed or been given up. A move that had to wait, or has to be
 * sent again, goes only if no move has come from the room since it was made. Otherwise the room has played on past it:
 * the move is dropped, and the room's own moves put this phone right.
 */
export class Outbox {
  /**
   * @param {{ send: (event: GameEvent) => Promise<any>, heard: () => number,
   *   onDrop?: (code: string, event: GameEvent) => void, later?: (fn: () => void, ms: number) => any }} o
   *   send stores one move in the room, and rejects with an error that carries a code. heard is how many moves have
   *   come from the room so far. onDrop hears that a move was given up, and why. later is setTimeout (tests bring their own).
   */
  constructor(o) {
    this._send = o.send;
    this._heard = o.heard;
    this._onDrop = o.onDrop || (() => {});
    this._later = o.later || ((fn, ms) => setTimeout(fn, ms));
    /** @type {{ event: GameEvent, heard: number }[]} */
    this._box = [];
    this._stopped = false;
  }

  /** How many moves are waiting, the one on its way included. */
  get size() { return this._box.length; }

  /** @param {GameEvent} event */
  push(event) {
    if (this._stopped) return;
    this._box.push({ event, heard: this._heard() });
    if (this._box.length === 1) this._go(0, true);
  }

  /** The phone has left the room: nothing more goes out. */
  stop() {
    this._stopped = true;
    this._box.length = 0;
  }

  /**
   * Give up the first waiting move, or all of them (one notice either way).
   * @param {string} code @param {boolean} [all]
   */
  _drop(code, all = false) {
    const gone = this._box.splice(0, all ? this._box.length : 1);
    if (gone.length) this._onDrop(code, gone[0].event);
  }

  /**
   * Send the first waiting move.
   * @param {number} [tries] how often it has been sent already
   * @param {boolean} [fresh] it was made this instant, so nothing can have come from the room since
   */
  _go(tries = 0, fresh = false) {
    if (this._stopped) return;
    while (!fresh && this._box.length && this._box[0].heard !== this._heard()) { this._drop('stale'); tries = 0; }
    const head = this._box[0];
    if (!head) return;
    this._send(head.event).then(() => {
      if (this._stopped) return;
      this._box.shift();
      this._go();
    }, (err) => {
      if (this._stopped) return;
      const code = (err && err.code) || 'network';
      // other rules than the room's: every move behind this one would get the same answer
      if (code === 'old-app' || code === 'old-room') { this._drop(code, true); return; }
      // out of date only because someone left or came back in between (no move has come from the room): it still stands
      if (code === 'stale' && head.heard === this._heard() && tries < 8) { this._later(() => this._go(tries + 1), 300); return; }
      // the room has moved past this move, or will not take it from this phone (another phone plays that bot now)
      if (code === 'stale' || code === 'not-driver' || code === 'away') { this._drop(code); this._go(); return; }
      if (tries < 40) { this._later(() => this._go(tries + 1), 2000); return; }
      this._drop(code, true);   // no way through to the room
    });
  }
}

/**
 * Remember this phone's seat in a room. left: the player walked out of a croquet match that is still going (a bot has
 * their ball), so the phone offers the way back in instead of walking in by itself.
 * @param {{code: string, seat: number, token: string, left?: boolean}} s
 */
export function saveSeat({ code, seat, token, left }) {
  try {
    localStorage.setItem(SEAT_KEY, JSON.stringify(left ? { code, seat, token, left: true } : { code, seat, token }));
  } catch (e) { /* storage unavailable */ }
}

/** @returns {{code: string, seat: number, token: string, left?: boolean} | null} */
export function loadSeat() {
  try {
    const s = JSON.parse(localStorage.getItem(SEAT_KEY) || 'null');
    if (s && typeof s.code === 'string' && Number.isInteger(s.seat) && typeof s.token === 'string') return s.left === true ? s : { code: s.code, seat: s.seat, token: s.token };
  } catch (e) { /* ignore */ }
  return null;
}

export function clearSeat() {
  try {
    localStorage.removeItem(SEAT_KEY);
  } catch (e) { /* ignore */ }
}

/**
 * The link a friend taps to join. In the phone app the page lives inside the app (capacitor://localhost), which no other
 * phone can open, so the link is the website's: it opens the room there (and in the app, once the app claims those links).
 * @param {string} code @param {string} [edition] @param {{origin: string, pathname: string}} [at]
 */
export function inviteLink(code, edition = EDITION, at = location) {
  return edition === 'app' ? `${SITE}/?join=${code}` : `${at.origin}${at.pathname}?join=${code}`;
}
