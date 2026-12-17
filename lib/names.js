// Telling players apart by text. Two friends may both be called Sam, or leave the name blank and type "Player 1": every
// line the game writes (whose turn, who won, how far a ball lies) has to say which of them it means. The seat is who a
// player is; the name is only how they are shown, so names may repeat and the shown name carries the ball's colour.

/** Names that read the same to a person: case, outer spaces, repeated spaces and look-alike character forms do not count. */
export const sameName = (a, b) => fold(a) === fold(b);
const fold = n => String(n ?? '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * The names to show, one for each seat. A name nobody else has is left alone. Every player who shares one gets their tag:
 * "Sam (Red)" and "Sam (Green)". names: what the players are called (already filled in when blank). tags: a word for each
 * seat that no other seat has (the ball's colour; "Red 1" and "Red 2" for bocce team-mates).
 * A bot keeps " (bot)" at the very end: "Polo (Blue) (bot)".
 */
export function shownNames(names, tags) {
  const clean = names.map(n => String(n ?? '').trim().replace(/\s+/g, ' ')), out = clean.slice();
  const shared = (list, i) => list.some((n, k) => k !== i && sameName(n, list[i]));
  const tagged = (n, tag) => { const bot = n.endsWith(' (bot)'); return `${bot ? n.slice(0, -6) : n} (${tag})${bot ? ' (bot)' : ''}`; };
  clean.forEach((n, i) => { if (shared(clean, i)) out[i] = tagged(n, tags[i]); });
  // someone may have typed a name that already looks like a tagged one ("Sam (Red)"): tag whatever still reads the same
  for (let round = 0; round < names.length && out.some((_, i) => shared(out, i)); round++) {
    const now = out.slice(); now.forEach((n, i) => { if (shared(now, i)) out[i] = tagged(n, round ? `${tags[i]}, seat ${i + 1}` : tags[i]); });
  }
  return out;
}

/** A shown name in two parts, so a narrow label can shorten the name and still show the tag: ["Christopher", "(Red)"]. */
export function nameParts(name) {
  const m = /^(.+?)((?: \([^()]*\))+)$/.exec(String(name ?? ''));
  return m ? [m[1], m[2].trim()] : [String(name ?? ''), ''];
}
