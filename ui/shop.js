// Shop: there is nothing to buy. It says what is coming (the Clubhouse), what stays free, and points at the colours
// that are already free in Equipment. No prices, no coins, no timers, and nothing here that looks like it can be bought.
import { el } from './dom.js';
import { heading, card, iconBtn, iconLine, picture } from './screens.js';
import { SHAFTS, BANDS, PATTERNS } from '../lib/profile.js';
import { GAMES_ON } from '../lib/edition.js';

export function shopScreen(view, ctx) {
  heading(view, 'Shop', 'Nothing is for sale today.');

  const club = card('', 's-soon'); club.append(picture('clubhouse'), el('h2', null, 'The Clubhouse'));
  club.append(el('p', 's-tag', 'Coming later'));
  club.append(el('p', null, 'Extra courts, and more colours for your mallet and ball.'));
  club.append(el('p', 'm-muted', 'It is not open yet, so there is nothing to buy here.'));

  const free = card('Free, and staying free');
  free.append(iconLine('check', 'Friends you invite always play free.'));
  free.append(iconLine('check', 'Every mallet hits the same. Nothing here will ever change how a ball rolls.'));

  const gear = card('Free in Equipment now');
  gear.append(el('p', null, `${SHAFTS.length} shaft colours and ${BANDS.length} band colours for your mallet${GAMES_ON.includes('bocce') ? `, and ${PATTERNS.length} bocce ball patterns` : ''}.`));
  gear.append(iconBtn('m-btn m-btn-blue', 'equipment', 'Open Equipment', () => ctx.shell.show('equipment')));
  view.append(club, free, gear);
}
