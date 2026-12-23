import test from 'node:test';
import assert from 'node:assert/strict';
import { PROFILE_KEY, MAX_RESULTS, MAX_FRIENDS, SHAFTS, HEADS, BANDS, GRIPS, PATTERNS, MALLETS, GEAR, blankProfile, cleanProfile, recordResult, addFriends, setGear, setMallet, malletOf, setSetting, malletColors, profileStore } from '../lib/profile.js';

/** A stand-in for localStorage. */
function memory(start = {}) {
  const m = new Map(Object.entries(start));
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); }, m };
}
const result = (over = {}) => ({ id: '', at: 1000, game: 'croquet', court: 'Coop\'s backyard', mode: 'teams', online: false, winners: ['Ann'], won: true, wickets: 14, ...over });

test('a new phone: version 1, the first of each gear list, vibration on, nothing played', () => {
  const p = blankProfile();
  assert.equal(p.v, 1);
  assert.deepEqual(p.gear, { shaft: SHAFTS[0].id, head: HEADS[0].id, bands: BANDS[0].id, grip: GRIPS[0].id, pattern: PATTERNS[0].id });
  assert.deepEqual(p.settings, { vibrate: true, motion: 'auto', count: true });
  assert.deepEqual(p.stats, { croquet: { played: 0, won: 0, wickets: 0 }, bocce: { played: 0, won: 0 }, streak: 0, best: 0 });
  assert.deepEqual(p.results, []); assert.deepEqual(p.friends, []);
  for (const list of Object.values(GEAR)) assert.ok(list.length >= 5 && list.length <= 7 && new Set(list.map(x => x.id)).size === list.length);
});

test('garbage in, a new profile out', () => {
  for (const junk of [null, undefined, 7, 'x', [], { v: 2, gear: { shaft: 'navy' } }, { v: '1' }, { gear: { shaft: 'navy' } }])
    assert.deepEqual(cleanProfile(junk), blankProfile());
});

test('a damaged record keeps what is sound and mends the rest', () => {
  const p = cleanProfile({ v: 1, gear: { shaft: 'navy', bands: 'tartan', pattern: 5 }, settings: { vibrate: false, motion: 'sometimes' },
    stats: { croquet: { played: 3, won: 9, wickets: -4 }, bocce: 'lots', streak: 4, best: 1 },
    results: [result(), { game: 'chess', at: 1 }, null, { game: 'bocce' }, result({ game: 'bocce', winners: 'Ann', won: 'yes' })],
    friends: [{ name: '  Coop  ', game: 'bocce', at: 5 }, { name: '', at: 5 }, { name: 'Brad' }, 'Haus', { name: 'x'.repeat(80), game: 'golf', at: 6 }] });
  assert.deepEqual(p.gear, { shaft: 'navy', head: HEADS[0].id, bands: BANDS[0].id, grip: GRIPS[0].id, pattern: PATTERNS[0].id });   // a record from before heads and grips: the stock ones
  assert.deepEqual(p.settings, { vibrate: false, motion: 'auto', count: true });
  assert.deepEqual(p.stats.croquet, { played: 3, won: 3, wickets: 0 });   // never more won than played
  assert.deepEqual(p.stats.bocce, { played: 0, won: 0 });
  assert.equal(p.stats.best, 4);   // never less than the run it is on
  assert.equal(p.results.length, 2);
  assert.deepEqual(p.results[1].winners, []); assert.equal(p.results[1].won, false);
  assert.deepEqual(p.friends, [{ name: 'Coop', game: 'bocce', at: 5 }, { name: 'x'.repeat(24), game: 'croquet', at: 6 }]);
});

test('a result is counted: played, won, wickets, the run of wins, newest first', () => {
  let p = blankProfile();
  p = recordResult(p, result({ at: 1, wickets: 14 }));
  p = recordResult(p, result({ at: 2, game: 'bocce', court: 'The shell court', mode: '1v1', wickets: 99 }));
  p = recordResult(p, result({ at: 3, won: false, winners: ['Blue', 'Red'], wickets: 6 }));
  p = recordResult(p, result({ at: 4, wickets: 200 }));
  assert.deepEqual(p.stats, { croquet: { played: 3, won: 2, wickets: 34 }, bocce: { played: 1, won: 1 }, streak: 1, best: 2 });   // a croquet ball runs 14 wickets at most
  assert.deepEqual(p.results.map(r => r.at), [4, 3, 2, 1]);
  assert.deepEqual(p.results[1], { id: '', at: 3, game: 'croquet', court: 'Coop\'s backyard', mode: 'teams', online: false, winners: ['Blue', 'Red'], won: false });
});

test('recording does not change the profile it was given, and ignores what is not a result', () => {
  const p = blankProfile(), q = recordResult(p, result());
  assert.deepEqual(p, blankProfile()); assert.equal(q.stats.croquet.played, 1);
  for (const junk of [null, {}, { game: 'croquet' }, { game: 'darts', at: 1 }]) assert.deepEqual(recordResult(p, junk), blankProfile());
});

test('an online match heard twice is counted once; a match with no id always counts', () => {
  let p = recordResult(blankProfile(), result({ id: 'ABCDE:croquet:31-80', online: true }));
  p = recordResult(p, result({ id: 'ABCDE:croquet:31-80', online: true, at: 2000 }));
  assert.equal(p.stats.croquet.played, 1); assert.equal(p.results.length, 1);
  p = recordResult(p, result({ id: 'ABCDE:croquet:40-95', online: true }));   // the rematch in the same room
  p = recordResult(p, result()); p = recordResult(p, result());
  assert.equal(p.stats.croquet.played, 4);
});

test('only the last ten results are kept; the totals keep counting', () => {
  let p = blankProfile();
  for (let i = 0; i < 25; i++) p = recordResult(p, result({ at: i, won: i % 5 !== 0 }));
  assert.equal(p.results.length, MAX_RESULTS); assert.equal(MAX_RESULTS, 10);
  assert.equal(p.results[0].at, 24); assert.equal(p.results[9].at, 15);
  assert.equal(p.stats.croquet.played, 25); assert.equal(p.stats.croquet.won, 20);
  assert.equal(p.stats.best, 4); assert.equal(p.stats.streak, 4);
});

test('recent friends: newest first, each name once, twelve at most', () => {
  let p = addFriends(blankProfile(), ['Coop', 'Brad', 'coop', '', null, '   '], 'croquet', 10);
  assert.deepEqual(p.friends, [{ name: 'Coop', game: 'croquet', at: 10 }, { name: 'Brad', game: 'croquet', at: 10 }]);
  p = addFriends(p, ['BRAD'], 'bocce', 20);   // played again: moved to the front with the new game and date
  assert.deepEqual(p.friends, [{ name: 'BRAD', game: 'bocce', at: 20 }, { name: 'Coop', game: 'croquet', at: 10 }]);
  for (let i = 0; i < 20; i++) p = addFriends(p, [`Friend ${i}`], 'croquet', 100 + i);
  assert.equal(p.friends.length, MAX_FRIENDS); assert.equal(MAX_FRIENDS, 12);
  assert.equal(p.friends[0].name, 'Friend 19'); assert.equal(p.friends[11].name, 'Friend 8');
  assert.deepEqual(addFriends(p, [], 'croquet', 1), p); assert.deepEqual(addFriends(p, 'Coop', 'croquet', 1), p);
});

test('gear and settings: a pick on the list is kept, anything else changes nothing', () => {
  let p = setGear(blankProfile(), 'shaft', 'walnut'); p = setGear(p, 'bands', 'brass'); p = setGear(p, 'pattern', 'rings');
  assert.deepEqual(p.gear, { shaft: 'walnut', head: 'chestnut', bands: 'brass', grip: 'black', pattern: 'rings' });
  assert.deepEqual(setGear(p, 'shaft', 'gold-plated').gear, p.gear); assert.deepEqual(setGear(p, 'power', 'max').gear, p.gear);
  assert.deepEqual(malletColors(p), { shaft: '#6b4423', head: '#8a5a2b', bands: '#c9a23a', grip: '#2b2b2e' });
  assert.deepEqual(malletColors(null), { shaft: SHAFTS[0].hex, head: HEADS[0].hex, bands: BANDS[0].hex, grip: GRIPS[0].hex });
  p = setSetting(p, 'vibrate', false); p = setSetting(p, 'motion', 'on');
  assert.deepEqual(p.settings, { vibrate: false, motion: 'on', count: true });
  assert.equal(setSetting(p, 'motion', 'fast').settings.motion, 'on');
  for (const list of [SHAFTS, HEADS, BANDS, GRIPS]) for (const c of list) assert.match(c.hex, /^#[0-9a-f]{6}$/);
});

test('the eight ready-made mallets: each is a shaft, a head and bands off the lists, no two alike, and the first is a new phone\'s', () => {
  assert.equal(MALLETS.length, 8);
  assert.equal(new Set(MALLETS.map(m => `${m.shaft}/${m.head}/${m.bands}`)).size, 8);
  for (const m of MALLETS) { assert.ok(SHAFTS.some(x => x.id === m.shaft) && HEADS.some(x => x.id === m.head) && BANDS.some(x => x.id === m.bands), m.id); assert.match(m.id, /^[a-z-]+$/); }
  assert.equal(malletOf(blankProfile()), MALLETS[0].id); assert.equal(malletOf(null), MALLETS[0].id);
  // the stock mallet's colours are the ones the 3D mallet is built with (MALLET in sims/common/kit.js)
  assert.deepEqual(malletColors(null), { shaft: '#c9a063', head: '#8a5a2b', bands: '#e8e2d2', grip: '#2b2b2e' });
  let p = setGear(blankProfile(), 'grip', 'cork'); p = setMallet(p, 'lake-house');
  assert.deepEqual(p.gear, { shaft: 'navy', head: 'white', bands: 'red', grip: 'cork', pattern: 'plain' });   // the grip is its own pick
  assert.equal(malletOf(p), 'lake-house');
  assert.deepEqual(setMallet(p, 'gold-plated').gear, p.gear);
  assert.equal(malletOf(setGear(p, 'bands', 'green')), '');   // a mix of the player's own is none of the eight
  assert.equal(setGear(p, 'pattern', 'diamonds').gear.pattern, 'diamonds');
});

test('the store: reads, saves under sf.profile, survives a broken record', () => {
  assert.equal(PROFILE_KEY, 'sf.profile');
  const mem = memory({ 'sf.profile': '{not json', 'sf.setup': '{"game":"bocce"}' }), st = profileStore(mem);
  assert.deepEqual(st.get(), blankProfile());
  st.update(p => setGear(p, 'shaft', 'navy')); st.update(p => recordResult(p, result()));
  const saved = JSON.parse(mem.getItem('sf.profile'));
  assert.equal(saved.v, 1); assert.equal(saved.gear.shaft, 'navy'); assert.equal(saved.stats.croquet.played, 1);
  assert.equal(profileStore(mem).get().gear.shaft, 'navy');   // the next time the page is opened
  assert.deepEqual(st.update(() => 'nonsense'), blankProfile());   // an update that returns rubbish cannot break the record
});

test('clearing takes sf.profile off the phone and nothing else', () => {
  const mem = memory({ 'sf.setup': '{"game":"bocce"}', 'sf.seat': '{"code":"ABCDE"}' }), st = profileStore(mem);
  st.update(p => addFriends(recordResult(p, result()), ['Coop'], 'croquet', 1));
  assert.ok(mem.m.has('sf.profile'));
  assert.deepEqual(st.clear(), blankProfile()); assert.deepEqual(st.get(), blankProfile());
  assert.deepEqual([...mem.m.keys()].sort(), ['sf.seat', 'sf.setup']);
});

test('a phone that stores nothing still works while the page is open', () => {
  const no = { getItem() { throw new Error('private'); }, setItem() { throw new Error('private'); }, removeItem() { throw new Error('private'); } };
  for (const storage of [no, null, undefined]) {
    const st = profileStore(storage);
    assert.deepEqual(st.get(), blankProfile());
    assert.equal(st.update(p => setGear(p, 'bands', 'blue')).gear.bands, 'blue'); assert.equal(st.get().gear.bands, 'blue');
    assert.deepEqual(st.clear(), blankProfile());
  }
});
