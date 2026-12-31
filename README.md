# BackYard Bocce & Croquet

Bocce and nine-wicket croquet in 3D, played against friends who are somewhere else. Everyone uses their own phone:
one person starts a room, texts the link, and each player takes their turns from wherever they are.
Sharing one phone in the same place is still there as an option, but it is not the main mode.
Live at https://3d-bocce-croquet-game.netlify.app/

Created by **Matthew Norris**. Contributors: **Coop Da Scoop**, **MegaWattMatt**.

## The games

| | Bocce | Croquet |
|---|---|---|
| Players | 1 v 1 (two phones) or 2 v 2 (four phones, two balls each) | Teams: 4, 6 or 8 balls, with a bot in every seat a friend does not take. Race: 2 to 4 players, and four play 2 v 2 doubles, Blue & Black against Red & Yellow. Blue, Red, Black, Yellow, Green, Orange, Purple, Pink |
| Field | 50 ft by 12 ft court with boards | 55 ft by 27 ft 6 in lawn, nine wickets, two stakes; the beach club's is closed in by a 6 in concrete curb |
| Turns | The team that is not closest (OUT) throws until it gets inside or runs out | One shot; a wicket (once the ball stops clear through) or the far stake adds one, and never more than one. A ball that hits the far stake is set a mallet head to its left, facing home. A ball off the lawn ends the turn. Before wicket 1 a hit earns nothing. Hit another ball and pick one of four: send it away with a foot on your own ball, send it with no foot so both roll (either send is your shot), or set up a mallet head from it or play from where you stopped (and take one shot). Each other ball earns that once in a turn |
| Win | First to 11 | Teams: the order the balls reach the far stake sets the partners (first with last, second with second to last). A ball that hits the home stake after all 14 wickets is out, and the first pair with both balls out wins. Race: first to hit the home stake after all 14 wickets; in doubles, the first side with both balls home |

Controls. Bocce: pull down on the 3D view for power, slide sideways to aim, let go. Croquet: aim first (drag left or right; the next
wicket starts centred), then tap Set power, pull down and let go. Lean the pull off the line and the ball curls the other way. After a hit, four buttons give the choice: Send, foot on; Send, no foot;
Mallet head away; Play it here. For a mallet head, drag to pick the side of the other ball, then tap Aim from here.
A compass and a numbered map show where the next wicket is. When every ball has had a turn, a card shows the standings and the
map for five seconds.
Distances show in feet and inches, speeds in mph. The scoreboard, key moments and how-to sit behind the menu button.

## How playing apart works

- A room is a five-character code kept by one Netlify Function (`/api/room`) in Netlify Blobs. A match waits 14 days for its next
  move; a room nobody starts closes 3 days after the last person joined. No accounts.
- Each stroke or throw travels as its aim, its power and the lie it left. The other phones replay it, then take the sender's lie as the
  truth, so small differences between phones cannot build up.
- A phone's moves reach the room one at a time, in the order they were made, also after a dropped connection. A move the room has
  already played on past is dropped, and the room's own moves put that phone right.
- Closing the page and coming back on the same phone walks straight back into the match.
- Croquet bots: in a Teams game a bot plays every seat nobody took, and in any croquet match a bot takes the ball of a player who
  leaves. One phone plays all the bots: the lowest seat that still has a person in it. The player who left sees
  "Your croquet match is still going" on the home screen and can take the ball back with Rejoin your match.
- Croquet rules carry a version number (`sims/common/version.js`). A phone on an older page is told to reload, and a room started
  under older rules is not carried on.

## Layout

| Path | What |
|---|---|
| `index.html`, `app.css`, `app.js` | Page, styles, home screen, room lobby and on-court HUD |
| `ui/` | The menus: shell (top bar, five tabs, sheet), the 3D home scene, the screens behind the tabs, their styles |
| `netlify/functions/room.mjs`, `lib/net.js` | The room server and its browser client |
| `netlify/lib/rooms.mjs`, `netlify/functions/sweep.mjs` | How long a room lives, how its record is kept small, and the daily clear-out of rooms that are over |
| `lib/stage.js`, `lib/figure.js` | three.js stage and the player figure |
| `lib/tally.js`, `lib/count.js`, `netlify/functions/count.mjs` | Counting players and rooms with no names; `npm run stats` prints the report |
| `lib/units.js` | Metres and m/s inside, ft/in and mph on screen |
| `sims/common/world.js` | Deterministic ball physics: flight, roll, slope, side spin (croquet), collisions, wickets, stakes, boards |
| `sims/bocce/` | `rules.js` (in/out turn engine, scoring), `court.js`, `game.js` (3D) |
| `sims/croquet/` | `rules.js` (shots, the choice after a hit, once per turn, partners, doubles, out), `course.js` (the lawns, the curb, wicket order), `shots.js` (placing a ball, the two sends, playing a move), `bot.js` (how a bot picks its shot), `stance.js` (how the striker stands and swings), `summary.js` (the round card), `game.js` (3D) |
| `scripts/` | `build.mjs` (the production build), `dev-server.mjs` (local server with rooms), `preview.html` (one game on a bare page, for scripted checks) |
| `test/` | Unit tests for units, both rule engines, the croquet shots and bot, the room server and its client, and the physics |

## Commands

```powershell
# from the repo folder
npm ci
npm run check        # lint, typecheck, tests, production build into dist\
```

Local preview with rooms working, nothing to sign in to: `npm run dev` and open http://127.0.0.1:8888/ (use http://localhost:8888/ in a
second tab to act as a second phone, and a private window for a third). It runs the real room function with the rooms kept in memory,
answers this computer only, and forgets the rooms when it stops. `netlify dev --port 8888 --dir .` still works too.

## Release

Pushing to `main` on `pipingtoolset/3d-bocce-croquet-game` runs CI and then the Deploy workflow, which publishes `dist` to the Netlify
project `3d-bocce-croquet-game`. The workflow needs two repository secrets, `NETLIFY_AUTH_TOKEN` and `NETLIFY_SITE_ID`; without them it skips the
deploy step with a notice. By hand:

```powershell
npm run build; netlify deploy --prod --dir dist --no-build --functions netlify/functions
```

## Third-party

three.js (MIT), copyright three.js authors: `lib/vendor/THREE-LICENSE.txt`. Archivo typeface (SIL Open Font License 1.1): `fonts/OFL.txt`.
The full list is `THIRD-PARTY-NOTICES.md`; players see it as `licenses.html`.
