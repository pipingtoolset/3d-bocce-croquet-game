// Leaders: your own record, kept on this phone (lib/profile.js). Matches finished and won in each game, the wickets
// your ball ran, your best run of wins and the last ten results. It is not a world ranking and it says so: there are
// no other players' numbers here, because nobody's are known.
import { el } from './dom.js';
import { heading, card, iconBtn, dateOf, GAME_NAMES, picture } from './screens.js';
import { GAMES_ON } from '../lib/edition.js';

const MODES = { teams: 'Teams', race: 'Race', doubles: 'Doubles', '1v1': '1 v 1', '2v2': '2 v 2' };
/** "Ann won", "Blue and Black won". */
function whoWon(names) {
  if (!names.length) return 'Match finished';
  return `${names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`} won`;
}
function stat(value, label) { const d = el('div', 's-stat'); d.append(el('b', null, String(value)), el('span', null, label)); return d; }

export function leadersScreen(view, ctx) {
  const p = ctx.profile.get(), s = p.stats, played = s.croquet.played + s.bocce.played;
  heading(view, 'Leaders', 'Your record on this phone');

  if (!played) {
    const c = card(''); c.append(picture('empty-record'), el('h2', null, 'No matches yet'));
    c.append(el('p', null, 'Play a match and it shows up here.'));
    c.append(iconBtn('m-btn m-btn-green', 'play', 'Play', () => ctx.shell.show('play')), iconBtn('m-btn m-btn-white', 'bot', 'Croquet practice against bots', ctx.practice));
    view.append(c);
  } else {
    const rec = card('Your record');
    for (const id of GAMES_ON) {
      const g = s[id], box = el('div', 's-game'), row = el('div', 's-stats');
      row.append(stat(g.played, 'played'), stat(g.won, 'won'));
      if (id === 'croquet') row.append(stat(s.croquet.wickets, s.croquet.wickets === 1 ? 'wicket run' : 'wickets run'));
      box.append(el('h3', 's-label', GAME_NAMES[id]), row); rec.append(box);
    }
    rec.append(el('p', 's-streak', `Best run of wins: ${s.best}. ${s.streak > 1 ? `You have won your last ${s.streak}.` : s.streak === 1 ? 'You won your last match.' : ''}`.trim()));
    rec.append(el('p', 'm-muted', 'A match counts once it is finished. On a shared phone the record is the first player\'s.'));
    view.append(rec);

    const last = card(p.results.length === 1 ? 'Last match' : `Last ${p.results.length} matches`), list = el('ol', 's-results');
    for (const r of p.results) {
      const li = el('li', 's-result'), main = el('div', 's-result-main');
      main.append(el('b', null, whoWon(r.winners)), el('span', null, [dateOf(r.at), `${GAME_NAMES[r.game]}${MODES[r.mode] ? ` ${MODES[r.mode]}` : ''}`, r.court, r.online ? 'online' : ''].filter(Boolean).join(' · ')));
      li.append(main, el('span', r.won ? 's-pill s-won' : 's-pill', r.won ? 'You won' : 'You lost'));
      list.append(li);
    }
    last.append(list); view.append(last);
  }
  const note = card('', 's-flat');
  note.append(el('p', 'm-muted', 'This is your own record against your friends, kept on this phone. Practice against bots alone is not counted. It is not a world ranking, and it does not follow you to another phone.'));
  view.append(note);
}
