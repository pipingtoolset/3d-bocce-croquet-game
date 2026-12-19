// Equipment: the colours of your mallet and the pattern on your bocce ball. Looks only. Every mallet hits the same,
// and the croquet balls keep the colours of the turn order. The picks are saved in this phone's profile (lib/profile.js).
import { el } from './dom.js';
import { heading, card, choices, iconLine, picture } from './screens.js';
import { SHAFTS, BANDS, PATTERNS, setGear } from '../lib/profile.js';
import { COLORS } from '../sims/croquet/course.js';
import { GAMES_ON } from '../lib/edition.js';

/** The mallet as picked, drawn flat: the shaft and the two bands on the head take the colours. */
function malletPicture(shaft, bands) {
  const f = el('figure', 's-mallet'); f.setAttribute('role', 'img'); f.setAttribute('aria-label', `Your mallet: ${shaft.name.toLowerCase()} shaft, ${bands.name.toLowerCase()} bands`);
  f.innerHTML = `<svg viewBox="0 0 260 84" focusable="false" aria-hidden="true">
    <rect x="62" y="37" width="186" height="10" rx="5" fill="${shaft.hex}" stroke="#17321f" stroke-width="2"/>
    <rect x="196" y="35" width="54" height="14" rx="7" fill="#2b2b2e"/>
    <rect x="22" y="8" width="40" height="68" rx="9" fill="#8a5a2b" stroke="#17321f" stroke-width="2"/>
    <rect x="23" y="16" width="38" height="9" fill="${bands.hex}" stroke="#17321f" stroke-width="1.5"/>
    <rect x="23" y="59" width="38" height="9" fill="${bands.hex}" stroke="#17321f" stroke-width="1.5"/></svg>`;
  return f;
}
/** A bocce ball with a pattern on it, drawn flat. color: the ball's own (a team's colour on the court). */
function ballPicture(pattern, color = '#d8261c') {
  const marks = {
    plain: '',
    stripe: '<path d="M4.6 20h30.8" stroke-width="5"/>',
    rings: '<path d="M6.5 13c8.5 3.6 18.5 3.6 27 0M6.5 27c8.5-3.6 18.5-3.6 27 0" stroke-width="2.6"/>',
    cross: '<path d="M9 9l22 22M31 9 9 31" stroke-width="2.6"/>',
    dots: '<g fill="#fff" stroke="none"><circle cx="20" cy="11" r="2.4"/><circle cx="11.5" cy="20" r="2.4"/><circle cx="28.5" cy="20" r="2.4"/><circle cx="20" cy="29" r="2.4"/><circle cx="20" cy="20" r="2.4"/></g>',
  };
  const s = el('span', 's-ball'); s.setAttribute('aria-hidden', 'true');
  s.innerHTML = `<svg viewBox="0 0 40 40" focusable="false"><circle cx="20" cy="20" r="16" fill="${color}" stroke="#17321f" stroke-width="2"/><g fill="none" stroke="#fff" stroke-linecap="round">${marks[pattern] || ''}</g><path d="M11 12.5a11.5 11.5 0 0 1 7-4.3" fill="none" stroke="rgba(255,255,255,.55)" stroke-width="2.4" stroke-linecap="round"/></svg>`;
  return s;
}
const swatch = c => { const s = el('span', 's-swatch'); s.style.background = c.hex; return s; };

export function equipmentScreen(view, ctx) {
  const g = ctx.profile.get().gear, shaft = SHAFTS.find(x => x.id === g.shaft), bands = BANDS.find(x => x.id === g.bands), pattern = PATTERNS.find(x => x.id === g.pattern);
  const pick = (slot, id) => { ctx.profile.update(p => setGear(p, slot, id)); ctx.applyProfile(); ctx.shell.repaint(); };
  heading(view, 'Equipment', 'Every mallet hits the same.');

  const m = card('Your mallet'); m.prepend(picture('equipment'));
  m.append(malletPicture(shaft, bands));
  m.append(el('h3', 's-label', `Shaft: ${shaft.name}`), choices('Shaft colour', SHAFTS, g.shaft, id => pick('shaft', id), { cls: 's-swatches', face: swatch }));
  m.append(el('h3', 's-label', `Bands: ${bands.name}`), choices('Band colour', BANDS, g.bands, id => pick('bands', id), { cls: 's-swatches', face: swatch }));
  m.append(iconLine('check', 'Looks only. Every mallet hits the same: a match is won on the lawn.'));
  m.append(el('p', 'm-muted', 'You see it in the yard here and in your hands in a croquet match on this phone. Your friends see their own colours on their phones.'));

  const b = card('Your bocce ball');
  b.append(el('h3', 's-label', `Pattern: ${pattern.name}`), choices('Bocce ball pattern', PATTERNS, g.pattern, id => pick('pattern', id), { cls: 's-swatches', face: p => ballPicture(p.id) }));
  b.append(el('p', 'm-muted', 'Your side\'s balls wear it on the court, in your team\'s colour, on this phone. Your friends see their own pick on their phones.'));

  const c = card('Croquet balls');
  const row = el('div', 's-order'); row.setAttribute('role', 'img'); row.setAttribute('aria-label', `The colours in turn order: ${COLORS.map(x => x.name).join(', ')}`);
  for (const x of COLORS) { const d = el('span', 'dot'); d.style.background = x.hex; row.append(d); }
  c.append(row, el('p', 'm-muted', `A croquet ball's colour is its place in the turn order (${COLORS.map(x => x.name).join(', ')}), so it is not yours to pick.`));
  view.append(...(GAMES_ON.includes('bocce') ? [m, b, c] : [m, c]));   // the phone app has no bocce yet (lib/edition.js)
}
