// What the turn banner says in bocce. Two facts that are easy to mix up are kept apart: who throws next (against who threw
// last), and which side holds the point. Pure: it reads the match state (rules.js) and returns words.
import { TEAMS } from './summary.js';
import { ballsLeft } from './rules.js';

/** The tag that tells players apart when they share a name: the side, and the place in it for team-mates. */
export const seatTag = (seat, mode) => `${TEAMS[seat % 2].name}${mode === 4 ? ` ${Math.floor(seat / 2) + 1}` : ''}`;

/** Who threw the last ball of this frame, or null before the first one. */
export const lastShooter = m => (m.balls.length ? m.balls[m.balls.length - 1].player : null);

/**
 * { act, left, point }: what the next thrower does, the balls their side has left, and who holds the point.
 *   act: "Throw the pallino" | "First ball" | "Throw again" (the same player) | "Pass to Red" | "Pass to team-mate"
 * shared: everyone is on this phone, so it changes hands. On separate phones there is nothing to pass: "Red throws".
 * taken: the phone has been passed and the next thrower took it (the handoff's Ready): it is simply their throw now.
 */
export function turnWords(m, shared = true, taken = false) {
  const t = m.turn; if (!t) return { act: '', left: '', point: '' };
  if (m.phase === 'pallino') return { act: 'Throw the pallino', left: '', point: '' };
  const last = lastShooter(m), n = ballsLeft(m, t.team), side = TEAMS[t.team].name;
  const act = last === null ? 'First ball' : last === t.player ? 'Throw again'
    : !shared ? `${side} throws` : m.players[last].team === t.team ? 'Pass to team-mate' : `Pass to ${side}`;
  return { act: taken && act.startsWith('Pass') ? 'Your throw' : act, left: `${n} ball${n === 1 ? '' : 's'} left`, point: last === null ? '' : m.inTeam === null ? 'Level' : `${TEAMS[m.inTeam].name} has the point` };
}
/** The banner's line under the player's name. */
export const turnLine = (m, shared = true, taken = false) => { const w = turnWords(m, shared, taken); return [w.act, w.left, w.point].filter(Boolean).join(' · '); };
