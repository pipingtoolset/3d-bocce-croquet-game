// Counting who plays, without knowing who they are. Shared by the page (lib/count.js), the two functions that write
// counts (netlify/functions) and the report that reads them (scripts/stats.mjs). No drawing, no network.
//
// Every count is one key in a store, written once and never read back by the site, so two phones never race:
//   open/<day>/<phone>          a phone opened the game that day
//   play/<day>/<phone>          a phone started a match that day
//   made/<day>/<random>         a room was made
//   room/<day>/<game>-<n>/<random>   a room's match started with n people in it (bots are not people)
// <phone> is a random number the phone made for itself. Nothing else about it or its player is kept.

/** The kinds of count a phone may send. The room counts come from the room function, never from a phone. */
export const KINDS = ['open', 'play'];
/** The clock the days are told by, for every phone everywhere, so one evening of play is one day. */
export const ZONE = 'America/Chicago';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const isPhone = v => typeof v === 'string' && UUID.test(v);

/** The day a moment falls on, as YYYY-MM-DD. */
export function dayOf(ms) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}
/** The day n days after a day. */
export const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

/** A preview deploy (its address has -- in it) or a test computer counts into a store of its own, so trying things out never counts as playing. */
export const storeFor = url => { const h = new URL(url).hostname; return h.includes('--') || h === 'localhost' || h === '127.0.0.1' ? 'stats-preview' : 'stats'; };

/**
 * What the counts say about the days from..to (both included). today: the day it is now.
 * players: phones that started a match. Next-day return is taken over the phones whose first match ever fell in those days
 * and whose next day is over: the share of them that opened the game on that next day.
 */
export function report(keys, { from, to, today }) {
  const open = new Set(), first = new Map(), players = new Set(), visitors = new Set(), days = new Map();
  const inside = d => d >= from && d <= to, row = d => { if (!days.has(d)) days.set(d, { day: d, visitors: 0, players: 0, made: 0, started: 0 }); return days.get(d); };
  const rooms = { made: 0, started: 0, withThree: 0, byPeople: {} };
  for (const key of new Set(keys)) {
    const [kind, day, a] = key.split('/');
    if (kind === 'open') { open.add(`${day}/${a}`); if (inside(day)) { visitors.add(a); row(day).visitors++; } }
    if (kind === 'play') { if (!first.has(a) || day < first.get(a)) first.set(a, day); if (inside(day)) { players.add(a); row(day).players++; } }
    if (kind === 'made' && inside(day)) { rooms.made++; row(day).made++; }
    if (kind === 'room' && inside(day)) {
      const n = Number(a.split('-')[1]); rooms.started++; row(day).started++; rooms.byPeople[n] = (rooms.byPeople[n] || 0) + 1; if (n >= 3) rooms.withThree++;
    }
  }
  let fresh = 0, back = 0;
  for (const [phone, day] of first) { const next = addDays(day, 1); if (!inside(day) || next >= today) continue; fresh++; if (open.has(`${next}/${phone}`)) back++; }
  return { from, to, visitors: visitors.size, players: players.size, fresh, back, returned: fresh ? back / fresh : null, rooms, days: [...days.values()].sort((x, y) => (x.day < y.day ? -1 : 1)) };
}
