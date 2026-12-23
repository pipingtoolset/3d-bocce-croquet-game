// What this phone remembers about its player beyond their name: the colours of their gear, two settings, their own
// record and the friends they played online. One versioned record in localStorage ('sf.profile'), on this phone only:
// nothing here travels through a room, and nothing here changes how a ball rolls.
//
// Everything is a pure function of a profile (give one in, get a new one back), so it is tested under Node without a
// browser. profileStore() is the thin wrapper that reads and writes the record.

export const PROFILE_KEY = 'sf.profile';
export const PROFILE_VERSION = 1;
export const MAX_RESULTS = 10;
export const MAX_FRIENDS = 12;
export const GAME_IDS = ['croquet', 'bocce'];

/** The gear a player can pick. Looks only: every mallet hits the same. The first of each list is what a new phone has. */
export const SHAFTS = [
  { id: 'maple', name: 'Maple', hex: '#c9a063' }, { id: 'walnut', name: 'Walnut', hex: '#6b4423' }, { id: 'ash', name: 'White ash', hex: '#efe9da' },
  { id: 'navy', name: 'Navy', hex: '#1f3a6b' }, { id: 'green', name: 'Lawn green', hex: '#2f7d46' }, { id: 'red', name: 'Barn red', hex: '#b8322a' },
  { id: 'black', name: 'Black', hex: '#1b1b1f' }];
/** The wood or paint of the mallet's head. */
export const HEADS = [
  { id: 'chestnut', name: 'Chestnut', hex: '#8a5a2b' }, { id: 'walnut', name: 'Walnut', hex: '#5a3620' }, { id: 'maple', name: 'Maple', hex: '#c9a063' },
  { id: 'white', name: 'White', hex: '#efe9da' }, { id: 'black', name: 'Black', hex: '#1b1b1f' }];
export const BANDS = [
  { id: 'cream', name: 'Cream', hex: '#e8e2d2' }, { id: 'brass', name: 'Brass', hex: '#c9a23a' }, { id: 'red', name: 'Red', hex: '#d8261c' },
  { id: 'blue', name: 'Blue', hex: '#1f55d6' }, { id: 'green', name: 'Green', hex: '#1b8438' }, { id: 'black', name: 'Black', hex: '#1b1b1f' },
  { id: 'orange', name: 'Orange', hex: '#f07a1a' }];
/** The wrap round the top of the shaft. Each has its picture, art/gear/grip-<id>.webp. */
export const GRIPS = [
  { id: 'black', name: 'Black leather', hex: '#2b2b2e' }, { id: 'tan', name: 'Tan leather', hex: '#b5682c' }, { id: 'white', name: 'White tape', hex: '#f1efe9' },
  { id: 'red', name: 'Red tape', hex: '#c9222a' }, { id: 'navy', name: 'Navy tape', hex: '#1c2a4f' }, { id: 'cork', name: 'Cork', hex: '#c9a678' }];
/**
 * Eight mallets ready made (Matthew's art of 2026-12-19, art/gear/mallet-<id>.webp): each is only a shaft, a head and bands
 * from the lists above, picked in one touch. The first is what a new phone has. Coop's own is a stand-in until Cooper picks his colours.
 */
export const MALLETS = [
  { id: 'starter-maple', name: 'Starter maple', shaft: 'maple', head: 'chestnut', bands: 'cream' },
  { id: 'walnut-brass', name: 'Walnut and brass', shaft: 'walnut', head: 'walnut', bands: 'brass' },
  { id: 'lake-house', name: 'Lake house', shaft: 'navy', head: 'white', bands: 'red' },
  { id: 'barn-red', name: 'Barn red', shaft: 'red', head: 'chestnut', bands: 'cream' },
  { id: 'lawn-green', name: 'Lawn green', shaft: 'green', head: 'maple', bands: 'brass' },
  { id: 'midnight', name: 'Midnight', shaft: 'black', head: 'black', bands: 'cream' },
  { id: 'tournament-white', name: 'Tournament white', shaft: 'ash', head: 'white', bands: 'black' },
  { id: 'coops-own', name: 'Coop\'s own', shaft: 'maple', head: 'walnut', bands: 'orange' }];
export const PATTERNS = [
  { id: 'plain', name: 'Plain' }, { id: 'stripe', name: 'One stripe' }, { id: 'rings', name: 'Two rings' }, { id: 'cross', name: 'Crossed lines' }, { id: 'dots', name: 'Dots' },
  { id: 'diamonds', name: 'Diamonds' }];
export const GEAR = { shaft: SHAFTS, head: HEADS, bands: BANDS, grip: GRIPS, pattern: PATTERNS };
/** How motion is shown: 'auto' follows the phone's own setting, 'on' always reduces it. */
export const MOTION = ['auto', 'on'];

const int = (v, max = 1e9) => (Number.isFinite(v) && v > 0 ? Math.min(max, Math.floor(v)) : 0);
const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const pick = (list, id) => (list.some(x => x.id === id) ? id : list[0].id);

/** A new phone's profile. */
export function blankProfile() {
  return { v: PROFILE_VERSION,
    gear: { shaft: SHAFTS[0].id, head: HEADS[0].id, bands: BANDS[0].id, grip: GRIPS[0].id, pattern: PATTERNS[0].id },
    settings: { vibrate: true, motion: 'auto', count: true },
    stats: { croquet: { played: 0, won: 0, wickets: 0 }, bocce: { played: 0, won: 0 }, streak: 0, best: 0 },
    results: [], friends: [] };
}
function cleanResult(r) {
  r = obj(r);
  if (!GAME_IDS.includes(r.game) || !Number.isFinite(r.at)) return null;
  const winners = (Array.isArray(r.winners) ? r.winners : []).map(n => text(n, 24)).filter(Boolean).slice(0, 8);
  return { id: text(r.id, 60), at: r.at, game: r.game, court: text(r.court, 40), mode: text(r.mode, 12), online: r.online === true, winners, won: r.won === true };
}
function cleanFriend(f) {
  f = obj(f); const name = text(f.name, 24);
  return name && Number.isFinite(f.at) ? { name, game: GAME_IDS.includes(f.game) ? f.game : 'croquet', at: f.at } : null;
}
/**
 * Whatever was read from the phone, as a profile that is safe to use: a missing, broken or foreign record gives a new
 * one, and every field that is not what it should be goes back to its default. A record from another version is not
 * carried over (there is only version 1 so far; a later one migrates here).
 */
export function cleanProfile(raw) {
  const p = blankProfile(), r = obj(raw);
  if (r.v !== PROFILE_VERSION) return p;
  const g = obj(r.gear), st = obj(r.settings), s = obj(r.stats), c = obj(s.croquet), b = obj(s.bocce);
  p.gear = { shaft: pick(SHAFTS, g.shaft), head: pick(HEADS, g.head), bands: pick(BANDS, g.bands), grip: pick(GRIPS, g.grip), pattern: pick(PATTERNS, g.pattern) };   // a record from before heads and grips gets the stock ones
  p.settings = { vibrate: st.vibrate !== false, motion: MOTION.includes(st.motion) ? st.motion : 'auto', count: st.count !== false };
  p.stats = { croquet: { played: int(c.played), won: int(c.won), wickets: int(c.wickets) }, bocce: { played: int(b.played), won: int(b.won) }, streak: int(s.streak), best: int(s.best) };
  for (const k of GAME_IDS) p.stats[k].won = Math.min(p.stats[k].won, p.stats[k].played);
  p.stats.best = Math.max(p.stats.best, p.stats.streak);
  p.results = (Array.isArray(r.results) ? r.results : []).map(cleanResult).filter(Boolean).slice(0, MAX_RESULTS);
  p.friends = (Array.isArray(r.friends) ? r.friends : []).map(cleanFriend).filter(Boolean).slice(0, MAX_FRIENDS);
  return p;
}

/**
 * A match has ended. result: { id, at, game, court, mode, online, winners: [names], won, wickets }.
 *   id: names the match when it can be heard twice (an online match is replayed when the page is opened again):
 *       a result whose id is already among the last ones changes nothing. '' for a match that cannot.
 *   won: this phone's player is among the winners. wickets: the wickets their ball ran (croquet).
 * The newest result is first; only the last MAX_RESULTS are kept, the totals keep counting.
 */
export function recordResult(profile, result) {
  const p = cleanProfile(profile), r = cleanResult(result);
  if (!r) return p;
  if (r.id && p.results.some(x => x.id === r.id)) return p;
  const s = p.stats[r.game];
  s.played += 1; if (r.won) s.won += 1;
  if (r.game === 'croquet') s.wickets += int(obj(result).wickets, 14);
  p.stats.streak = r.won ? p.stats.streak + 1 : 0;
  p.stats.best = Math.max(p.stats.best, p.stats.streak);
  p.results = [r, ...p.results].slice(0, MAX_RESULTS);
  return p;
}
/** The people in an online match that has just started (not this phone's player): newest first, each name once, MAX_FRIENDS kept. */
export function addFriends(profile, names, game, at) {
  const p = cleanProfile(profile);
  const fresh = [];
  for (const n of Array.isArray(names) ? names : []) {
    const f = cleanFriend({ name: n, game, at });
    if (f && !fresh.some(x => x.name.toLowerCase() === f.name.toLowerCase())) fresh.push(f);
  }
  if (!fresh.length) return p;
  p.friends = [...fresh, ...p.friends.filter(o => !fresh.some(f => f.name.toLowerCase() === o.name.toLowerCase()))].slice(0, MAX_FRIENDS);
  return p;
}
/** Pick a piece of gear: slot 'shaft' | 'head' | 'bands' | 'grip' | 'pattern'. An id that is not on the list changes nothing. */
export function setGear(profile, slot, id) {
  const p = cleanProfile(profile);
  if (GEAR[slot] && GEAR[slot].some(x => x.id === id)) p.gear[slot] = id;
  return p;
}
/** Change a setting: 'vibrate' (true | false), 'motion' ('auto' | 'on') or 'count' (true | false: this phone is counted, lib/count.js). */
export function setSetting(profile, key, value) {
  const p = cleanProfile(profile);
  if (key === 'vibrate') p.settings.vibrate = value !== false;
  if (key === 'count') p.settings.count = value !== false;
  if (key === 'motion' && MOTION.includes(value)) p.settings.motion = value;
  return p;
}
/** Pick one of the ready-made mallets: its shaft, head and bands at once. The grip stays as it is. An id that is not on the list changes nothing. */
export function setMallet(profile, id) {
  const p = cleanProfile(profile), m = MALLETS.find(x => x.id === id);
  if (m) Object.assign(p.gear, { shaft: m.shaft, head: m.head, bands: m.bands });
  return p;
}
/** The ready-made mallet the gear picked makes up, by id, or '' when it is a mix of the player's own. */
export function malletOf(profile) {
  const g = cleanProfile(profile).gear, m = MALLETS.find(x => x.shaft === g.shaft && x.head === g.head && x.bands === g.bands);
  return m ? m.id : '';
}
/** The colours of the mallet picked, for the 3D mallet: { shaft, head, bands, grip } as CSS colours. */
export function malletColors(profile) {
  const g = cleanProfile(profile).gear, hex = (list, id) => list.find(x => x.id === id).hex;
  return { shaft: hex(SHAFTS, g.shaft), head: hex(HEADS, g.head), bands: hex(BANDS, g.bands), grip: hex(GRIPS, g.grip) };
}

/**
 * The record on the phone. storage: something with getItem, setItem and removeItem (localStorage; a stand-in under test).
 * A phone that will not store anything (private mode) keeps the profile for as long as the page is open.
 * Returns { get(), update(fn), clear() }: update(fn) saves fn(profile) and returns it.
 */
export function profileStore(storage = null) {
  let now = null;
  const read = () => { try { return cleanProfile(JSON.parse(storage.getItem(PROFILE_KEY))); } catch { return blankProfile(); } };
  return {
    get() { return now || (now = read()); },
    update(fn) {
      now = cleanProfile(fn(this.get()));
      try { storage.setItem(PROFILE_KEY, JSON.stringify(now)); } catch { /* private mode, or full */ }
      return now;
    },
    clear() { now = blankProfile(); try { storage.removeItem(PROFILE_KEY); } catch { /* private mode */ } return now; },
  };
}
