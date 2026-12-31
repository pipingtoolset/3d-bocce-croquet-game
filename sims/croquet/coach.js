// The first-game guide for croquet: a handful of tips, each shown once on this phone at the moment it is about, on a
// shot this phone's own player is making. It only ever speaks through readouts the game already has (the hint line above
// the buttons and the card that drops in), so it never holds up play, changes nothing about the match and is never sent
// to the room. What has been shown is remembered in the browser's storage; where that is not to be had (a private window,
// the tests under Node) the guide says nothing at all, rather than the same thing every game.

/** Where the guide remembers what it has shown. */
export const COACH_KEY = 'sf.coach.croquet';
/** The moments, in the order a first game usually reaches them. */
export const STEPS = ['aim', 'power', 'wicket', 'hit', 'pass'];
/**
 * What is said at each. via 'hint': the line above the buttons, for as long as that step lasts; it stands in place of the
 * usual hint, or with after: true follows it. via 'pop': a card that drops in for a few seconds, when no button is waiting.
 */
export const TIPS = {
  aim: { via: 'hint', line: 'Your first shot. Drag left or right to line up on the ring on the grass: that is your next wicket. Then tap Set power.' },
  power: { via: 'hint', line: 'Now pull down anywhere on the lawn and let go: the further the pull, the harder the shot. The bar shows how far the ball will roll, in feet and inches.' },
  wicket: { via: 'hint', line: 'Through the wicket: that earned you this one more shot. The ring has moved to your next wicket.' },
  hit: { via: 'hint', after: true, line: 'Pick one of four: send their ball away, foot on or no foot (that is your shot), or set up a mallet head away or play it here and take one shot. Each other ball earns this once a turn.' },
  pass: { via: 'pop', icon: '\u{1F501}', title: 'Turn over', line: 'Everyone plays in colour order, then it is you again. Run the wickets out to the far stake and back to the home stake.', seconds: 5 },
};

/** Nothing shown yet. */
export const freshMemo = () => ({ seen: [], off: false });
/** What storage holds, as a memo: anything that is not one (nothing stored, an older shape, nonsense) is a fresh start. */
export function readMemo(text) {
  let o = null; try { o = JSON.parse(text); } catch { o = null; }
  if (!o || typeof o !== 'object' || !Array.isArray(o.seen)) return freshMemo();
  const seen = STEPS.filter(k => o.seen.includes(k));
  return { seen, off: o.off === true || seen.length === STEPS.length };
}
/**
 * The heart of it, with nothing but its arguments: at this moment, given what has been shown, is there a tip?
 * moments: one or more, the first not yet shown wins. mine: the shot is this phone's own player's (never a bot's, never
 * one being replayed from another phone). Returns { memo, tip, moment }: the memo as it should now be remembered, and the
 * tip to show (null: say nothing; the memo is then the one given). The guide is off for good once every tip has been shown.
 */
export function nextTip(memo, moments, mine = true) {
  const none = { memo, tip: null, moment: null };
  if (!memo || memo.off || !mine) return none;
  const moment = [].concat(moments).find(k => STEPS.includes(k) && !memo.seen.includes(k));
  if (!moment) return none;
  const seen = STEPS.filter(k => k === moment || memo.seen.includes(k));
  return { memo: { seen, off: seen.length === STEPS.length }, tip: TIPS[moment], moment };
}
/** The guide skipped: nothing more is shown. */
export const skipped = memo => ({ seen: memo ? memo.seen.slice() : [], off: true });

/** This browser's own storage, or null where there is none to be had. */
export function browserStorage() {
  try { return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null; } catch { return null; }
}
/** Settings: stop the guide on this phone. True if that could be remembered. */
export function skipCoach(storage = browserStorage()) {
  try { storage.setItem(COACH_KEY, JSON.stringify(skipped(readMemo(storage.getItem(COACH_KEY))))); return true; } catch { return false; }
}
/** Settings: show the guide again from the start in the next croquet match. True if that could be remembered. */
export function resetCoach(storage = browserStorage()) {
  try { storage.removeItem(COACH_KEY); return true; } catch { return false; }
}
/** Settings: is there still something the guide would show on this phone? */
export function coachOn(storage = browserStorage()) {
  try { return !readMemo(storage.getItem(COACH_KEY)).off; } catch { return false; }
}

/**
 * The guide as the game uses it. hud: the game's readouts (only hint and pop are used). storage: where to remember
 * (default: this browser's; null: no guide). A tip is written down as shown before it is shown, so one that cannot be
 * remembered is never shown and cannot come back every game.
 */
export function createCoach({ hud, storage = browserStorage() }) {
  let memo = null;
  try { memo = storage ? readMemo(storage.getItem(COACH_KEY)) : null; } catch { memo = null; }
  const keep = next => { try { storage.setItem(COACH_KEY, JSON.stringify(next)); memo = next; return true; } catch { memo = null; return false; } };
  const take = (moments, mine, via) => {
    const r = nextTip(memo, [].concat(moments).filter(k => TIPS[k] && TIPS[k].via === via), mine);
    return r.tip && keep(r.memo) ? r.tip : null;
  };
  return {
    /** Is there still a tip to come? */
    get on() { return !!memo && !memo.off; },
    get seen() { return memo ? memo.seen.slice() : []; },
    /** The hint line for a step: the first of these tips not yet shown, or the usual hint. Returns the tip's moment shown, if one was. */
    hint(moments, usual = '', mine = true) {
      const tip = take(moments, mine, 'hint');
      hud.hint(!tip ? usual : tip.after && usual ? `${usual} ${tip.line}` : tip.line);
      return !!tip;
    },
    /** A card for a moment with no button waiting. Nothing at all if that tip has been shown. */
    pop(moments, mine = true) {
      const tip = take(moments, mine, 'pop');
      if (tip) hud.pop({ icon: tip.icon, title: tip.title, line: tip.line, seconds: tip.seconds });
      return !!tip;
    },
    /** Stop for good on this phone. */
    skip() { if (memo) keep(skipped(memo)); },
  };
}
