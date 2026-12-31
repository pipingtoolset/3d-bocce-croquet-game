// Settings: only the ones that do something. Who you are, vibration on your turn, reduced motion, how to play both
// games, the licences, the credits and the version, and clearing what this phone has saved (lib/profile.js).
import { el, btn } from './dom.js';
import { heading, card, iconBtn, choices } from './screens.js';
import { setSetting } from '../lib/profile.js';
import { GAMES_ON } from '../lib/edition.js';
import { BRAND } from '../lib/brand.js';

const HOW = {
  croquet: ['Run the nine wickets in order, out to the far stake and back to the home stake: 14 wickets in all.',
    'Aim first, then set the power: pull down and let go. Lean the pull to one side and the ball curls the other way.',
    'A wicket or the far stake gives you one more shot. After the far stake your ball is set just to its left for the shot home.',
    'Hit another ball and you pick one of four: send it with your foot on your ball, send it with no foot, set up a mallet head away, or play it here. Each ball once a turn.',
    'In Coop\'s backyard a ball off the lawn ends your turn, unless it had hit a ball first or the shot was a send. At the beach club it banks off the curb.',
    'Teams: the order the balls hit the far stake sets the partners. Race: first home wins, and four players play doubles.'],
  bocce: ['Roll your balls closer to the yellow pallino than the other side. First to 11.',
    'Pull down to swing the ball back, slide sideways to steer, and let go to throw.',
    'Hold your finger still once the power is set to loft the ball: it flies further and rolls less.',
    'The side that is not closest keeps throwing until it is, or runs out of balls.',
    'When all eight balls are down, the closest side scores a point for each ball inside the other side\'s best.',
    'A ball that clears the boards is out of play.'],
};
/** An on/off setting: a switch with its label and a line saying what it does. */
function toggle(label, note, on, onChange) {
  const b = btn('s-switch', null, () => onChange(!on)); b.setAttribute('role', 'switch'); b.setAttribute('aria-checked', String(on));
  const words = el('span', 's-switch-words'); words.append(el('b', null, label), el('small', null, note));
  b.append(words, el('i', 's-knob')); return b;
}

export function settingsScreen(view, ctx) {
  const p = ctx.me(), st = ctx.profile.get().settings;
  const set = (key, value) => { ctx.profile.update(x => setSetting(x, key, value)); ctx.applyProfile(); ctx.shell.repaint(); };
  heading(view, 'Settings');

  const you = card('You');
  you.append(el('p', null, p.name ? `Playing as ${p.name}.` : 'You have not picked a name yet.'));
  you.append(iconBtn('m-btn m-btn-white', 'edit', 'Change your name and player', ctx.editProfile));

  const phone = card('This phone');
  const canBuzz = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
  phone.append(toggle('Vibrate on your turn', canBuzz ? 'A short buzz when it is your turn in an online match and you have looked away.' : 'This phone\'s browser does not let a web page vibrate (iPhones do not), so this does nothing here.',
    st.vibrate, v => { set('vibrate', v); if (v && canBuzz) { try { navigator.vibrate(120); } catch { /* not allowed */ } } }));
  phone.append(el('h3', 's-label', 'Motion'));
  phone.append(choices('Motion', [{ id: 'auto', name: 'Follow this phone' }, { id: 'on', name: 'Reduce motion' }], st.motion, v => set('motion', v), { cls: 'seg s-seg' }));
  phone.append(el('p', 'm-muted', 'Reduce motion stops your player swaying in the yard and the menus and cards sliding in. Follow this phone does the same when the phone itself asks for it.'));

  phone.append(toggle('Count this phone', 'Helps us see how many people play: once a day this phone says it opened the game, and that it played, with a random number and no name. Off sends nothing.', st.count, v => set('count', v)));

  const how = card('How to play');
  for (const id of GAMES_ON) {
    const d = el('details', 's-how'), ul = el('ul'); d.append(el('summary', null, id === 'croquet' ? 'Croquet' : 'Bocce'));
    for (const line of HOW[id]) ul.append(el('li', null, line));
    d.append(ul); how.append(d);
  }
  how.append(el('p', 'm-muted', 'In a match, the menu button at the top right has the full guide for the court you are on.'));

  const about = card('About');
  about.append(el('p', null, BRAND.name), el('p', 'm-muted', ctx.credits), el('p', 'm-muted', `Version ${ctx.version}`));
  const lic = /** @type {HTMLAnchorElement} */ (el('a', 's-link', 'Licences')); lic.href = 'licenses.html'; about.append(lic);

  const data = card('Saved on this phone');
  data.append(el('p', 'm-muted', 'Your record, the friends you played with, your equipment and these settings are kept on this phone only. Clearing them also throws away the random number this phone is counted by.'));
  const clear = iconBtn('m-btn m-btn-white s-danger', 'trash', 'Clear saved data', () => {
    if (!confirm('Clear your record, recent friends, equipment and settings from this phone? This cannot be undone. Your name, your player and any room you are in are kept.')) return;
    ctx.profile.clear(); ctx.forgetCount(); ctx.applyProfile(); ctx.shell.repaint();
  });
  data.append(clear);
  view.append(you, phone, how, about, data);
}
