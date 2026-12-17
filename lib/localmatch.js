// The match being played on this phone (shared-phone games and practice), kept so a reload, a call or a closed tab does not
// lose it. One record in localStorage, 'sf.match'. Online matches are not here: the room keeps those.
//
// When it is written: each time a shot has come to rest and been scored, and again when bocce changes ends. A reload while
// a ball is rolling goes back to the lie before that shot, which is then played again. Points are added once, as the last
// ball of a frame is scored, and the score is saved with the frame already marked as finished, so opening the match again
// shows the result again and never adds it twice. It is removed when the match is won, left, or replaced by a new one.
//
// What is read back is checked field by field (cleanMatch): a record from another version, cut short, or edited is dropped.
import { newMatch as newBocce, ballsLeft } from '../sims/bocce/rules.js';
import { newMatch as newCroquet, targetName } from '../sims/croquet/rules.js';
import { SEQ, COLORS, LAWN } from '../sims/croquet/course.js';
import { TEAMS } from '../sims/bocce/summary.js';
import { cleanCourt } from '../sims/common/courts.js';
import { CROQUET_VERSION } from '../sims/common/version.js';

export const MATCH_KEY = 'sf.match';
export const MATCH_VERSION = 1;
/** Raise when the bocce match state changes shape (croquet has CROQUET_VERSION): a match saved under other rules is dropped. */
export const BOCCE_RULES = 1;
const rulesOf = game => (game === 'croquet' ? CROQUET_VERSION : BOCCE_RULES);

const obj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const spot = p => obj(p) && Number.isFinite(p.x) && Number.isFinite(p.z) && Math.abs(p.x) < 100 && Math.abs(p.z) < 100;
/** Every field a fresh state has is there, and is the same kind of thing (a field that can be empty may be null either way). */
const sameShape = (fresh, got) => obj(got) && Object.keys(fresh).every(k => k in got
  && (fresh[k] === null || got[k] === null || (Array.isArray(fresh[k]) === Array.isArray(got[k]) && typeof fresh[k] === typeof got[k])));

function goodBocce(snap, n) {
  const m = snap.m;
  if (!sameShape(newBocce({ mode: n }), m) || m.mode !== n || !['pallino', 'ball', 'frameEnd', 'over'].includes(m.phase)) return false;
  if (!Array.isArray(m.players) || m.players.length !== n || !m.players.every((p, i) => obj(p) && p.id === i && p.team === i % 2 && typeof p.name === 'string')) return false;
  if (m.perPlayer !== 8 / n || !int(m.target, 1, 99) || !int(m.frame, 1, 999) || !int(m.end, 0, 1) || !int(m.starter, 0, 1) || !int(m.pallinoTeam, 0, 1) || !int(m.firstPlayer, 0, n - 1)) return false;
  if (!Array.isArray(m.score) || m.score.length !== 2 || !m.score.every(v => int(v, 0, 200))) return false;
  if (!Array.isArray(m.starts) || m.starts.length !== 2 || !m.starts.every(v => int(v, 0, 999))) return false;
  if (!Array.isArray(m.thrown) || m.thrown.length !== n || !m.thrown.every(v => int(v, 0, m.perPlayer))) return false;
  if (!Array.isArray(m.lastThrower) || m.lastThrower.length !== 2 || !m.lastThrower.every(v => v === null || int(v, 0, n - 1))) return false;
  if (!(m.inTeam === null || int(m.inTeam, 0, 1))) return false;
  const thrown = m.thrown.reduce((a, b) => a + b, 0);
  if (!Array.isArray(m.balls) || m.balls.length !== thrown || !m.balls.every(b => spot(b) && int(b.player, 0, n - 1) && b.team === b.player % 2)) return false;
  if (!Array.isArray(snap.balls) || snap.balls.length !== thrown || !snap.balls.every((b, i) => spot(b) && b.team === m.balls[i].team)) return false;
  const done = m.phase === 'frameEnd' || m.phase === 'over';
  if (m.phase === 'pallino' ? thrown !== 0 || m.pallino !== null : !spot(m.pallino) || !spot(snap.pallino)) return false;
  if (done) {
    if (thrown !== 8 || m.turn !== null || !obj(m.last) || !int(m.last.frame, 1, 999) || !int(m.last.points, 0, 4) || !(m.last.winner === null || int(m.last.winner, 0, 1))) return false;
    if ((m.phase === 'over') !== m.score.some(v => v >= m.target)) return false;
    return m.phase !== 'over' || (int(m.winner, 0, 1) && m.score[m.winner] >= m.target);
  }
  if (m.score.some(v => v >= m.target)) return false;
  return obj(m.turn) && int(m.turn.player, 0, n - 1) && m.turn.team === m.turn.player % 2 && (m.phase === 'pallino' || (ballsLeft(m, m.turn.team) > 0 && m.thrown[m.turn.player] < m.perPlayer));
}

function goodCroquet(snap, n, mode) {
  const s = snap.s;
  if (!sameShape(newCroquet({ count: n, mode }), s) || s.mode !== mode || !['stroke', 'choose', 'over'].includes(s.phase)) return false;
  const seat = v => int(v, 0, n - 1), seats = v => Array.isArray(v) && v.every(seat) && new Set(v).size === v.length;
  if (!Array.isArray(s.players) || s.players.length !== n || !s.players.every((p, i) => obj(p) && p.id === i && typeof p.name === 'string' && int(p.next, 0, SEQ.length)
    && typeof p.inPlay === 'boolean' && typeof p.finished === 'boolean' && (p.rank === null || int(p.rank, 0, n - 1)) && int(p.turnsBegun, 0, 1e5) && typeof p.begun === 'boolean')) return false;
  if (!seat(s.turn) || !int(s.strokes, 0, 9) || !int(s.turns, 1, 1e5) || !int(s.round, 1, 1e5) || !int(s.strokesPlayed, 0, 1e6) || !int(s.turnStrokes, 0, 1e4)) return false;
  if (!seats(s.hit) || !seats(s.order) || s.doubles !== (mode === 'race' && n === 4)) return false;
  if (!Array.isArray(snap.balls) || !seats(snap.balls.map(b => (obj(b) ? b.id : -1)))) return false;
  if (!snap.balls.every(b => spot(b) && Math.abs(b.x) <= LAWN.half + 1 && b.z >= -1 && b.z <= LAWN.len + 1 && s.players[b.id].inPlay && !s.players[b.id].finished)) return false;
  if (s.phase === 'over') return seats(s.winner) && s.winner.length > 0;
  if (s.winner !== null || s.players[s.turn].finished || s.strokes < 1 && s.phase === 'stroke') return false;
  const lies = id => seat(id) && id !== s.turn && snap.balls.some(b => b.id === id);
  if (s.send !== null && !(obj(s.send) && ['foot', 'roll'].includes(s.send.kind) && lies(s.send.ball))) return false;
  return s.phase !== 'choose' || (obj(s.pending) && lies(s.pending.ball) && snap.balls.some(b => b.id === s.turn));
}

/** A record as read from the phone: a match that is safe to carry on, or null. */
export function cleanMatch(raw) {
  if (!obj(raw) || raw.v !== MATCH_VERSION || (raw.game !== 'bocce' && raw.game !== 'croquet') || raw.rules !== rulesOf(raw.game) || !Number.isFinite(raw.at) || !obj(raw.snap)) return null;
  const ps = raw.players; if (!Array.isArray(ps) || !ps.every(p => obj(p) && typeof p.name === 'string' && p.name.length <= 60 && typeof p.look === 'string')) return null;
  const n = ps.length, bocce = raw.game === 'bocce', mode = bocce ? '' : raw.mode, bots = bocce ? [] : raw.bots;
  if (bocce ? n !== 2 && n !== 4 : n < 1 || n > COLORS.length || (mode !== 'teams' && mode !== 'race')) return null;
  if (!Array.isArray(bots) || !bots.every(b => int(b, 0, n - 1)) || new Set(bots).size !== bots.length || bots.length >= n) return null;
  if (typeof raw.court !== 'string' || cleanCourt(raw.game, raw.court) !== raw.court) return null;
  try { if (!(bocce ? goodBocce(raw.snap, n) : goodCroquet(raw.snap, n, mode))) return null; } catch { return null; }
  return { v: MATCH_VERSION, rules: raw.rules, game: raw.game, court: raw.court, mode, bots: [...bots], at: raw.at, players: ps.map(p => ({ name: p.name, look: p.look })), snap: raw.snap };
}

/** The record for a match. about: { game, court, players: [{ name, look }], mode, bots }; snap: the game's own snapshot(). */
export const matchRecord = (about, snap, at) => ({ v: MATCH_VERSION, rules: rulesOf(about.game), game: about.game, court: about.court, mode: about.mode || '', bots: about.bots || [], at,
  players: about.players.map(p => ({ name: p.name, look: p.look })), snap });

/** What the home screen says about it: { title, line }. */
export function describeMatch(r) {
  const people = r.players.length - r.bots.length;
  if (r.game === 'bocce') {
    const m = r.snap.m, side = t => (m.mode === 2 ? m.players[t].name : TEAMS[t].name);
    return { title: 'Your bocce match is saved', line: `Frame ${m.frame} · ${side(0)} ${m.score[0]}, ${side(1)} ${m.score[1]}${m.turn ? ` · ${m.players[m.turn.player].name} to throw` : ''}` };
  }
  const s = r.snap.s, p = s.players[s.turn];
  return { title: people === 1 && r.bots.length ? 'Your croquet practice is saved' : 'Your croquet match is saved', line: s.phase === 'over' ? 'Finished' : `Round ${s.round} · ${p.name} to play, ${targetName(s).toLowerCase()}` };
}

/** Reads and writes the record. storage: the browser's localStorage, or null where there is none (then nothing is kept). */
export function matchStore(storage) {
  const drop = () => { try { storage && storage.removeItem(MATCH_KEY); } catch { /* not allowed */ } };
  return {
    get() {
      let raw = null; try { raw = storage ? JSON.parse(storage.getItem(MATCH_KEY)) : null; } catch { drop(); return null; }
      if (raw === null) return null;
      const r = cleanMatch(raw); if (!r) drop(); return r;
    },
    put(about, snap, at = Date.now()) { try { if (storage) storage.setItem(MATCH_KEY, JSON.stringify(matchRecord(about, snap, at))); } catch { /* full, or private mode */ } },
    drop,
  };
}
