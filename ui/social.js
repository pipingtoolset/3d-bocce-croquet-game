// Social: the tools for playing with friends that work today. Start a game and invite, join with a code, and the
// names of the people you played online lately (kept on this phone, lib/profile.js). No online status, no gifts, no
// clubs, no strangers: the game does not know any of that, so it does not pretend to.
import { el } from './dom.js';
import { heading, card, iconBtn, dateOf, GAME_NAMES, picture } from './screens.js';

export function socialScreen(view, ctx) {
  const friends = ctx.profile.get().friends;
  heading(view, 'Social', 'Play with friends, each on your own phone.');

  const c = card(''); c.append(picture('invite'), el('h2', null, 'Invite friends'));
  c.append(el('p', null, 'Start a game and text the link. They tap it, pick a player and they are in.'));
  c.append(iconBtn('m-btn m-btn-green', 'share', 'Start a game and invite', ctx.playFriends), iconBtn('m-btn m-btn-white', 'join', 'Join with a code', ctx.joinWithCode));

  const r = card('Played with lately');
  if (!friends.length) r.append(el('p', 'm-muted', 'The friends you play online show up here, by the name they picked.'));
  else {
    const list = el('ul', 's-friends');
    for (const f of friends) {
      const li = el('li', 's-friend'), mark = el('span', 's-initial', f.name.slice(0, 1).toUpperCase()); mark.setAttribute('aria-hidden', 'true');
      const who = el('div', 's-result-main'); who.append(el('b', null, f.name), el('span', null, `${GAME_NAMES[f.game]} · ${dateOf(f.at)}`));
      li.append(mark, who); list.append(li);
    }
    r.append(list, el('p', 'm-muted', 'A list of names on this phone, nothing more. To play them again, start a game and text them the link.'));
  }

  const how = card('How playing with friends works'), ol = el('ol', 's-steps');
  for (const line of ['Everyone plays from their own phone, wherever they are.', 'Start a game, then text the invite link or read out the five-character room code.',
    'Take your turns when you can. You see each shot as it was played.', 'A match waits two weeks for the next shot, so nobody has to hurry. An invite nobody starts closes after 3 days.']) ol.append(el('li', null, line));
  how.append(ol);
  view.append(c, r, how);
}
