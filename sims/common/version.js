// The version of the croquet rules a phone plays by. A croquet move carries the whole state of the match, and that state
// changes shape when the rules do, so the room function turns away a phone that is on another version (its page is stale)
// and a phone will not carry on a match that was started on an older one.
// 1: before versions (a room with no version). 2: Teams, bots and the four choices after a hit, never released on its own.
// 3: those joined with doubles, the round count and the lost turn.
// 4: side spin on a shot (s), USCA alignment (a wicket counts once clear through: begun; one bonus shot at most; a ball
//    off the lawn ends the turn; nothing for a hit before wicket 1), and no spectators (no mood on a shot).
// 5: one hit a turn, whichever ball (a second hit earns nothing).
// 6: each ball once a turn again (a second ball earns the choice; a ball already hit that turn earns nothing), and a ball
//    that hits the far stake is set down beside it (atStake).
export const CROQUET_VERSION = 6;

/** The version of the app, shown in Settings. Keep it in step with package.json (test/version.test.js checks). */
export const APP_VERSION = '2.2.0';
