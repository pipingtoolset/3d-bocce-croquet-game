// The phone's side of the counting (lib/tally.js says what is kept): at most one "opened" and one "played" a day, sent
// with a random number this phone made for itself. No name, no cookie, no other company. A phone that asks not to be
// tracked, has the Settings switch off, or stores nothing (private mode) sends nothing. A count that fails is let go.
import { KINDS, dayOf, isPhone } from './tally.js';

export const COUNT_KEY = 'sf.count';

/**
 * storage: localStorage or a stand-in. allowed(): whether the player lets this phone be counted. nav: the browser's navigator.
 * Returns { hit(kind), forget() }: forget() throws this phone's number away.
 */
export function counter({ storage, allowed = () => true, nav = globalThis.navigator, send = (url, o) => fetch(url, o), now = Date.now, newId = () => crypto.randomUUID() }) {
  const read = () => { try { return JSON.parse(storage.getItem(COUNT_KEY)) || {}; } catch { return {}; } };
  const write = v => { try { storage.setItem(COUNT_KEY, JSON.stringify(v)); return true; } catch { return false; } };
  const going = new Set();
  return {
    async hit(kind) {
      try {
        if (!KINDS.includes(kind) || !allowed() || (nav && (nav.globalPrivacyControl || nav.doNotTrack === '1' || nav.webdriver))) return false;
        const day = dayOf(now()), mark = `${kind}/${day}`, rec = read();
        if (rec[kind] === day || going.has(mark)) return false;
        const id = isPhone(rec.id) ? rec.id : newId();
        if (id !== rec.id && !write({ id })) return false;   // a number that cannot be kept would make every visit a new player
        going.add(mark);
        try {
          const r = await send('/api/count', { method: 'POST', body: JSON.stringify({ kind, id }), keepalive: true });
          const after = read();
          if (r.ok && after.id === id) write({ ...after, [kind]: day });
          return r.ok;
        } finally { going.delete(mark); }
      } catch { return false; }
    },
    forget() { try { storage.removeItem(COUNT_KEY); } catch { /* private mode */ } },
  };
}
