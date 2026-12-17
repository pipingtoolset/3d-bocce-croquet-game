// Which edition this build is. The website ("web") plays both games and talks to the room server on its own site. The
// phone app ("app", built by `npm run build:app` into dist-app for the store wrapper) ships croquet first, as the launch
// plan has it: bocce follows as an update to the same app. Its pages are served from inside the app (capacitor://localhost
// on iPhone, https://localhost on Android, Capacitor's defaults), so it reaches the rooms by the site's full address.
// scripts/build.mjs sets __EDITION__; anything not built by it (the dev server, the tests) is the website.
/* global __EDITION__ */

/** The site that answers /api/room, for a build that does not live on it. */
export const SITE = 'https://3d-bocce-croquet-game.netlify.app';
/** @type {'web' | 'app'} */
export const EDITION = typeof __EDITION__ !== 'undefined' && __EDITION__ === 'app' ? 'app' : 'web';
/** The games an edition offers, in the order the menus show them. */
export const gamesOf = edition => (edition === 'app' ? ['croquet'] : ['croquet', 'bocce']);
export const GAMES_ON = gamesOf(EDITION);
/** Where the room server is: the page's own site on the web, the site by name inside the app. */
export const apiBase = edition => (edition === 'app' ? SITE : '');
export const API = apiBase(EDITION);
