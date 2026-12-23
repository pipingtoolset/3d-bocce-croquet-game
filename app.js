// BackYard Bocce & Croquet: 3D bocce and croquet against friends who are somewhere else, each on their own phone.
// This file is the shell: the home screen (your player in the yard, Play, the tabs along the bottom), the sheets that
// set up a game (start a room, join one, practise against bots, or share one phone), the room lobby, the on-court HUD
// (kept small so the 3D view fills the phone), the drawer for everything secondary, and the finger gestures.
import { Stage } from './lib/stage.js';
import { LOOKS, LOOK_ORDER, AUTO_LOOKS, fillLooks } from './lib/figure.js';
import { api, RoomSession, Outbox, saveSeat, loadSeat, clearSeat, inviteLink } from './lib/net.js';
import { createBocce, TEAMS } from './sims/bocce/game.js';
import { createCroquet } from './sims/croquet/game.js';
import { COLORS } from './sims/croquet/course.js';
import { COURTS, cleanCourt, courtOf } from './sims/common/courts.js';
import { CROQUET_VERSION, APP_VERSION } from './sims/common/version.js';
import { heroStyle, FACE_CROP, moodStyle, artOf } from './lib/portraits.js';
import { $, el, btn, store, icon, radio, reduceMotion, setCalm } from './ui/dom.js';
import { picture } from './ui/screens.js';
import { profileStore, recordResult, addFriends, malletColors } from './lib/profile.js';
import { counter } from './lib/count.js';
import { createShell } from './ui/shell.js';
import { createHomeScene } from './ui/home3d.js';
import { SCREENS } from './ui/screens.js';
import { shownNames, nameParts } from './lib/names.js';
import { seatTag } from './sims/bocce/turn.js';
import { matchStore, describeMatch } from './lib/localmatch.js';
import { GAMES_ON, SITE, EDITION } from './lib/edition.js';
import { BRAND } from './lib/brand.js';

export const CREDITS = { author: 'Matthew Norris', contributors: ['Coop Da Scoop', 'MegaWattMatt'] };
const ALL_GAMES = {
  bocce: { name: 'Bocce', blurb: 'Roll closest to the pallino. First to 11.', local: [2, 4], sizeLabel: n => (n === 2 ? '1 v 1' : '2 v 2') },
  // a Race of four is 2 v 2 doubles; in Teams the number is how many people share the phone (bots take the other balls)
  croquet: { name: 'Croquet', blurb: 'Nine wickets, partners set at the far stake. Bots fill the empty seats.', local: [1, 2, 3, 4], sizeLabel: (n, teams) => (n === 4 && !teams ? '2 v 2 doubles' : `${n} player${n === 1 ? '' : 's'}`) },
};
/** The games this build offers: both on the website, croquet alone in the phone app until bocce follows (lib/edition.js). */
const GAMES = Object.fromEntries(Object.entries(ALL_GAMES).filter(([id]) => GAMES_ON.includes(id)));
const DEFAULT_NAMES = ['Player 1', 'Player 2', 'Player 3', 'Player 4', 'Player 5', 'Player 6', 'Player 7', 'Player 8'];
const TEAM_BALLS = [4, 6, 8];   // croquet Teams: how many balls a match can have
const cleanName = (v, d) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 14) : d);
const cleanLook = (v, i = 0) => (LOOKS[v] ? v : AUTO_LOOKS[i % AUTO_LOOKS.length]);

// ---- what this phone remembers: who you are, the last game you picked, and the players for a shared-phone game ----
const saved = store.get('sf.setup', {}) || {};
const setup = {
  game: GAMES[saved.game] ? saved.game : 'croquet',
  bocceSize: saved.bocceSize === 4 ? 4 : 2,
  count: { bocce: 2, croquet: 2, ...(saved.count && typeof saved.count === 'object' ? saved.count : {}) },
  players: DEFAULT_NAMES.map((name, i) => { const p = Array.isArray(saved.players) ? saved.players[i] : null; return { name: cleanName(p && p.name, ''), look: cleanLook(p && p.look, i) }; }),
  sharing: saved.sharing === true,
  // croquet: Teams (partners set at the far stake, bots in the empty seats) or Race (every player for themselves), and the balls in a Teams match
  croquetMode: saved.croquetMode === 'race' ? 'race' : 'teams',
  balls: TEAM_BALLS.includes(saved.balls) ? saved.balls : 4,
  // the court picked for each game (the first court of each until the player picks another)
  court: Object.fromEntries(Object.keys(GAMES).map(id => [id, cleanCourt(id, saved.court && saved.court[id])])),
};
const teamsPicked = () => setup.game === 'croquet' && setup.croquetMode === 'teams';
/** How many people can share this phone in the game picked: a Teams match takes one person up to every ball. */
const localSizes = () => (teamsPicked() ? Array.from({ length: setup.balls }, (_, i) => i + 1) : GAMES[setup.game].local);
/** The number picked for sharing this phone, brought back in range when the game, the mode or the balls changed under it. */
function localCount() {
  const sizes = localSizes(), n = setup.count[setup.game];
  return sizes.includes(n) ? n : Number.isInteger(n) && n > sizes[sizes.length - 1] ? sizes[sizes.length - 1] : 2;
}
/**
 * A Teams match's players: the person in each seat, and a bot in every seat nobody took (null), each a character from the
 * cast that nobody else on the lawn is playing (fillLooks), named as one.
 * @param {({name:string, look:string}|null)[]} seats
 */
function withBots(seats) {
  const looks = fillLooks(seats.map(p => (p ? p.look : null)));
  return seats.map((p, i) => p || { name: `${LOOKS[looks[i]].name} (bot)`, look: looks[i] });
}
const save = () => store.set('sf.setup', setup);
// The match being played on this phone, saved after every scored shot so a reload or a closed tab carries on (lib/localmatch.js).
const matches = matchStore((() => { try { return window.localStorage; } catch { return null; } })());
const me = () => ({ name: cleanName(setup.players[0].name, ''), look: setup.players[0].look });   // a blank name is filled in by the room: Player 1, Player 2, ...
// The player's gear, settings, record and recent friends (lib/profile.js): one record on this phone, never sent to a room.
const profile = profileStore((() => { try { return window.localStorage; } catch { return null; } })());
/** Counts that this phone opened the game and that it played, once a day each, with nothing about who is holding it (lib/count.js). */
const count = counter({ storage: (() => { try { return window.localStorage; } catch { return null; } })(), allowed: () => EDITION === 'web' && profile.get().settings.count });   // the phone app counts nothing until Matthew and Cooper decide how (store analytics, privacy forms)
/** Put the profile to work: the Reduce motion setting, and the mallet and the idle of the figure in the yard. */
function applyProfile() {
  const p = profile.get(); setCalm(p.settings.motion === 'on'); if (!p.settings.count) count.forget();
  if (scene3d) { scene3d.setMallet(malletColors(p)); scene3d.setStill(reduceMotion()); }
}
/** A match has ended (the games call this once): keep it in this phone's record. seats: the seats this phone's player holds.
 *  people: how many of the players were people. A match against bots alone is practice and is not kept. */
function noteResult(r, seats, court, people) {
  if (people < 2) return;   // practice: nobody but bots to beat, so it is not kept
  try {
    profile.update(p => recordResult(p, { id: online ? `${online.code}:${r.game}:${r.key}` : '', at: Date.now(), game: r.game, court: courtOf(r.game, court).name, mode: r.mode, online: !!online,
      winners: r.names, won: r.winners.some(i => seats.includes(i)), wickets: r.wickets ? seats.reduce((a, i) => a + (r.wickets[i] || 0), 0) : 0 }));
  } catch (err) { console.warn('result not kept', err); }
}

const home = $('#home'), play = $('#play'), host = $('#stage');
let stage = null, game = null;
/** The art a player is shown by: their croquet card where they have one, in a croquet match or (in the menus) with croquet picked. */
const art = look => artOf(look, game ? game.id : setup.game);
/** The room this phone is in: { session, code, seat, token, room } */
let online = null, pending = [], notice = '', busy = false, gone = '';
/** Looking for the room this phone was in when the page was last open: { code, tries } */
let finding = null;
let joinCode = (new URLSearchParams(location.search).get('join') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
if (joinCode.length !== 5) joinCode = '';

// ---------------------------------------------------------------- the 3D view behind the menus
// One 3D view for the whole app. Behind the menus it shows the home scene (ui/home3d.js: your player in Coop's backyard);
// a match takes it over. A browser that cannot make the view gets the menus over a painted lawn and the player's art.
let stageFailed = false;
/** @type {ReturnType<typeof createHomeScene>|null} */ let scene3d = null;
function ensureStage() {
  if (stage || stageFailed) return stage;
  try {
    if (new URLSearchParams(location.search).has('no3d')) throw new Error('asked for no 3D view (?no3d)');   // test hook: the menus as a browser without WebGL shows them
    play.hidden = false;
    stage = new Stage(host, { onDemand: true, label: '3D view of the game. Drag on it to aim and to play a stroke.' });
    window.__stage = stage;   // test hook
  } catch (err) { stageFailed = true; stage = null; play.hidden = true; document.documentElement.classList.add('no3d'); console.warn('no 3D view', err); }
  return stage;
}
/** The menus, over the home scene. */
function showMenus() {
  const root = document.documentElement;
  home.hidden = false; root.classList.add('menu'); root.classList.remove('playing');
  if (ensureStage()) {
    play.hidden = false; stage.show(); stage.resize();
    if (!scene3d) { try { scene3d = createHomeScene(stage, { look: setup.players[0].look, still: reduceMotion(), mallet: malletColors(profile.get()) }); } catch (err) { console.warn('no home scene', err); root.classList.add('no3d'); } }
  }
}
function hideMenus() {
  if (scene3d) { scene3d.dispose(); scene3d = null; }
  shell.closeSheet(); home.hidden = true; document.documentElement.classList.remove('menu');
}

// ---------------------------------------------------------------- home: the pieces the screens and sheets are made of
/** CSS that shows a player's face (cut from their card art, lib/portraits.js) in a round frame. */
function faceStyle(look) {
  look = art(look);
  const c = FACE_CROP[look] || FACE_CROP.polo, w = 100 / (2 * c.r), h = w * 4 / 3;   // the card is 3:4; sizes are percentages of the frame
  return { backgroundImage: `url(art/players/${look}-card.webp)`, backgroundSize: `${w.toFixed(1)}% auto`, backgroundPosition: `${((c.x * w - 50) / (w - 100) * 100).toFixed(1)}% ${((c.y * h - 50) / (h - 100) * 100).toFixed(1)}%` };
}
function lookPicker(p, label, onPick) {
  const looks = el('div', 'looks'); looks.setAttribute('role', 'radiogroup'); looks.setAttribute('aria-label', label);
  for (const id of LOOK_ORDER) {
    const b = btn('look', null, () => { p.look = id; save(); onPick(); }); b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(id === p.look)); b.setAttribute('aria-label', LOOKS[id].name);
    const im = el('img'); im.src = `art/players/${art(id)}-card.webp`; im.alt = ''; im.width = 420; im.height = 560; im.loading = 'lazy'; b.append(im, el('span', 'look-name', LOOKS[id].name));
    looks.append(b);
  }
  return looks;
}
function nameInput(p, label, placeholder, onDone) {
  const name = el('input'); name.type = 'text'; name.maxLength = 14; name.value = p.name; name.placeholder = placeholder; name.setAttribute('aria-label', label); name.autocomplete = 'off'; name.enterKeyHint = 'done';
  name.oninput = () => { p.name = name.value.slice(0, 14); save(); };
  if (onDone) name.onchange = onDone;
  return name;
}
const creditsLine = () => `Created by ${CREDITS.author}. Contributors: ${CREDITS.contributors.join(', ')}.`;
/** The courts of a game, as cards: the name, the surface and its pace, and a line on how it plays. */
function courtPicker(game) {
  const box = el('div', 'courts'); box.setAttribute('role', 'radiogroup'); box.setAttribute('aria-label', `Choose a ${GAMES[game].name.toLowerCase()} court`);
  for (const c of COURTS[game]) {
    const b = radio(btn('court', null, () => { setup.court[game] = c.id; save(); renderHome(); }), c.id === setup.court[game]);
    b.dataset.court = `${game}-${c.id}`;
    const head = el('span', 'court-head'); head.append(el('b', null, c.name), el('span', `pace pace-${c.pace.toLowerCase()}`, c.pace));
    b.append(el('i', 'court-swatch'), head, el('span', 'court-surface', c.surface), el('span', 'court-blurb', c.blurb));
    box.append(b);
  }
  return box;
}
/** A button with a drawn icon in front of its words. */
function iconBtn(cls, name, text, onClick) { const b = btn(cls, null, onClick); b.append(icon(name), el('span', null, text)); return b; }
function noticeLine(role = 'alert') { const p = el('p', 'notice', notice); p.setAttribute('role', role); return p; }
/** Draw the menus again (the screen in view and any open sheet). Nothing to draw while a match is on. */
function renderHome() { if (!game) shell.repaint(); }
const renderLobby = renderHome;   // the lobby is the Play screen while this phone is in a room

// ---------------------------------------------------------------- the Play screen
// Friends on their own phones is the main way to play, so PLAY starts a room. The four tiles under it: either game
// straight into its set-up, a practice match against bots, and joining a friend's room with a code.
function playScreen(v) {
  if (online) return lobbyScreen(v);
  if (finding) return findingScreen(v);
  const g = GAMES[setup.game], away = loadSeat(), stack = el('div', 'p-stack');
  if (document.documentElement.classList.contains('no3d')) {   // no 3D view: the player's art stands in for the figure
    const im = el('img', 'p-art'); im.src = `art/players/${art(setup.players[0].look)}-hero.webp`; im.alt = ''; im.width = 600; im.height = 800; v.append(im);
  }
  if (away && away.left) {   // this player walked out of a croquet match that is still being played: a bot has their ball until they come back
    const still = el('section', 'm-card still'); still.append(el('p', null, `Your croquet match is still going (room ${away.code}).`));
    still.append(iconBtn('m-btn m-btn-blue', 'play', 'Rejoin your match', () => rejoin()), btn('link', 'Forget this match', () => { clearSeat(); renderHome(); }));
    stack.append(still);
  }
  const kept = !away && matches.get();
  if (kept) {   // a match on this phone that was interrupted (a reload, a call, the tab closed): carry it on or let it go
    const d = describeMatch(kept), box = el('section', 'm-card still saved-match');
    box.append(el('p', null, d.title), el('p', 'm-muted', d.line));
    box.append(iconBtn('m-btn m-btn-blue', 'play', 'Carry on', () => carryOn()), btn('link', 'Discard this match', () => { matches.drop(); renderHome(); }));
    stack.append(box);
  }
  if (notice && !shell.sheetOpen) {
    if (NOTICE_ART[notice]) { const box = el('section', 'm-card notice-card'); box.append(picture(NOTICE_ART[notice]), noticeLine()); stack.append(box); } else stack.append(noticeLine());
  }
  if (joinCode) {
    const j = el('section', 'm-card invite'); j.append(el('h2', null, `You are invited to room ${joinCode}`));
    j.append(el('p', 'm-muted', 'Tap your name at the top to pick your name and player, then join. The match starts when the host is ready.'));
    const go = iconBtn('p-play', 'play', busy ? 'One moment' : `Join room ${joinCode}`, () => joinRoom(joinCode)); go.disabled = busy; j.append(go);
    j.append(btn('link', 'Not joining? Start your own game instead', () => { joinCode = ''; history.replaceState(null, '', location.pathname); notice = ''; renderHome(); }));
    stack.append(j);
  } else {
    const go = btn('p-play', null, () => openSetup()); go.disabled = busy; go.setAttribute('aria-label', `Play ${g.name.toLowerCase()} with friends`);
    const words = el('span', 'p-play-words'); words.append(el('b', null, busy ? 'One moment' : 'PLAY'), el('small', null, `${g.name} with friends · ${courtOf(setup.game, setup.court[setup.game]).name}`));
    go.append(icon('play', 'ico p-play-ico'), words); stack.append(go);
    const tiles = el('div', 'p-tiles');
    const tile = (cls, name, label, sub, onClick, pic) => { const b = btn(`p-tile ${cls}`, null, onClick), im = /** @type {HTMLImageElement} */ (el('img', 'p-tile-pic')); im.src = `art/tiles/${pic}.webp`; im.alt = ''; im.width = 240; im.height = 240; im.decoding = 'async'; b.append(im, el('b', null, label), el('small', null, sub)); tiles.append(b); };
    tile('t-croquet', 'croquet', 'Croquet', 'Nine wickets', () => openSetup('croquet'), 'croquet');
    if (GAMES.bocce) tile('t-bocce', 'bocce', 'Bocce', 'First to 11', () => openSetup('bocce'), 'bocce');
    tile('t-bots', 'bot', 'Croquet practice', 'You v bots', startPractice, 'practice');   // practice is croquet only, whatever game is picked
    tile('t-join', 'join', 'Join', 'Got a code?', openJoin, 'join');
    stack.append(tiles);
  }
  v.append(stack);
}

// ---- the sheets: set up a game, join one, and who you are ----
/** Set up a game and start a room for it. kind: open it on that game. */
function openSetup(kind) {
  if (kind && GAMES[kind]) { setup.game = kind; save(); }
  notice = '';
  shell.openSheet('New game', body => {
    const g = GAMES[setup.game];
    const grid = el('div', 'games'); grid.setAttribute('role', 'radiogroup'); grid.setAttribute('aria-label', 'Choose a game');
    for (const id of Object.keys(GAMES)) {
      const b = radio(btn('game', null, () => { setup.game = id; save(); renderHome(); }), id === setup.game);
      b.append(icon(id, 'ico game-ico'), el('b', null, GAMES[id].name), el('span', null, GAMES[id].blurb)); grid.append(b);
    }
    body.append(grid, courtPicker(setup.game));
    if (setup.game === 'bocce') {
      const seg = el('div', 'seg'); seg.setAttribute('role', 'radiogroup'); seg.setAttribute('aria-label', 'Teams');
      for (const n of [2, 4]) seg.append(radio(btn(null, n === 2 ? '1 v 1, two phones' : '2 v 2, four phones', () => { setup.bocceSize = n; save(); renderHome(); }), n === setup.bocceSize));
      body.append(seg);
    } else {
      const seg = el('div', 'seg'); seg.setAttribute('role', 'radiogroup'); seg.setAttribute('aria-label', 'Teams or a race');
      for (const m of ['teams', 'race']) seg.append(radio(btn(null, m === 'teams' ? 'Teams' : 'Race', () => { setup.croquetMode = m; save(); renderHome(); }), m === setup.croquetMode));
      body.append(seg);
      if (setup.croquetMode === 'teams') {
        const balls = el('div', 'seg'); balls.setAttribute('role', 'radiogroup'); balls.setAttribute('aria-label', 'How many balls');
        for (const n of TEAM_BALLS) balls.append(radio(btn(null, `${n} balls`, () => { setup.balls = n; save(); renderHome(); }), n === setup.balls));
        body.append(balls, el('p', 'm-muted', 'Bots fill every seat a friend does not take.'));
      } else body.append(el('p', 'm-muted', 'Two to four players; four play doubles, Blue & Black against Red & Yellow. Start once everyone you invited has joined.'));
    }
    if (notice) body.append(noticeLine());
    const cta = iconBtn('m-btn m-btn-green m-btn-big', 'share', busy ? 'One moment' : `Start ${g.name.toLowerCase()} and invite friends`, createRoom); cta.disabled = busy; cta.dataset.autofocus = '';
    body.append(cta, el('p', 'm-muted centre', 'Everyone plays from their own phone. You get a link to text.'));

    // same place, one phone: still here, but not the main way to play
    const d = /** @type {HTMLDetailsElement} */ (el('details', 'same')); d.open = setup.sharing; d.ontoggle = () => { if (setup.sharing !== d.open) { setup.sharing = d.open; save(); } };
    d.append(el('summary', null, 'All in the same place? Share this phone'));
    const n = localCount(), seg = el('div', 'seg'); seg.setAttribute('role', 'radiogroup'); seg.setAttribute('aria-label', 'How many players');
    for (const c of localSizes()) seg.append(radio(btn(null, g.sizeLabel(c, teamsPicked()), () => { setup.count[setup.game] = c; save(); renderHome(); }), c === n));
    d.append(seg);
    const list = el('div', 'players');
    for (let i = 1; i < n; i++) {
      const p = setup.players[i], color = setup.game === 'bocce' ? TEAMS[i % 2] : COLORS[i], rowP = el('div', 'player'), top = el('div', 'player-top');
      const dot = el('span', 'dot'); dot.style.background = color.hex;
      top.append(dot, nameInput(p, `Player ${i + 1} name`, DEFAULT_NAMES[i]), el('span', 'side', color.name)); rowP.append(top, lookPicker(p, `Player ${i + 1} character`, renderHome)); list.append(rowP);
    }
    // the button says the size it starts, which is picked here and apart from the size of an online room
    d.append(list, iconBtn('m-btn m-btn-white', 'phone', `Play ${g.name.toLowerCase()} on this phone · ${g.sizeLabel(n, teamsPicked())}`, startLocal)); body.append(d);
  }, () => { notice = ''; });
}
function openJoin() {
  notice = '';
  shell.openSheet('Join a friend', body => {
    body.append(el('p', 'm-muted', 'Type the five-character room code your friend sent you.'));
    const row = el('form', 'join'), code = el('input'); code.type = 'text'; code.maxLength = 5; code.placeholder = 'ABCDE'; code.setAttribute('aria-label', 'Room code'); code.autocapitalize = 'characters'; code.autocomplete = 'off'; code.spellcheck = false; code.dataset.autofocus = '';
    const go = el('button', 'm-btn m-btn-green', busy ? 'One moment' : 'Join'); go.type = 'submit'; go.disabled = busy;
    row.onsubmit = e => { e.preventDefault(); const c = code.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); if (c.length === 5) joinRoom(c); else { notice = 'A room code is five letters and numbers.'; renderHome(); } };
    row.append(code, go); body.append(row);
    if (notice) body.append(noticeLine());
  }, () => { notice = ''; });
}
/** Who you are: your name and your player. The figure in the yard changes as you pick. */
function openProfile() {
  shell.openSheet('You', body => {
    const p = setup.players[0], card = el('div', 'player');
    const name = nameInput(p, 'Your name', 'Your name', renderHome); name.dataset.autofocus = '';
    card.append(name, lookPicker(p, 'Your player', () => { if (scene3d) scene3d.setLook(p.look); renderHome(); }));
    body.append(card, btn('m-btn m-btn-green', 'Done', () => shell.closeSheet()));
  }, renderHome);
}
/** Practice: a croquet Teams match on this phone, you against bots, on the croquet court and with the balls last picked. */
function startPractice() {
  const p = setup.players[0], bots = []; for (let i = 1; i < setup.balls; i++) bots.push(i);
  begin('croquet', withBots([{ name: cleanName(p.name, DEFAULT_NAMES[0]), look: p.look }, ...bots.map(() => null)]), null, setup.court.croquet, { mode: 'teams', bots });
}

const shell = createShell({ top: $('#m-top'), view: $('#view'), tabs: $('#m-tabs'), sheet: $('#sheet') }, {
  profile: () => { const p = me(); return { name: p.name, sub: LOOKS[p.look].name, faceStyle: faceStyle(p.look) }; },
  onProfile: openProfile,
  onShow(id) { notice = ''; if (scene3d) scene3d.setActive(id === 'play'); },
  screens: (() => {
    const ctx = { get shell() { return shell; }, me, credits: creditsLine(), forgetCount: () => count.forget(), version: APP_VERSION, editProfile: openProfile, profile, applyProfile, practice: startPractice,
      playFriends: () => { shell.show('play'); openSetup(); }, joinWithCode: () => { shell.show('play'); openJoin(); } };
    return { play: playScreen, ...Object.fromEntries(Object.entries(SCREENS).map(([id, draw]) => [id, v => draw(v, ctx)])) };
  })(),
});

// ---------------------------------------------------------------- rooms: friends on their own phones
const WHY = { 'no-room': 'That room has closed or the code is wrong.', full: 'That room is already full.', started: 'That match has already started.', network: 'No connection. Check your signal and try again.', 'not-ready': 'Waiting for every seat to fill.',
  'old-app': 'Reload to get the latest version.', 'old-room': 'The game was updated. Start a new match.' };
/** The picture that goes with a notice on the Play screen (art/screens), by what the notice says. */
const NOTICE_ART = { [WHY['no-room']]: 'room-closed', 'That room has closed.': 'room-closed', 'That match has closed.': 'room-closed', [WHY.full]: 'room-full', [WHY.started]: 'room-full',
  [WHY.network]: 'reconnecting', [WHY['old-app']]: 'update-ready', [WHY['old-room']]: 'update-ready' };
const sayWhy = err => WHY[err && err.code] || 'That did not work. Try again in a moment.';
async function createRoom() {
  if (busy) return; busy = true; notice = ''; renderHome();
  try {
    // croquet says which game: Teams keeps its 4, 6 or 8 balls (bots take the seats nobody does), a Race has up to four players
    const croquet = setup.game === 'croquet', seats = !croquet ? setup.bocceSize : setup.croquetMode === 'teams' ? setup.balls : 4;
    const r = await api.create({ game: setup.game, court: setup.court[setup.game], seats, ...(croquet ? { mode: setup.croquetMode } : {}), ...me() }); busy = false; enterRoom(r);
  }
  catch (err) { notice = sayWhy(err); }
  busy = false; if (!game) renderHome();
}
async function joinRoom(code) {
  if (busy) return; busy = true; notice = ''; renderHome();
  try { const r = await api.join({ code, ...me() }); busy = false; if (joinCode) { joinCode = ''; history.replaceState(null, '', location.pathname); } enterRoom(r); }
  catch (err) { notice = sayWhy(err); }
  busy = false; if (!game) renderHome();
}
function enterRoom({ code, seat, token, room, left }) {
  // a friend's room for a game this build does not have (a bocce room, in the croquet-first phone app): give the seat back and say where to play it
  if (room && !GAMES[room.game]) { if (!room.started) api.leave({ code, token }).catch(() => {}); clearSeat(); notice = `This app plays croquet. Bocce comes in an update; play room ${code} at ${SITE.replace('https://', '')} for now.`; renderHome(); return; }
  // a croquet room made under other rules cannot be played from this phone: forget the seat and say so
  if (room && room.game === 'croquet' && room.v !== CROQUET_VERSION) { clearSeat(); notice = WHY['old-room']; renderHome(); return; }
  // a player who walked out stays marked as out until the room has heard that they are back (comeBack)
  saveSeat({ code, seat, token, left: !!left && !!room && !!room.started && Array.isArray(room.bots) && room.bots.includes(seat) }); pending = []; gone = ''; finding = null;
  shell.closeSheet(); if (shell.current !== 'play') shell.show('play');
  const session = new RoomSession({ code, seat, token,
    onRoom(r) { if (!online) return; online.room = r; if (r.started && !game) startOnline(); else if (!game) renderLobby(); },
    onEvents(events) {
      // In bocce someone walking out closes the match, which is the shell's business. In croquet a bot takes their ball,
      // so leaving and coming back go to the game with the moves, each in its place among them.
      const croquet = !!online && !!online.room && online.room.game === 'croquet', seatEvent = e => e.t === 'left' || e.t === 'back';
      let moves = croquet ? events : events.filter(e => e.t !== 'left');
      if (online) online.heard += moves.filter(e => !seatEvent(e)).length;
      // The room says this phone's player has walked out, and here they are, in the match (they left and came straight back, and the
      // word that they left was slow to arrive): say they are back, or a bot keeps their ball.
      if (croquet && events.filter(e => seatEvent(e) && e.seat === online.seat).map(e => e.t).pop() === 'left') comeBack();
      // the room names players by seat; in a match with a gap in its seats the game counts them in order instead
      if (online && online.place) { const at = online.place; moves = moves.map(e => (seatEvent(e) ? { ...e, seat: at[e.seat] } : Number.isInteger(e.by) && at[e.by] !== undefined ? { ...e, by: at[e.by] } : e)); }
      const left = croquet ? null : events.find(e => e.t === 'left');
      if (left && online) gone = (online.room.players.find(p => p.seat === left.seat) || {}).name || 'A player';
      if (moves.length) { if (game) game.remote(moves); else pending.push(...moves); }
      if (left && gone && game) { hud.log(`${gone} left the match`); hud.banner(null); }   // hud.banner shows who left for as long as that is true
    },
    onError(err) { if (!online) return; if (err && err.code === 'no-room') leaveRoom('That room has closed.'); else if (game && err && err.code === 'network') hud.toast('Connection lost. Trying again.'); } });
  const o = online = { session, code, seat, token, room, heard: 0, outbox: null, returning: false };   // heard: the moves that have come from the room
  // the moves made here go to the room one at a time, in the order they were made (lib/net.js Outbox); it says when it gives one up
  o.outbox = new Outbox({ send: ev => session.send(ev), heard: () => o.heard, onDrop(why) {
    if (online !== o) return;
    hud.toast(why === 'old-app' || why === 'old-room' ? WHY[why] : why === 'stale' || why === 'not-driver' || why === 'away' ? 'Out of step with the room. Catching up.' : 'Could not reach the room.');
  } });
  session.start();
  if (room && room.started) startOnline();
}
function leaveRoom(why = '') {
  let keep = null;
  if (online) {
    const o = online, ev = { t: 'left' };
    // walking out of a match (finished or not): tell the others, so they are not left waiting for a turn or a rematch that will not come
    const tell = (n = 0) => o.session.send(ev).catch(err => { if (err && err.code !== 'no-room' && err.code !== 'bad-token' && n < 5) setTimeout(() => tell(n + 1), 1500); });
    if (gone) { /* the match is already over for everyone */ } else if (o.room && o.room.started) tell();
    else api.leave({ code: o.code, token: o.token }).then(r => { if (r && r.left === false) tell(); }, () => {});   // before the start: give the seat back (if the host started in the meantime, say so instead)
    // croquet, in the middle of a match: a bot plays on for this player, and the seat is kept so the same person can take it back
    if (!why && game && game.phase !== 'over' && o.room && o.room.started && o.room.game === 'croquet') keep = { code: o.code, seat: o.seat, token: o.token, left: true };
    o.session.stop(); o.outbox.stop();
  }
  online = null; pending = []; gone = ''; if (keep) saveSeat(keep); else clearSeat(); notice = why;
  if (game) quit(); else renderHome();
}
function lobbyScreen(v) {
  const { room, code, seat } = online, g = GAMES[room.game], hostName = (room.players.find(p => p.seat === 0) || {}).name || 'the host';
  const teams = room.game === 'croquet' && room.mode === 'teams';
  const need = room.game === 'bocce' ? room.seats : teams ? 1 : 2, ready = room.players.length >= need;   // a Teams host can start alone: bots take the open seats
  {
    const top = el('section', 'm-card lobby');
    top.append(picture(seat !== 0 ? 'waiting' : 'lobby-host'));   // a guest waits for the host (Brad, in no hurry at all); the host holds the gate open
    top.append(el('h1', null, `${g.name} room`));
    const ct = courtOf(room.game, room.court), kind = room.game !== 'croquet' ? '' : teams ? `Teams, ${room.seats} balls · ` : 'Race · ';
    top.append(el('p', 'm-muted court-line', `${kind}${ct.name} · ${ct.surface} · ${ct.pace.toLowerCase()}`));
    const c = el('p', 'code', code); c.setAttribute('aria-label', `Room code ${code.split('').join(' ')}`); top.append(c);
    top.append(el('p', 'lede', seat === 0 ? 'Text this link to the people you want to play. They tap it, pick a player and they are in.' : `You are in. ${hostName} starts the match.`));
    const link = inviteLink(code);
    top.append(iconBtn('m-btn m-btn-blue', 'share', 'Send the invite', async () => {
      const text = `Play ${g.name.toLowerCase()} with me on ${BRAND.name}. Room ${code}:`;
      try { if (navigator.share) { await navigator.share({ title: BRAND.name, text, url: link }); return; } } catch (err) { if (err && err.name === 'AbortError') return; }
      try { await navigator.clipboard.writeText(`${text} ${link}`); notice = 'Invite copied. Paste it into a text.'; } catch { notice = `Share this link: ${link}`; }
      if (online && !game) renderLobby();
    }));
    top.append(el('p', 'm-muted link-text', link));
    v.append(top);
    const seats = el('section', 'm-card'); seats.append(el('h2', null, room.game === 'bocce' ? `Players (${room.players.length} of ${room.seats})` : teams ? `Players (${room.players.length} of ${room.seats}; bots fill the rest)` : `Players (${room.players.length}, up to 4)`));
    const list = el('div', 'rows');
    for (let i = 0; i < room.seats; i++) {
      const p = room.players.find(q => q.seat === i), color = room.game === 'bocce' ? TEAMS[i % 2] : COLORS[i], row = el('div', 'row'), dot = el('span', 'dot'); dot.style.background = color.hex;
      row.append(dot, el('b', null, p ? p.name : 'Open seat'), el('span', null, p ? [color.name, p.seat === seat ? 'you' : '', p.seat === 0 ? 'host' : ''].filter(Boolean).join(', ') : teams ? 'a bot, unless a friend joins' : 'waiting for a friend'));
      if (!p) row.classList.add('open');
      list.append(row);
    }
    seats.append(list); v.append(seats);
    if (notice) v.append(noticeLine('status'));
    const bar = el('div', 'lobby-go');
    const label = seat !== 0 ? `Waiting for ${hostName} to start` : ready ? 'Start the match' : room.game === 'bocce' ? `Waiting for ${room.seats - room.players.length} more` : 'Waiting for a friend to join';
    const b = btn('m-btn m-btn-green m-btn-big', label, startRoom); b.disabled = seat !== 0 || !ready || busy; bar.append(b, btn('link', 'Leave this room', () => leaveRoom())); v.append(bar);
  }
}
async function startRoom() {
  if (busy || !online || online.seat !== 0) return; busy = true;
  try { const r = await api.start({ code: online.code, token: online.token }); busy = false; if (online) { online.room = r.room; if (!game) startOnline(); } }
  catch (err) { notice = sayWhy(err); busy = false; if (online && !game) renderLobby(); }
}
/** A move made on this phone goes to the room, behind any move still on its way there (the Outbox: a dropped connection is retried,
 *  a move the room has played on past is dropped). */
function sendMove(event) { if (online) online.outbox.push(event); }
/** A bot has this phone's seat (its player walked out, from here or from another phone) and the player is here again: tell the room.
 *  The game hears it from the room like everyone else, in its place among the moves, so it is not sent as one of this phone's own. */
function comeBack(o = online, event = null, tries = 0) {
  if (!event) { if (o.returning) return; o.returning = true; event = { t: 'back', id: `${o.seat}-back-${Date.now().toString(36)}` }; }   // one at a time
  api.send({ code: o.code, token: o.token, seq: o.session.total, event }).then(
    () => { o.returning = false; if (online === o) saveSeat({ code: o.code, seat: o.seat, token: o.token }); },
    err => {
      if (online !== o) return;
      if (tries >= 40 || ['old-app', 'old-room', 'no-room', 'bad-token'].includes(err && err.code)) o.returning = false;   // this try is over
      const code = err && err.code;
      if (code === 'old-app' || code === 'old-room') hud.toast(WHY[code]);
      else if (code === 'no-room' || code === 'bad-token') { /* the room is gone: the next poll says so */ }
      else if (tries < 40) setTimeout(() => comeBack(o, event, tries + 1), 2000); else hud.toast('Could not reach the room.');
    });
}

// ---------------------------------------------------------------- the on-court HUD
const ui = { turn: $('#turn'), score: $('#score'), hint: $('#hint'), toast: $('#toast'), actions: $('#actions'), power: $('#power'), powerFill: $('#power i'), powerLoft: $('#power b'), powerText: $('#power span'),
  banner: $('#banner'), summary: $('#summary'), pop: $('#pop'), bumper: $('#bumper'), drawer: $('#drawer'), drawerBody: $('#drawer-body'), more: $('#btn-more'), map: $('#map'), mapBtn: $('#btn-map') };
const data = { howTo: [], stats: [], log: [], mapDraw: null, mapOn: false, sub: '' };
const TITLE = document.title;
let toastTimer = 0, holdTimer = 0, drawerOpen = null, popTimer = 0, bumperGen = 0;
const typing = e => e.target instanceof HTMLElement && !!e.target.closest('button,input,summary');

const hud = {
  turn(t) {
    ui.turn.hidden = !t; if (!t) return; ui.turn.textContent = ''; const d = el('span', 'dot'); d.style.background = t.color;
    // a long name is shortened, never the tag that tells two players of that name apart: "Christoph… (Red)"
    const [who, tag] = nameParts(t.name), name = el('b', 'turn-name'); name.append(el('span', 'nm', who)); if (tag) name.append(el('span', 'tag', ` ${tag}`));
    ui.turn.append(d, name, el('span', null, t.detail));
  },
  score(items, sub) {
    ui.score.textContent = '';
    // optional on an item: pair (chips that share a number are drawn joined, in the order given) and tag (a short word after the value)
    let box = null, boxPair = null;
    for (const it of items) {
      const c = el('span', 'chip'); c.style.setProperty('--c', it.color); c.append(el('i'));
      if (it.name) { const [who, tag] = nameParts(it.name), n = el('span', 'chip-name'); n.append(el('span', 'nm', who)); if (tag) n.append(el('span', 'tag', ` ${tag}`)); c.append(n); }
      c.append(el('b', null, String(it.value)));
      if (it.sub) c.append(el('small', null, it.sub));
      if (it.tag) c.append(el('small', 'chip-tag', it.tag));
      if (it.pair == null) { box = null; boxPair = null; ui.score.append(c); continue; }
      if (!box || boxPair !== it.pair) { box = el('span', 'pair'); boxPair = it.pair; ui.score.append(box); }
      box.append(c);
    }
    data.sub = sub || '';
  },
  hint(text) { ui.hint.textContent = text || ''; ui.hint.hidden = !text; },
  toast(text) { ui.toast.textContent = text; ui.toast.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { ui.toast.hidden = true; }, 3400); },
  log(text) { data.log.unshift(text); if (data.log.length > 60) data.log.pop(); if (drawerOpen === 'log') openDrawer('log'); },
  stats(sections) { data.stats = sections; if (drawerOpen === 'scores') openDrawer('scores'); },
  howTo(list) { data.howTo = list; },
  /** A plan the game draws itself: draw(context, width, height). */
  map(draw, opts) {
    data.mapDraw = draw; ui.mapBtn.hidden = !draw;
    if (!draw) { data.mapOn = false; ui.map.hidden = true; ui.mapBtn.setAttribute('aria-pressed', 'false'); return; }
    if (opts && opts.open) { data.mapOn = true; ui.map.hidden = false; ui.mapBtn.setAttribute('aria-pressed', 'true'); }
    if (data.mapOn) paintMap();
  },
  actions(list) {
    clearInterval(holdTimer);   // a held button may be about to disappear
    if (list.some(a => a.primary)) closeDrawer();   // a choice is waiting: do not leave it hidden behind the drawer
    ui.actions.textContent = '';
    for (const a of list) {
      const b = el('button', a.primary ? 'act primary' : 'act', a.label); b.type = 'button'; if (a.aria) b.setAttribute('aria-label', a.aria);
      if (a.image) { const im = /** @type {HTMLImageElement} */ (el('img')); im.src = a.image; im.alt = ''; im.width = 320; im.height = 320; b.classList.add('act-pic'); b.prepend(im); }   // a small teaching picture over the words
      if (a.hold) { // press and hold to keep turning
        let n = 0; const stop = () => { clearInterval(holdTimer); n = 0; };
        b.addEventListener('pointerdown', e => { e.preventDefault(); stop(); a.hold(n++); holdTimer = setInterval(() => a.hold(n++), 70); });
        for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, stop);
        b.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); a.hold(0); } });
      } else b.onclick = a.onClick;
      ui.actions.append(b);
    }
  },
  /**
   * A phone shared by people changes hands: { name, look, color, line, onReady }. The screen asks for the named player and waits
   * for Ready, so nobody plays someone else's ball. Ready answers a finished tap only (a click), so the finger that dismisses
   * it is not the start of a throw. Someone leaving an online match (banner) still wins over it.
   */
  handoff(h) {
    hud.banner({ title: `Pass to ${h.name}`, lines: [h.line || ''], actions: [{ label: 'Ready', primary: true, onClick: () => { hud.banner(null); h.onReady(); } }] });
    const box = $('.banner-box', ui.banner); if (!box) return;
    box.classList.add('handoff'); box.style.setProperty('--c', h.color || '#ffd23c');
    // the next player's face, ready to play (their "focused" mood where it is drawn, their card face otherwise), so the phone goes to the right person
    if (h.look && LOOKS[h.look]) { const f = el('span', 'handoff-face'); f.setAttribute('aria-hidden', 'true'); Object.assign(f.style, moodStyle(h.look, 'focused') || faceStyle(h.look)); box.prepend(f); }
  },
  /** {value: power 0..1, loft?: 0..1 (a thin bar across the top), text} */
  power(p) { ui.power.hidden = !p; if (!p) return; ui.powerFill.style.width = `${Math.round(p.value * 100)}%`; ui.powerLoft.style.width = `${Math.round((p.loft || 0) * 100)}%`; ui.powerText.textContent = p.text; },
  banner(b) {
    // once someone has left an online match that is the one thing to say, whatever the game asks for
    if (gone) b = { image: 'player-left', title: `${gone} left the match`, lines: ['The match cannot go on without them.'], actions: [{ label: 'Back to the start', primary: true, onClick: () => leaveRoom() }] };
    ui.banner.hidden = !b; ui.banner.textContent = ''; if (!b) return;
    closeDrawer(); summaryShut();
    const box = el('div', 'banner-box'); box.setAttribute('role', 'alertdialog'); box.setAttribute('aria-label', b.title);
    if (b.image) { const im = picture(b.image); im.className = 'banner-pic'; im.loading = 'eager'; box.append(im); }   // a picture from art/screens across the top
    box.append(el('h2', null, b.title)); for (const l of b.lines || []) box.append(el('p', null, l));
    const row = el('div', 'banner-actions'); for (const a of b.actions || []) row.append(btn(a.primary ? 'cta' : 'act', a.label, a.onClick));
    box.append(row); ui.banner.append(box); const f = $('button', box); if (f) f.focus({ preventScroll: true });
  },
  /**
   * A card over the play at the end of a frame or a round. spec:
   *   kicker, title, sub: the headline ("Frame 2 complete", "Brad wins the frame! +2 pts", "2 balls closest to the pallino")
   *   accent: the colour of the side it is about, a glow round the card
   *   art: [{ look, name }], one or two framed portraits, with ribbon: the gold label across them ("Frame winner")
   *   rows: [{ name, color, value, note }], the score block; foot: a small line under it ("First to 11 wins")
   *   canvas: { draw(ctx, w, h), label, fromMap }: a picture drawn at the card's size (the croquet plan); fromMap: it grows out of the corner map
   *   seconds (default 5): the card goes by itself after that, or on Continue, Enter or Escape
   *   hold: no countdown; the card waits for Continue (a phone shared by people). A touch or a scroll on a counting card holds it too
   *   sticky: no countdown, and actions: [{ label, primary, onClick }] in place of Continue (the match won)
   *   onDone(): called exactly once, when the countdown runs out or Continue is pressed.
   * hud.summary(null) takes the card down without calling onDone. Someone leaving an online match (hud.banner) always wins over it.
   * Returns { redraw() } to draw the canvas again (art that has just loaded), or null when nothing was shown.
   */
  summary(spec) { if (!spec) { summaryShut(); return null; } return summaryOpen(spec); },
  /** A card that drops in over the play for a moment: { icon or image (a picture's path), title, line, seconds }. null takes it down. */
  pop(p) {
    clearTimeout(popTimer); ui.pop.textContent = ''; ui.pop.classList.remove('out'); ui.pop.hidden = !p; if (!p) return;
    if (p.image) { const im = /** @type {HTMLImageElement} */ (el('img', 'pop-pic')); im.src = p.image; im.alt = ''; ui.pop.append(im); } else ui.pop.append(el('i', 'pop-icon', p.icon || ''));
    ui.pop.append(el('b', null, p.title), el('span', null, p.line || ''));
    ui.pop.firstElementChild.setAttribute('aria-hidden', 'true');
    popTimer = setTimeout(() => { ui.pop.classList.add('out'); popTimer = setTimeout(() => { ui.pop.hidden = true; }, 320); }, (p.seconds || 3.5) * 1000);
  },
  /**
   * A short clip over the whole play (the croquet win): { src, poster, label, onDone }. Muted so it can start on its own;
   * a tap on the sound button turns the sound on, Skip or the end of the clip closes it. If the phone will not play it
   * (iPhone Low Power Mode) the poster shows for a moment instead. onDone is called once. null takes it down quietly.
   */
  bumper(b) {
    const gen = ++bumperGen; ui.bumper.textContent = ''; ui.bumper.hidden = !b;
    if (!b) return;
    const finish = () => { if (gen !== bumperGen) return; bumperGen++; ui.bumper.hidden = true; ui.bumper.textContent = ''; if (b.onDone) b.onDone(); };
    const v = /** @type {HTMLVideoElement} */ (el('video')); v.src = b.src; v.poster = b.poster || ''; v.muted = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.preload = 'auto';
    v.setAttribute('aria-label', b.label || 'Video'); v.onended = finish;
    const skip = btn('bumper-skip', 'Skip', finish), sound = btn('bumper-sound', '\u{1F507}', () => { v.muted = !v.muted; sound.textContent = v.muted ? '\u{1F507}' : '\u{1F50A}'; });
    sound.setAttribute('aria-label', 'Sound on or off');
    ui.bumper.append(v, sound, skip); closeDrawer();
    const p = v.play(); if (p && p.catch) p.catch(() => setTimeout(finish, 1800));
    setTimeout(finish, 9000);   // whatever happens, the match never waits on the clip
  },
  /** A burst over the play for a moment (art/callouts/<name>.webp): 'wicket', 'hit', 'far-stake', 'home-stake', 'partners', 'your-turn', 'point', 'kiss', 'out'. Decorative: the toast says it in words. */
  callout(name) {
    const old = $('.callout', play); if (old) old.remove();
    const box = el('div', 'callout'), im = /** @type {HTMLImageElement} */ (el('img')); im.src = `art/callouts/${name}.webp`; im.alt = ''; box.setAttribute('aria-hidden', 'true'); box.append(im);
    play.append(box); setTimeout(() => box.remove(), 1400);
  },
  /** It is this phone's turn: say so even if the player has looked away. */
  attention(text) {
    if (!document.hidden) return;
    document.title = `${text} | ${BRAND.name}`;
    try { if (navigator.vibrate && profile.get().settings.vibrate) navigator.vibrate(120); } catch { /* not allowed */ }
  },
  /**
   * A finger on the 3D view. h.onMove gets { dx, dy } as fractions of the view and { px, py } in pixels, with the view's w and h.
   * h.onEnd(d, released) ends it; h.onKey(key) is the keyboard's way in. Returns a function that removes it all.
   */
  drag(h) {
    let on = null;
    const at = e => ({ dx: (e.clientX - on.x) / host.clientWidth, dy: (e.clientY - on.y) / host.clientHeight, px: e.clientX - on.x, py: e.clientY - on.y, w: host.clientWidth, h: host.clientHeight });
    const key = e => { if (!h.onKey || !h.enabled() || drawerOpen || !ui.banner.hidden || !ui.summary.hidden || typing(e)) return; if (h.onKey(e.key)) e.preventDefault(); };
    const down = e => { if (on || drawerOpen || !h.enabled() || (e.pointerType === 'mouse' && e.button !== 0)) return; on = { id: e.pointerId, x: e.clientX, y: e.clientY }; try { host.setPointerCapture(e.pointerId); } catch { /* not capturable */ } if (h.onStart) h.onStart(); e.preventDefault(); };
    const move = e => { if (!on || e.pointerId !== on.id) return; h.onMove(at(e)); e.preventDefault(); };
    const up = e => { if (!on || e.pointerId !== on.id) return; const d = at(e); on = null; try { host.releasePointerCapture(e.pointerId); } catch { /* already released */ } h.onEnd(d, e.type === 'pointerup'); };
    document.addEventListener('keydown', key); host.addEventListener('pointerdown', down); host.addEventListener('pointermove', move); host.addEventListener('pointerup', up); host.addEventListener('pointercancel', up);
    return () => { document.removeEventListener('keydown', key); host.removeEventListener('pointerdown', down); host.removeEventListener('pointermove', move); host.removeEventListener('pointerup', up); host.removeEventListener('pointercancel', up); };
  },
  /** One gesture for a whole stroke: pull down for power, slide sideways to steer, let go. */
  swing(h) {
    let p = 0, a = 0, keyPower = 0;
    return hud.drag({ enabled: h.enabled,
      onStart() { p = 0; a = 0; keyPower = 0; },
      onMove(d) { p = Math.min(1, Math.max(0, d.py / Math.min(280, d.h * 0.36))); a = Math.max(-22, Math.min(22, d.dx * 60)); h.onPull(p, a); },
      onEnd(d, released) { if (released && p >= 0.06) h.onRelease(p, a); else h.onCancel(); },
      onKey(k) {
        if (k === 'ArrowDown' || k === 'ArrowUp') { keyPower = Math.min(1, Math.max(0, keyPower + (k === 'ArrowDown' ? 0.05 : -0.05))); h.onPull(keyPower, 0); return true; }
        if ((k === 'Enter' || k === ' ') && keyPower >= 0.06) { const v = keyPower; keyPower = 0; h.onRelease(v, 0); return true; }
        if (k === 'Escape' && keyPower) { keyPower = 0; h.onCancel(); return true; }
        return false;
      } });
  },
};
document.addEventListener('visibilitychange', () => { if (!document.hidden) document.title = TITLE; });

// ---- the summary card (hud.summary): dark glass, gold trim, the leading side's colour glowing round it ----
/** Online, a finger on a counting card gives the reader this many seconds more, once (see summaryOpen). */
const READ_MORE = 10;
/** @type {{card: HTMLElement, spec: any, done: boolean, timer: any, tick: any, ro: any, draw: (() => void)|null}|null} the card up now */
let sum = null;
/** The glow is the side's colour, lifted when that is near black (Black in croquet) so it still shows. */
function glowOf(c) {
  const m = /^#([0-9a-f]{6})$/i.exec(c || ''); if (!m) return '#ffd23c';
  const n = parseInt(m[1], 16), lum = (0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
  return lum < 0.15 ? '#c9cbd6' : c;
}
/** The transform that puts the card where the corner map is (null when the map is not on screen). */
function onMap(card) {
  const m = ui.map; if (m.hidden || !m.clientWidth) return null;
  const a = m.getBoundingClientRect(), b = card.getBoundingClientRect(); if (!b.width || !b.height) return null;
  return `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${a.width / b.width}, ${a.height / b.height})`;
}
function summaryOpen(spec) {
  summaryShut();
  if (gone) return null;   // the banner saying who left is the one thing on screen
  closeDrawer(); clearTimeout(toastTimer); ui.toast.hidden = true;   // the card says it all; a toast would show through the glass
  const box = ui.summary, card = el('section', 'sum-card'), motion = !reduceMotion() && !!card.animate;
  for (const a of box.getAnimations ? box.getAnimations() : []) a.cancel();
  box.textContent = ''; box.className = `summary${spec.canvas || spec.sticky ? ' sum-centre' : ''}`; box.hidden = false; ui.map.style.visibility = '';
  card.setAttribute('role', 'dialog'); card.setAttribute('aria-labelledby', 'sum-title');
  card.style.setProperty('--accent', glowOf(spec.accent));
  if (spec.canvas) card.classList.add('sum-map');
  if (spec.sticky) card.classList.add('sum-sticky');
  if (spec.canvas || (spec.art && spec.art.length)) card.classList.add('sum-pic');
  const head = el('header', 'sum-head');
  if (spec.kicker) head.append(el('p', 'sum-kicker', spec.kicker));
  const h = el('h2', 'sum-title', spec.title); h.id = 'sum-title'; head.append(h);
  if (spec.sub) { const p = el('p', 'sum-sub', spec.sub); p.id = 'sum-sub'; card.setAttribute('aria-describedby', 'sum-sub'); head.append(p); }
  card.append(head);
  if (spec.art && spec.art.length) {
    const art = el('figure', 'sum-art'), frames = el('div', 'sum-frames');
    for (const a of spec.art.slice(0, 2)) {
      const f = el('div', 'sum-frame'), im = el('img'), look = art(a.look); im.src = `art/players/${look}-hero.webp`; im.alt = a.name || ''; im.width = 600; im.height = 800; im.decoding = 'async';
      Object.assign(im.style, heroStyle(look)); f.append(im); frames.append(f);
    }
    art.append(frames); if (spec.ribbon) art.append(el('figcaption', 'sum-ribbon', spec.ribbon)); card.append(art);
  }
  let plan = null, cv = null;
  if (spec.canvas) { plan = el('div', 'sum-plan'); cv = el('canvas'); cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', spec.canvas.label || 'Map'); plan.append(cv); card.append(plan); }
  if (spec.rows && spec.rows.length) {
    const rows = el('div', spec.rows.length > 2 ? 'sum-rows sum-rows-2' : 'sum-rows');
    for (const r of spec.rows) {
      const row = el('div', 'sum-row'), d = el('span', 'dot'), who = el('span', 'sum-who'); d.style.background = r.color;
      who.append(el('b', null, r.name)); if (r.note) who.append(el('small', null, r.note));
      row.append(d, who, el('strong', null, String(r.value))); rows.append(row);
    }
    card.append(rows);
  }
  if (spec.foot) card.append(el('p', 'sum-foot', spec.foot));
  const act = el('footer', 'sum-actions');
  /** @type {any} */ const s = { card, spec, done: false, timer: 0, tick: 0, ro: null, draw: null };
  if (spec.sticky) for (const a of spec.actions || []) act.append(btn(a.primary ? 'cta' : 'act', a.label, a.onClick));
  else {
    const secs = Math.max(1, spec.seconds ?? 5);
    const ring = el('div', 'sum-count'); ring.setAttribute('aria-hidden', 'true'); ring.style.setProperty('--secs', `${secs}s`);
    ring.innerHTML = '<svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="15.5"/><circle class="sum-left" cx="18" cy="18" r="15.5" pathLength="100"/></svg>';
    const num = el('b', null, String(secs)); ring.append(num);
    act.append(ring, btn('cta sum-go', 'Continue', () => summaryFinish(s)));
    let end = performance.now() + secs * 1000;
    s.tick = setInterval(() => { num.textContent = String(Math.max(0, Math.ceil((end - performance.now()) / 1000))); }, 200);
    s.timer = setTimeout(() => summaryFinish(s), secs * 1000);
    // a shared phone: no countdown, the card waits for Continue (spec.hold)
    const hold = () => { if (s.done || !s.tick) return; clearTimeout(s.timer); clearInterval(s.tick); s.tick = 0; ring.remove(); };
    // online: someone reading the card (a finger on it, or a scroll to the part below the fold) gets READ_MORE seconds more, once. Never
    // longer: nothing is played on this phone, a bot's shot included, until the card closes, and the other phones may be waiting on it
    const more = () => {
      if (s.done || !s.tick) return;
      end = Math.max(end, performance.now()) + READ_MORE * 1000; clearTimeout(s.timer); s.timer = setTimeout(() => summaryFinish(s), end - performance.now());
      const arc = /** @type {SVGElement} */ (ring.querySelector('.sum-left')); if (arc) { arc.style.animation = 'none'; void ring.getBoundingClientRect(); arc.style.animation = `sum-count ${((end - performance.now()) / 1000).toFixed(1)}s linear forwards`; }
    };
    if (spec.hold) hold(); else { card.addEventListener('pointerdown', more, { once: true }); card.addEventListener('scroll', more, { once: true }); }
  }
  card.append(act); box.append(card); sum = s;
  if (cv) {
    s.draw = () => {
      const w = cv.clientWidth, hh = cv.clientHeight, r = window.devicePixelRatio || 1; if (!w || !hh) return;
      if (cv.width !== Math.round(w * r) || cv.height !== Math.round(hh * r)) { cv.width = Math.round(w * r); cv.height = Math.round(hh * r); }
      const g = cv.getContext('2d'); g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, hh); spec.canvas.draw(g, w, hh);
    };
    s.draw();
    if (window.ResizeObserver) { s.ro = new ResizeObserver(() => s.draw()); s.ro.observe(plan); }
  }
  if (motion) {
    box.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
    const from = spec.canvas && spec.canvas.fromMap ? onMap(card) : null;
    if (from) { // the map grows out of the corner to the middle of the screen
      ui.map.style.visibility = 'hidden';
      card.animate([{ transform: from, opacity: 0.75 }, { transform: 'none', opacity: 1 }], { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' });
      for (const c of card.children) if (c !== plan) c.animate([{ opacity: 0 }, { opacity: 0, offset: 0.55 }, { opacity: 1 }], { duration: 420 });
    } else card.animate([{ opacity: 0, transform: 'translateY(-14px) scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 280, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }
  const f = card.querySelector('.sum-go') || card.querySelector('.cta') || card.querySelector('button');
  if (f instanceof HTMLElement) f.focus({ preventScroll: true });
  return { redraw() { if (sum === s && s.draw) s.draw(); } };
}
/** Continue (or the countdown): close the card and tell the game, once. */
function summaryFinish(s) {
  if (s.done) return;
  s.done = true; summaryClose(s, true);
  if (s.spec.onDone) s.spec.onDone();
}
/** Take the card down now, without telling the game (hud.summary(null)). A card already on its way out finishes its exit. */
function summaryShut() { if (sum && !sum.done) { sum.done = true; summaryClose(sum, false); } }
function summaryClose(s, animate) {
  clearTimeout(s.timer); clearInterval(s.tick); if (s.ro) s.ro.disconnect();
  const box = ui.summary, card = s.card;
  const finish = () => { if (sum !== s) return; sum = null; box.hidden = true; box.textContent = ''; ui.map.style.visibility = ''; };
  if (!animate || reduceMotion() || !card.animate) { finish(); return; }
  card.style.pointerEvents = 'none';
  const to = s.spec.canvas && s.spec.canvas.fromMap ? onMap(card) : null, dur = to ? 340 : 200;   // back down into the corner map
  const an = card.animate([{ transform: 'none', opacity: 1 }, { transform: to || 'translateY(-10px) scale(.97)', opacity: to ? 0.7 : 0 }], { duration: dur, easing: 'cubic-bezier(.4,0,.6,1)', fill: 'forwards' });
  if (to) for (const c of card.children) if (!c.classList.contains('sum-plan')) c.animate([{ opacity: 1 }, { opacity: 0, offset: 0.4 }, { opacity: 0 }], { duration: dur, fill: 'forwards' });
  box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: dur, fill: 'forwards' });
  an.onfinish = finish; setTimeout(finish, dur + 300);   // and if the animation never reports back (a hidden tab), anyway
}
document.addEventListener('keydown', e => {
  if (!sum || sum.done || sum.spec.sticky || (e.key !== 'Escape' && e.key !== 'Enter')) return;
  if (e.key === 'Enter' && e.target instanceof HTMLElement && e.target.closest('button') && sum.card.contains(e.target)) return;   // the button's own click
  e.preventDefault(); e.stopImmediatePropagation(); summaryFinish(sum);
});

// ---- the drawer: everything secondary is one tap away and hidden until asked for ----
function openDrawer(kind) {
  drawerOpen = kind; ui.drawer.hidden = false; ui.drawerBody.textContent = '';
  ui.more.setAttribute('aria-expanded', 'true');
  for (const b of document.querySelectorAll('[data-drawer]')) b.setAttribute('aria-selected', String(b.dataset.drawer === kind));
  if (kind === 'how') {
    const ol = el('ol', 'how'); for (const [a, b, pics] of data.howTo) {
      const li = el('li'); li.append(el('b', null, a + ' '), b);
      if (pics && pics.length) { const row = el('span', 'how-pics'); for (const n of pics) { const im = /** @type {HTMLImageElement} */ (el('img')); im.src = `art/teach/${n}.webp`; im.alt = ''; im.width = 320; im.height = 320; im.loading = 'lazy'; row.append(im); } li.append(row); }
      ol.append(li);
    } ui.drawerBody.append(ol);
    if (game && game.court) { const ct = courtOf(game.id, game.court); ui.drawerBody.append(el('p', 'muted', `Court: ${ct.name}, ${ct.surface.toLowerCase()} (${ct.pace.toLowerCase()}).`)); }
    if (online) ui.drawerBody.append(el('p', 'muted', `Room ${online.code}. Everyone takes their turn on their own phone, and you see each one as it was played.`));
    ui.drawerBody.append(el('p', 'credits', creditsLine()));
  }
  if (kind === 'scores') {
    if (data.sub) ui.drawerBody.append(el('p', 'muted', data.sub));
    for (const s of data.stats) { ui.drawerBody.append(el('h3', null, s.title)); const t = el('div', 'rows'); for (const r of s.rows) { const row = el('div', 'row'); const d = el('span', 'dot'); d.style.background = r.color; row.append(d, el('b', null, r.name)); for (const c of r.cells) if (c) row.append(el('span', null, c)); t.append(row); } ui.drawerBody.append(t); }
  }
  if (kind === 'log') { if (!data.log.length) ui.drawerBody.append(el('p', 'muted', 'Nothing yet.')); const ul = el('ul', 'log'); for (const l of data.log) ul.append(el('li', null, l)); ui.drawerBody.append(ul); }
}
function closeDrawer() { drawerOpen = null; ui.drawer.hidden = true; ui.more.setAttribute('aria-expanded', 'false'); }
for (const b of document.querySelectorAll('[data-drawer]')) b.onclick = () => openDrawer(b.dataset.drawer);
ui.more.onclick = () => (drawerOpen ? closeDrawer() : openDrawer('scores'));
$('#drawer-close').onclick = closeDrawer;
document.addEventListener('keydown', e => { if (e.key === 'Escape' && drawerOpen) closeDrawer(); });
// The corner map sits under the score chips however many rows they wrap to (four long names on a small phone): --top-h is the
// height of the bar across the top, kept current as it changes.
// (the chips and the row above them only: a toast under them comes and goes without moving the map)
{ const row = $('.top-row', play), put = () => play.style.setProperty('--top-h', `${Math.ceil(Math.max(row.getBoundingClientRect().bottom, ui.score.getBoundingClientRect().bottom))}px`);
  if (window.ResizeObserver) { const ro = new ResizeObserver(put); ro.observe(row); ro.observe(ui.score); } window.addEventListener('resize', put); put(); }
function paintMap() {
  const c = ui.map, r = window.devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight; if (!w || !h) return;
  if (c.width !== Math.round(w * r) || c.height !== Math.round(h * r)) { c.width = Math.round(w * r); c.height = Math.round(h * r); }
  const g = c.getContext('2d'); g.setTransform(r, 0, 0, r, 0, 0); if (data.mapDraw) data.mapDraw(g, w, h);
}
ui.mapBtn.onclick = () => { data.mapOn = !data.mapOn; ui.map.hidden = !data.mapOn; ui.mapBtn.setAttribute('aria-pressed', String(data.mapOn)); if (data.mapOn) paintMap(); };
const leaving = () => !game || gone || game.phase === 'over' || confirm(!online ? 'Leave this match? It is saved: carry it on from the Play screen.'
  : online.room && online.room.game === 'croquet' ? 'Leave this match? A bot will play for you, and you can come back.' : 'Leave this match? The others cannot finish it without you.');
const exit = () => (online ? leaveRoom() : quit());
$('#btn-quit').onclick = () => { if (leaving()) exit(); };

// ---------------------------------------------------------------- start and stop a match
/** more, for croquet: { mode: 'teams' | 'race', bots: the seats a bot plays }. */
function begin(kind, players, net, court, more = {}) {
  if (!ensureStage()) { notice = 'This browser cannot show the 3D view, so a match cannot start here.'; renderHome(); return; }
  hideMenus(); play.hidden = false; document.documentElement.classList.add('playing'); window.scrollTo(0, 0);
  stage.show(); stage.resize();
  // nothing from the last match may show in this one, not even for a frame: its score, its turn, its buttons
  data.log = []; data.stats = []; data.sub = ''; hud.score([]); hud.turn(null); hud.hint(''); hud.actions([]); hud.power(null);
  hud.banner(null); hud.summary(null); hud.map(null); hud.pop(null); hud.bumper(null); closeDrawer(); ui.toast.hidden = true;
  // the seat is who a player is; two players with the same name are told apart by their colour (lib/names.js)
  const about = { game: kind, court: cleanCourt(kind, court), players: players.map(p => ({ name: p.name, look: p.look })), mode: kind === 'croquet' ? (more.mode === 'teams' ? 'teams' : 'race') : '', bots: kind === 'croquet' ? more.bots || [] : [] };
  const tags = players.map((p, i) => (kind === 'bocce' ? seatTag(i, players.length >= 4 ? 4 : 2) : COLORS[i].name));
  players = shownNames(players.map(p => p.name), tags).map((name, i) => ({ ...players[i], name }));
  // a match on this phone alone is saved as it goes (a room keeps an online one); a new one takes the old one's place
  const local = !net, keep = local ? { handoff: true, onSave: snap => matches.put(about, snap), resume: more.resume || null } : {};
  if (local && !more.resume) matches.drop();
  const people = players.length - (kind === 'croquet' ? new Set(more.bots || []).size : 0);
  const seats = net ? net.mine : [0];   // the seats this phone's player holds: their own online, the first on a shared phone
  const o = { stage, hud, players, net, onExit: exit, court: cleanCourt(kind, court), ...keep, onResult: r => { if (local) matches.drop(); noteResult(r, seats, court, people); } };
  game = kind === 'bocce' ? createBocce({ ...o, mode: players.length >= 4 ? 4 : 2, pattern: { teams: [...new Set(seats.map(i => i % 2))], id: profile.get().gear.pattern } }) : createCroquet({ ...o, mode: more.mode === 'teams' ? 'teams' : 'race', bots: more.bots || [], mallet: { seats, ...malletColors(profile.get()) } });
  window.__game = game; window.__stage = stage;   // test hooks
  count.hit('play');
  if (location.hash !== '#play') history.pushState(null, '', '#play');
}
/**
 * Test hook: start a match on this phone without the home screen, e.g. __play('croquet', [{ name: 'Ann', look: 'polo' }, { name: 'Brad', look: 'brad' }], 'yard').
 * more, for croquet: { mode: 'teams', bots: [1, 3] } (a race with no bots without it).
 */
window.__play = (kind, players, court, more) => { if (game) { game.dispose(); game = null; } begin(kind, players, null, court, more); };
/** Carry on the match saved on this phone, from the lie after its last scored shot. */
function carryOn() {
  const r = matches.get(); if (!r) { renderHome(); return; }
  begin(r.game, r.players, null, r.court, { mode: r.mode, bots: r.bots, resume: r.snap });
}
function startLocal() {
  const n = localCount(), people = setup.players.slice(0, n).map((p, i) => ({ name: cleanName(p.name, DEFAULT_NAMES[i]), look: p.look }));
  if (!teamsPicked()) return begin(setup.game, people, null, setup.court[setup.game], { mode: 'race' });
  // Teams on one phone: the people first, then a bot for every ball left over
  const bots = []; for (let i = n; i < setup.balls; i++) bots.push(i);
  begin('croquet', withBots([...people, ...bots.map(() => null)]), null, setup.court.croquet, { mode: 'teams', bots });
}
function startOnline() {
  const { room, seat } = online, person = (p, i) => ({ name: cleanName(p.name, DEFAULT_NAMES[i]), look: cleanLook(p.look, i) });
  const bots = room.game === 'croquet' && Array.isArray(room.bots) ? room.bots : [];   // the seats a bot plays: the ones nobody took, and the ones whose player has walked out
  profile.update(p => addFriends(p, room.players.filter(q => q.seat !== seat).map(q => q.name), room.game, Date.now()));   // Social: who you played with lately
  if (room.game === 'croquet' && room.mode === 'teams') {
    // one player for every seat: the person in it, or a bot in a seat nobody took (a seat on room.bots that a person holds is theirs, with a bot playing it for now)
    const players = withBots(Array.from({ length: room.seats }, (_, i) => { const p = room.players.find(q => q.seat === i); return p ? person(p, i) : null; }));
    begin('croquet', players, { mine: [seat], send: sendMove }, room.court, { mode: 'teams', bots });
  } else {
    // the players in seat order. A seat given back before the start leaves a gap, so this phone's place is its place in that order, not its seat number
    const order = room.players.slice().sort((a, b) => a.seat - b.seat), at = order.findIndex(p => p.seat === seat);
    const place = online.place = order.some((p, i) => p.seat !== i) ? Object.fromEntries(order.map((p, i) => [p.seat, i])) : null;
    // the room hears every move by seat number, a bot's too
    const send = place ? ev => sendMove(Number.isInteger(ev.by) && order[ev.by] ? { ...ev, by: order[ev.by].seat } : ev) : sendMove;
    begin(room.game, order.map(person), { mine: [at < 0 ? seat : at], send }, room.court, { mode: 'race', bots: place ? bots.map(b => place[b]) : bots });
  }
  if (pending.length) game.remote(pending.splice(0));
  if (room.game === 'croquet' && bots.includes(seat)) comeBack();   // a bot has this player's ball: say they are back
}
function quit() {
  if (game) { game.dispose(); game = null; window.__game = null; }
  hud.actions([]); hud.power(null); hud.hint(''); hud.turn(null); hud.score([]); hud.banner(null); hud.summary(null); hud.pop(null); hud.bumper(null); closeDrawer(); document.title = TITLE;
  if (location.hash === '#play') history.replaceState(null, '', location.pathname + location.search);
  showMenus(); if (shell.current !== 'play') shell.show('play'); else renderHome();
}
window.addEventListener('popstate', () => {
  if (!game || location.hash === '#play') return;
  // the Back button or a back swipe in the middle of a match: ask first, as the close button does
  if (leaving()) exit(); else history.pushState(null, '', '#play');
});
if (location.hash === '#play') history.replaceState(null, '', location.pathname + location.search);

// back on the page with a room still open on this phone: walk straight back into it
const seatSaved = loadSeat();
if (seatSaved && joinCode === seatSaved.code) { joinCode = ''; history.replaceState(null, '', location.pathname); }   // the invite to the room this phone is already in
function findingScreen(v) {
  const box = el('section', 'm-card lobby'); box.append(picture(finding.tries ? 'reconnecting' : 'finding-match'), el('h1', null, finding.tries ? 'Reconnecting to your match' : 'Finding your match'), el('p', 'lede', finding.tries ? 'No connection yet. Trying again every few seconds.' : `Room ${finding.code}`));
  box.append(btn('link', 'Forget this match and start over', () => { clearSeat(); finding = null; renderHome(); })); v.append(box);
}
function rejoin(tries = 0) {
  const saved = loadSeat();
  if (online || game || !saved) { finding = null; return; }
  finding = { code: saved.code, tries }; if (shell.current !== 'play') shell.show('play'); else renderHome();
  api.poll(saved.code, 0).then(
    r => { if (online || game || !loadSeat()) return; finding = null; enterRoom({ ...saved, room: r.room }); if (!game) renderHome(); },
    err => { if (online || game || !loadSeat()) { finding = null; return; } if (err && err.code === 'no-room') { clearSeat(); finding = null; notice = 'That match has closed.'; renderHome(); } else setTimeout(() => rejoin(tries + 1), 3000); });
}
// (a croquet match this player walked out of waits on the home screen for them to ask)
applyProfile(); showMenus();
count.hit('open');
document.addEventListener('visibilitychange', () => { if (!document.hidden) count.hit('open'); });   // a page kept open and come back to the next day
if (seatSaved && !seatSaved.left && !joinCode) rejoin(); else renderHome();
