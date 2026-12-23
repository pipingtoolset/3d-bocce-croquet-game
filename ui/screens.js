// The screens behind the tabs other than Play: the list of them, and the parts they share. Each screen is a function
// (view, ctx) that draws into the emptied view; it is called again whenever something on it changes.
// ctx (from app.js): { shell, me(): {name, look}, credits, version, editProfile(), playFriends(), joinWithCode(), practice(),
//   profile: the store of lib/profile.js ({ get(), update(fn), clear() }), applyProfile(): put a changed profile to work }.
//
// The rule for all of them: friends first, and honest. No coins or gems, no loot or timers, nothing to buy, no strangers,
// no made-up players or numbers, and nothing that changes how a ball rolls. What is shown is saved on this phone only.
import { el, btn, icon, radio } from './dom.js';
import { shopScreen } from './shop.js';
import { equipmentScreen } from './equipment.js';
import { leadersScreen } from './leaders.js';
import { socialScreen } from './social.js';
import { settingsScreen } from './settings.js';

export const GAME_NAMES = { croquet: 'Croquet', bocce: 'Bocce' };

/** A screen's heading: the ribbon across the top of every screen. */
export function heading(view, title, sub) {
  const h = el('header', 'm-head'); h.append(el('h1', null, title)); if (sub) h.append(el('p', null, sub)); view.append(h); return h;
}
/** A white card with an optional title. */
export function card(title, cls = '') {
  const c = el('section', `m-card ${cls}`.trim()); if (title) c.append(el('h2', null, title)); return c;
}
/** A picture across the top of a card (art/screens): decorative, so it says nothing to a screen reader. 3:2, loaded lazily. */
export function picture(name) {
  const im = /** @type {HTMLImageElement} */ (el('img', 's-pic')); im.src = `art/screens/${name}.webp`; im.alt = ''; im.width = 720; im.height = 480; im.loading = 'lazy'; im.decoding = 'async';
  return im;
}
/** A button with a drawn icon in front of its words. */
export function iconBtn(cls, name, text, onClick) { const b = btn(cls, null, onClick); b.append(icon(name), el('span', null, text)); return b; }
/** A line with a drawn icon in front of it (not a button). */
export function iconLine(name, text, cls = '') { const p = el('p', `s-line ${cls}`.trim()); p.append(icon(name), el('span', null, text)); return p; }
/**
 * A set of choices where one is picked: a radiogroup of buttons. items: [{ id, name }], value: the id picked,
 * onPick(id), face(item): what a button shows (default: its name). One stop for the Tab key; the arrows move the pick.
 */
export function choices(label, items, value, onPick, { cls = 'seg', face = null } = {}) {
  const box = el('div', cls); box.setAttribute('role', 'radiogroup'); box.setAttribute('aria-label', label);
  for (const it of items) {
    const b = radio(btn(null, face ? null : it.name, () => onPick(it.id)), it.id === value);
    b.tabIndex = it.id === value || (it === items[0] && !items.some(x => x.id === value)) ? 0 : -1;   // nothing picked (a mix of the player's own): the first still takes the Tab key
    if (face) { b.setAttribute('aria-label', it.name); b.title = it.name; b.append(face(it)); }
    box.append(b);
  }
  box.addEventListener('keydown', e => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0; if (!step) return;
    const all = /** @type {HTMLElement[]} */ ([...box.querySelectorAll('[role="radio"]')]), at = all.indexOf(/** @type {HTMLElement} */ (document.activeElement)); if (at < 0) return;
    e.preventDefault(); const to = all[(at + step + all.length) % all.length]; to.focus(); to.click();
  });
  return box;
}
/** A date as a phone shows it: "Dec 14" (with the year once it is another year). */
export function dateOf(at, now = Date.now()) {
  const d = new Date(at), same = d.getFullYear() === new Date(now).getFullYear();
  try { return d.toLocaleDateString(undefined, same ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' }); } catch { return d.toDateString(); }
}

export const SCREENS = { shop: shopScreen, equipment: equipmentScreen, leaders: leadersScreen, social: socialScreen, settings: settingsScreen };
