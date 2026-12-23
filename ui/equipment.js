// Equipment: your mallet (one of eight ready made, or your own mix of shaft, head, bands and grip) and the pattern on your bocce ball. Looks only. Every mallet hits the same,
// and the croquet balls keep the colours of the turn order. The picks are saved in this phone's profile (lib/profile.js).
import { el } from './dom.js';
import { heading, card, choices, iconLine, picture } from './screens.js';
import { SHAFTS, HEADS, BANDS, GRIPS, PATTERNS, MALLETS, setGear, setMallet, malletOf } from '../lib/profile.js';
import { COLORS } from '../sims/croquet/course.js';
import { GAMES_ON } from '../lib/edition.js';

/** The mallet as picked, drawn flat: the shaft, the head, the two bands on it and the grip take the colours. */
function malletPicture(shaft, head, bands, grip) {
  const f = el('figure', 's-mallet'); f.setAttribute('role', 'img'); f.setAttribute('aria-label', `Your mallet: ${shaft.name.toLowerCase()} shaft, ${head.name.toLowerCase()} head, ${bands.name.toLowerCase()} bands, ${grip.name.toLowerCase()} grip`);
  f.innerHTML = `<svg viewBox="0 0 260 84" focusable="false" aria-hidden="true">
    <rect x="62" y="37" width="186" height="10" rx="5" fill="${shaft.hex}" stroke="#17321f" stroke-width="2"/>
    <rect x="196" y="35" width="54" height="14" rx="7" fill="${grip.hex}" stroke="#17321f" stroke-width="1.5"/>
    <rect x="22" y="8" width="40" height="68" rx="9" fill="${head.hex}" stroke="#17321f" stroke-width="2"/>
    <rect x="23" y="16" width="38" height="9" fill="${bands.hex}" stroke="#17321f" stroke-width="1.5"/>
    <rect x="23" y="59" width="38" height="9" fill="${bands.hex}" stroke="#17321f" stroke-width="1.5"/></svg>`;
  return f;
}
/** One of Matthew's item pictures (art/gear/<name>.webp), filling its button. w, h: the picture's own size. */
function gearPicture(name, w, h) {
  const im = /** @type {HTMLImageElement} */ (el('img', 's-gear')); im.src = `art/gear/${name}.webp`; im.alt = ''; im.width = w; im.height = h; im.loading = 'lazy'; im.decoding = 'async';
  return im;
}
const swatch = c => { const s = el('span', 's-swatch'); s.style.background = c.hex; return s; };

export function equipmentScreen(view, ctx) {
  const p = ctx.profile.get(), g = p.gear, of = (list, id) => list.find(x => x.id === id);
  const shaft = of(SHAFTS, g.shaft), head = of(HEADS, g.head), bands = of(BANDS, g.bands), grip = of(GRIPS, g.grip), pattern = of(PATTERNS, g.pattern), made = of(MALLETS, malletOf(p));
  const save = fn => { ctx.profile.update(fn); ctx.applyProfile(); ctx.shell.repaint(); };
  const pick = (slot, id) => save(x => setGear(x, slot, id));
  heading(view, 'Equipment', 'Every mallet hits the same.');

  const m = card('Your mallet'); m.prepend(picture('equipment'));
  m.append(malletPicture(shaft, head, bands, grip));
  m.append(el('h3', 's-label', `Mallet: ${made ? made.name : 'Your own mix'}`), choices('Mallet', MALLETS, made ? made.id : '', id => save(x => setMallet(x, id)), { cls: 's-tiles s-four', face: x => gearPicture(`mallet-${x.id}`, 300, 300) }));
  m.append(el('h3', 's-label', `Grip: ${grip.name}`), choices('Grip', GRIPS, g.grip, id => pick('grip', id), { cls: 's-tiles s-six', face: x => gearPicture(`grip-${x.id}`, 120, 360) }));
  m.append(iconLine('check', 'Looks only. Every mallet hits the same: a match is won on the lawn.'));
  m.append(el('p', 'm-muted', 'You see it in the yard here and in your hands in a croquet match on this phone. Your friends see their own colours on their phones.'));

  const mix = card('Mix your own');
  mix.append(el('h3', 's-label', `Shaft: ${shaft.name}`), choices('Shaft colour', SHAFTS, g.shaft, id => pick('shaft', id), { cls: 's-swatches', face: swatch }));
  mix.append(el('h3', 's-label', `Head: ${head.name}`), choices('Head colour', HEADS, g.head, id => pick('head', id), { cls: 's-swatches', face: swatch }));
  mix.append(el('h3', 's-label', `Bands: ${bands.name}`), choices('Band colour', BANDS, g.bands, id => pick('bands', id), { cls: 's-swatches', face: swatch }));

  const b = card('Your bocce ball');
  b.append(el('h3', 's-label', `Pattern: ${pattern.name}`), choices('Bocce ball pattern', PATTERNS, g.pattern, id => pick('pattern', id), { cls: 's-tiles s-three', face: x => gearPicture(`bocce-${x.id}`, 300, 200) }));
  b.append(el('p', 'm-muted', 'Your side\'s balls wear it on the court, in your team\'s colour, on this phone. Your friends see their own pick on their phones.'));

  const c = card('Croquet balls');
  const row = el('div', 's-order'); row.setAttribute('role', 'img'); row.setAttribute('aria-label', `The colours in turn order: ${COLORS.map(x => x.name).join(', ')}`);
  for (const x of COLORS) { const d = el('span', 'dot'); d.style.background = x.hex; row.append(d); }
  c.append(row, el('p', 'm-muted', `A croquet ball's colour is its place in the turn order (${COLORS.map(x => x.name).join(', ')}), so it is not yours to pick.`));
  view.append(...(GAMES_ON.includes('bocce') ? [m, mix, b, c] : [m, mix, c]));   // the phone app has no bocce yet (lib/edition.js)
}
