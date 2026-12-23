# BackYard Bocce & Croquet: project instructions

How to work here (branches, pull requests, what never goes in this public repo, how to report): @docs/working-with-claude.md

## What it is
- 3D bocce and nine-wicket croquet, played mostly on iPhones by friends who are in different places, each on their own phone.
- Sharing one phone is a side option only. Never present it as the main way to play.
- **Live:** https://3d-bocce-croquet-game.netlify.app/
- **Repo:** public, `pipingtoolset/3d-bocce-croquet-game`, branch `main`
- **Local:** the main checkout of this repo, under `C:\dev\projects`. Run every command below from the repo folder.
- **Netlify:** site `3d-bocce-croquet-game` (ID `3802d4df-eff0-48ad-9bda-37b8bc19fbd2`) on the Flexible Piping Solutions team.

## Release rules
- **A push to `main` is a production release.** GitHub's Deploy workflow publishes it. Always publish a preview first and ask Matthew before pushing.
- Preview from the repo folder:
  ```powershell
  npm run check; netlify deploy --dir dist --no-build --functions netlify/functions --site 3802d4df-eff0-48ad-9bda-37b8bc19fbd2
  ```
- Commits are authored as MegaWattMatt with the GitHub no-reply address; the repo's git config already does this. Never put a personal email in the public history.
- End every commit with the Co-Authored-By line.
- Credits everywhere (app, README, package.json): created by Matthew Norris; contributors Coop Da Scoop and MegaWattMatt.

## Build and test
- `npm run check` runs lint, typecheck, the Node tests and the esbuild build into `dist`. It must pass before any deploy.
- `npm run build:app` builds the phone app's edition into `dist-app` (`lib/edition.js`, set by `scripts/edition-define.mjs`): croquet only, as the launch plan ships it (bocce follows as an update to the same app), every file bundled, the rooms reached at the site's full address, and nothing counted. A bocce invite opened in it gives the seat back and points to the website. The room server answers the app's pages only from `APP_ORIGINS` in `netlify/lib/cors.mjs` (Capacitor's defaults: `capacitor://localhost`, `https://localhost`); change that list if the wrapper serves from elsewhere. `test/edition.test.js` holds it.
- The phone app's wrapper is Capacitor 8 (`capacitor.config.json`, `android/`; chosen 2026-12-18, Android first). `npm run app:android` builds the app edition and copies it into the Android project (`cap sync`); the copied pages are not kept in git. Capacitor 8 because it runs on Node 22 like the rest of the build (9 needs Node 24).
  - The "Android test build" workflow (`.github/workflows/android.yml`) builds a debug APK on every push and keeps it with the run for 30 days (`backyard-croquet-debug-apk`). It needs no store account, no secret and no Android Studio. Each run signs with its own throwaway debug key, so remove the old test app before installing a newer one.
  - The app id `com.backyardbocce.app` is a placeholder until the company and the store name are settled; it can change freely until the first store upload, never after. It is set in `capacitor.config.json`, `android/app/build.gradle` and `android/app/src/main/res/values/strings.xml`, and the Java folder is named after it.
  - Never commit a keystore or `google-services.json`: `android/.gitignore` refuses `*.jks` and `*.keystore`. `test/wrapper.test.js` holds this, the name, `dist-app` and the Android origin being in `APP_ORIGINS`.
  - The launcher icon on Android 8 and later is an adaptive icon: Matthew's hoop and ball of 2026-12-18 (`ic_launcher_foreground.png`, the art inside the middle 56 percent so no mask trims it) on the green `ic_launcher_background`. The plain `ic_launcher.png` and `ic_launcher_round.png` for older phones are still cut from `store/app-icon-1024.png` whole. The opening screen is the plain dark colour; `store/splash-1024x1536.png` is not used yet.
- Local preview with online rooms working: `npm run dev` (`scripts/dev-server.mjs`, port 8888: the real room function with rooms kept in memory, this computer only).
- To test two phones on one computer, open `http://127.0.0.1:8888` in one tab and `http://localhost:8888` in another: each address keeps its own saved seat. Use a private window for a third phone.
- Stop the dev server when a test is done. A copy left running keeps the room function it started with, and the next test talks to it.
- The preview pane runs animation at about 2 fps. Scripted tests fast-forward instead:
  - `window.__game.tick(seconds)`
  - `window.__game.throw(power, aim, loft)` for bocce, `window.__game.stroke(power, aim)` for croquet
  - croquet also has `choose('foot' | 'roll' | 'mallet' | 'lie')` after a hit, `place(sideDegrees)` for the mallet-head step, `put(id, x, z)` to set a ball down, and `bots` (the seats a bot plays)
  - `scripts/preview.html?game=croquet&mode=teams&players=6&bots=1,2,3` starts one game on a bare page (`&looks=ari,polo` picks the players, by seat)
  - `window.__stage` exposes the renderer, for draw-call counts.
  - `window.__stage.loseContext()` takes the 3D view away as a phone short of memory does, and `restoreContext()` gives it back; `window.__stage.lost` says which. Each event lands a moment after the call.
- `test/croquet-online.test.js` runs the whole croquet game under Node with a stand-in screen (no browser): one phone in an online match, fed the room's news through `remote()`, its clock run with `tick()`. Add a case there when the online handling in `sims/croquet/game.js` changes.
- Headless tests can't judge feel. Real-finger testing on iPhones is Matthew's and Cooper's.

## Home screen and menus
- The page opens on the menus (`#home`), bright, over the live 3D yard. `ui/shell.js` draws the top bar (your face and name, the settings gear), the screen in view and the five tabs fixed along the bottom: Shop, Equipment, Play, Leaders, Social. Styles are in `ui/menu.css`, scoped to `.home`; the match HUD keeps its dark glass.
- One 3D view for the whole app (`Stage` in `#stage`). Behind the menus it shows the home scene (`ui/home3d.js`): the player's own look standing in Coop's backyard with a mallet, idling at about 30 frames a second. `html.menu` hides the match HUD. A match throws the home scene away and builds its own yard; leaving a match builds it again.
- A browser that cannot make the 3D view gets `html.no3d`: a painted lawn and the player's hero art. `?no3d` in the address forces it, for testing.
- Play screen: PLAY opens the New game sheet (game, court, mode) and its button starts a room to invite friends. Four tiles: Croquet and Bocce open the same sheet on that game, Croquet practice starts a croquet Teams match against bots on this phone (practice is croquet only, whatever game is picked), Join asks for a room code. Sharing one phone is inside the sheet, closed by default, and its start button names the size it starts ("· 1 v 1"), which is picked apart from the size of an online room. A phone that has never picked a game starts on croquet.
- A match on this phone alone (shared or practice) is saved in `sf.match` (`lib/localmatch.js`) after every scored shot and every change of ends, never mid-roll. The Play screen then shows Carry on and Discard. Points are added once, as the last ball of a frame is scored: a reload during the frame card or the walk shows the result again and never scores it twice. Winning, Discard or starting another local match removes it; leaving keeps it. `cleanMatch` drops a record that is old, edited or cut short. Online matches are kept by the room, not here. `test/localmatch.test.js` holds it, with the December 17 playtest's frame-scoring fixture.
- Players who share a name (case and spaces aside, a blank shown as "Player 1" included) are shown with their colour everywhere: "Player 1 (Red)" (`lib/names.js`, applied in `begin()` in `app.js`). The seat is the player; the name is only how they are shown. A long name shortens on screen, its tag never does.
- A phone shared by people asks "Pass to <name>" and waits for Ready whenever the player changes (`handoff` in both games, `hud.handoff`), and the summary cards wait for Continue instead of counting down. Online they count down as before; a touch or a scroll on a card adds 10 seconds once (`READ_MORE`), never more, because nothing on that phone is played, a bot's shot included, until it closes.
- The lobby, an invite (`?join=CODE`) and "finding your match" are all drawn on the Play screen. Tapping your name opens the sheet for your name and player.
- The menus never show a currency, a loot bag, a stat upgrade, a price or a stranger to play. Decided 2026-12-15; what a purchase unlocks is not settled.
- The version shown in Settings is `APP_VERSION` in `sims/common/version.js`; `test/version.test.js` keeps it equal to `package.json`.

## Game rules as built
- **Units:** feet and inches, mph. Never metric on screen.
- **Bocce:**
  - 1 v 1 or 2 v 2 (two balls each), in-ball / out-ball turn order, first to 11.
  - The frame winner throws the pallino from the other end.
  - Loft builds while the finger holds the power steady after setting it.
  - The turn banner keeps who throws next apart from who holds the point: "Pass to Red · 3 balls left · Green has the point". "Throw again" is for the same thrower only; a team-mate taking over is a pass (`sims/bocce/turn.js`).
  - A ball that clears the boards is out of play.
- **Croquet:**
  - Nine wickets on a graded lawn. Eight colours in turn order: Blue, Red, Black, Yellow, Green, Orange, Purple, Pink.
  - Two games. **Teams** (the default): 4, 6 or 8 balls, and a bot plays every seat a person does not take. **Race**: 2 to 4 players, first to finish.
  - A Race of exactly four is 2 v 2 doubles (`doubles` in the match state): Blue & Black against Red & Yellow, fixed from the start. A ball that hits the home stake leaves the lawn, and the first side with both balls home wins. It plays by the same shot rules as every other croquet game. Teams is never doubles.
  - Aim and power are separate steps.
  - Side spin: a power pull that leans off the line curls the ball the other way, slingshot sense (pulled back to the right, it bends left). Nothing within 6° of straight, full at 30° (`spinFor` in `shots.js`); the arrow keys set it in the power step. A plain shot only: a send never curls. Curl per surface is `CURL` in `course.js`, worked in `World.turn` (`sims/common/world.js`): a full-spin full swing ends about 1 1/2 ft off line in Coop's grass and about 3 ft by the far end of the beach club. Spin 0 rolls bit-for-bit as before. `test/spin.test.js` holds it.
  - A wicket or the far stake gives one more shot, never more than one (USCA 6.1c: two wickets, or a wicket and the far stake, in one shot still give one).
  - A wicket counts once the ball stops clear through it (USCA 4.1, `CLEAR` in `rules.js`). A ball stopped in the jaws has `begun` it, and finishes it on the shot that leaves it clear (anyone's shot; the striker earns the bonus only for its own ball). Back out the front, it starts again.
  - A ball off the lawn ends the turn, wicket and all (USCA 8.1), unless the striker's ball had already hit another ball in that shot or the shot was a send. It still comes back a mallet head inside.
  - A ball that has not run wicket 1 may hit another but earns nothing for it (USCA 5.3).
  - The USCA American Six-Wicket rules (2024) were audited against the game on 2026-12-13. Only the four rules above were adopted; the nine-wicket course, the modes and everything below about a hit are Coop's and come first.
  - Hitting another ball gives a choice of four:
    - `Send, foot on`: the other ball is sent, the striker's ball stays. That is the shot.
    - `Send, no foot`: both balls roll. That is the shot.
    - `Mallet head away`: set the ball a mallet head from the one it hit, on any side, then one shot.
    - `Play it here`: one shot from where the ball stopped.
  - One hit a turn, for every player and every bot: only the first hit in a turn earns the choice. After it, hitting any ball (the same one or another, in any shot including a no-foot send) earns nothing, and running a wicket does not give another hit. Wickets still earn their shot. Ruled 2026-12-14; `CROQUET_VERSION` 5.
  - Teams: everyone plays alone as far as the far stake. The order the balls hit it sets the partners: first with last, second with second to last. A ball that hits the home stake after all 14 wickets is out, whoever knocked it there. The first pair with both balls out wins. A player may hold off a stake on purpose.
  - In Coop's backyard a ball that leaves the lawn comes back a mallet head inside the boundary.
  - Coop's backyard is graded: a 1 percent cross-fall and low mounds (`height` in `sims/croquet/course.js`), so a ball bends downhill as it slows. A bot reads the slope as a person reads a putt (2026-12-17, Coop's ask): its shot at its wicket or a stake is aimed off by however far the ball would drift, found by rolling the ball on the bare lawn and correcting the aim up to four times until it passes within 3 mm of the middle (`aimThrough` in `bot.js`). Before, it aimed straight: of the wicket shots it weighed from the spots it lined up in all-bot games, 27 percent would have touched a wire with a perfect swing (0.1 percent after) and backyard games took 155 turns (104 after; the turf's 88). On the level turf the aim is straight, as before, to the bit.
  - On screen it is always "shot", "far stake" and "home stake".
  - Bots: `sims/croquet/bot.js` picks the shot (`botMove`). `swingError` puts a bell-shaped error on the swing (aim, pull and a little spin) with an 8 percent mishit, from `AIM_ERR`, `POWER_ERR`, `SPIN_ERR`, `MISHIT_ODDS` and `MISHIT` at the top of the file. Tuned 2026-12-13 to 10 percent fewer of the wickets, stakes and hits a bot sets out to make than the old flat swing; `test/croquet-bot.test.js` holds it between 5 and 15. The bot plans as if its aim were the old 1.2° (`PLAN_AIM_ERR`), weighs a pivot ball while its turn goes on, avoids leaving its ball near an opponent's when it ends, sends an opponent foot on or splits with no foot, and sends a stranded partner on.
    - Hits (2026-12-16, Coop asked why bots went out of their way to hit a ball): a hit is worth only what it leads to. `hitWorth` scores a shot that hits a ball by a quick look at the shot the hit earns (the mallet head, and a send for an opponent close to its own wicket), less `HIT_COST` (6, about 2 m of position), weighted by the odds of missing the ball (`hitOdds`, from the same 1.2° planning aim: sure up to about 14 ft). A shot that runs the bot's wicket or reaches its stake always comes before one that does not. A ball behind the bot (over 90° off its line) is tried only if the bot might send it. Measured in 36 all-bot Teams games: shots spent on a ball after wicket 1 on the way down 65 → 47 percent, on a ball over 45° off line 21 → 12 percent, games 129 → 110 turns. A bot works out a shot in about 4 ms on a laptop (27 ms at the 95th percentile, 83 at worst; it was 2, 7 and 26).
    - Teams, on the way down (2026-12-19, Coop: bots went well past their wicket for a ball on the way to the far stake): everyone plays alone as far as the far stake, and any ball may yet be a bot's partner. Until its own ball has hit the far stake a bot goes only for a ball on its way to where it lines up for its wicket (going by it adds at most 2 ft, or 15 percent of the trip: `alone` and `onWay` in `bot.js`), for the extra shot, and never sends. On the way back, with the teams set, it goes for balls and sends them as before. Race and doubles keep their shot choice (Coop, 2026-12-20): there every ball knows its opponents from the start, so a bot may push a little harder on the way down. In 24 all-bot games of each (Race of 2 or 3, and doubles) about one shot in three on the way down goes at a ball, and about twice a game a bot goes more than 5 ft past its wicket for one. Measured in 24 all-bot Teams games (12 on each lawn, 4, 6 and 8 balls): on the way down, shots spent on a ball 51 → 26 percent, on a ball past its wicket 157 → 14 (11 of them a ball in the jaws, the rest on the way back to a wicket the bot had overshot), sends 316 → 0; on the way back 37 → 41 percent, sends 232 → 256.
    - The same day the swing's aim and pull errors were widened by a fifth (`AIM_ERR` 2.9° → 3.48°, `POWER_ERR` 0.115 → 0.138): the shots a bot sets out to make got easier, so the same swing read only 4 percent fewer than the old one in the accuracy test (0.957). Now it reads 10 percent again (0.900), and all-bot games take about as long as before (97 turns in those 24 games, against 94; 79 without the widening). It is one swing for every game. The accuracy test plays Teams only; in Race and doubles, whose shots did not change, the same count went from 4 to 7 percent fewer (0.956 for a Race of 2, 0.937 for 3, 0.929 for doubles) to 10 to 12 percent (0.901, 0.888, 0.882), and all-bot games run a little longer (Race of 2 or 3: 35 → 40 turns, doubles 62 → 67). A bot works out a shot in about 3 ms (26 at the 95th percentile).
  - Both lawns are 55 ft by 27 ft 6 in (half tournament size plus 10 percent: `SCALE` in `sims/croquet/course.js`).
  - The beach club has a 6 in concrete curb instead of a boundary: balls bank off it (`CURB` in `course.js`), and the aim dots show the bank once the power is set, for a send too. No ball is ever set down in the concrete: for a send from a ball lying against the curb the aim steps round (`placeAgainst` in `shots.js`).
  - Coop's backyard: a player playing as Brad loses his 3rd and 13th turns to what Cooper's dogs left (`dogMess` in `rules.js`). Turns are counted per player as they begin, so the shots a wicket or a hit earns never move the count. A bot playing as Brad loses them too. Online it travels as a `forfeit` event.
  - First-game guide (`sims/croquet/coach.js`): five tips, each shown once on a phone, only on a shot its own player is making, never for a bot. Aim, power, the first wicket run and the first hit stand in the hint line above the buttons (the hit's follows the usual words); the turn passing is a pop card, held back while someone on the same phone is up next. A send and the mallet-head step keep their own hints. What was shown is kept in `localStorage` under `sf.coach.croquet`; with no storage (a private window, Node) the guide says nothing. It is presentation only: no match state, nothing sent to the room, no change to `CROQUET_VERSION`. `skipCoach()`, `resetCoach()` and `coachOn()` are there for a Settings switch; `window.__game.coach` shows `seen` and has `skip()`. `test/croquet-coach.test.js` holds it.
  - When every ball has had a turn (`round` in the match state) a card shows the standings and the plan of the lawn for 5 seconds (`sims/croquet/summary.js`, `roundEnd` in `game.js`). Nothing is played, by a person or a bot, until it closes.

## Online play
- A room has a 5-character code and an invite link (`?join=CODE`). It lives in `netlify/functions/room.mjs` with storage in Netlify Blobs; the browser side is `lib/net.js`.
- How long a room lasts (`netlify/lib/rooms.mjs`, tested in `test/rooms.test.js`; since 2026-12-17, it was 24 hours from the start before):
  - A started match waits **14 days for its next move** (`PLAY_MS`), counted from the last event the room stored, so a match in play never ends under its players. A finished match stays for a rematch just as long.
  - A room nobody has started closes **3 days** after the last person joined or gave a seat back (`LOBBY_MS`).
  - No room outlives **60 days** from when it was made (`CAP_MS`).
  - A room that is over is refused by every call and removed on the spot, so nothing is ever written to one. Rooms made under the 24-hour rule have the same fields and simply get the longer life.
  - `netlify/functions/sweep.mjs` is a scheduled function (09:30 UTC daily, the published site only) that removes rooms that have been over for an hour (`sweepRooms`). Netlify Blobs cannot delete "only if unchanged"; the hour, and the fact that a room that is over takes no writes, are what make that safe. Play does not depend on the job.
  - Files in `netlify/functions` each become a function, so code they share lives in `netlify/lib`.
- The room's record stays small (`compact` in `rooms.mjs`): only the last 4 moves keep their snapshot; every older event is cut to a stub (`t`, `id`, `by`, `seat`, `at`, and for a croquet move the round it left), and a rematch, `left` or `back` is always a stub. Nothing is removed, so an event's place is still its sequence number. This leans on `remote()` in both games reading a backlog's last snapshot only: **a game that starts reading an older event's `after`, `from`, `line` or anything else must keep that field in `stub`**. A full room (3000 events, each as big as allowed) is under 1 MB; before, it could pass the 6 MB a function may answer with.
- A phone asks the room every 1.2 seconds while a match is in play. After 5 minutes with no news it asks every 4 seconds, after 30 minutes every 15 (hidden: 4, 10 and 60 seconds), and goes back to full speed on news from the room, a move, a touch or the page coming back into view (`pollDelay` and `RoomSession.wake` in `lib/net.js`).
- With two-week matches, two things end a match early and are not fixed: raising `CROQUET_VERSION` closes every croquet match in play (`old-room`), so batch rule changes and say so before a release; and a phone's seat is kept in the browser's own storage, which Safari can clear for a site not opened in 7 days of use (its tracking prevention; a game added to the home screen is exempt), after which that player cannot get back into their seat.
- Each move travels as aim, power and loft (croquet: side spin `s` on a plain shot) plus a snapshot of the result. The other phones replay it, then take that snapshot as the truth. Keep the physics deterministic, and add any new move field to the checks in `room.mjs`.
- A croquet stroke that sends another ball also carries `k` (`foot` or `roll`) and `o` (the ball sent). The room checks both. A plain stroke may carry `s`, -1 to 1; the room refuses it on a send.
- A croquet turn lost without a shot travels as `forfeit` with `after`, the lie it left. The room treats it as it treats a stroke: for a bot's ball only the driver may send it, with the bot's seat as `by`, and it is refused from a player who has left. A phone showing a lost turn of its own drops it, unsent, if the room played on meanwhile.
- Croquet rooms carry `mode` (`teams` or `race`), `v` (the rules version, `CROQUET_VERSION` in `sims/common/version.js`) and `bots` (the seats a bot plays). Raise the version whenever the croquet match state changes shape: a phone on another version is told to reload (`old-app`), and a room from an older version is not carried on (`old-room`).
- One phone plays every bot, the driver: the lowest seat that still holds a person. A bot's stroke keeps the bot's seat as `by`; the room refuses one from any other phone (`not-driver`).
- Leaving a started croquet match sends `left`: the seat joins `bots`, and the phone keeps its seat marked as left. `Rejoin your match` on the home screen walks back in and sends `back`, which takes the seat off `bots`. `left` and `back` are never refused as out of date. In bocce a player leaving still ends the match.
- A phone takes back a shot of its own, unsent, if the room's shots arrived while it was rolling.
- A phone's moves go to the room one at a time, in the order they were made (`Outbox` in `lib/net.js`, tested in `test/net.test.js`). A move that had to wait or be sent again is dropped if a move has come from the room since it was made. A move refused as out of date is sent again only when nothing but `left` or `back` came in between.
- A phone in a croquet match that hears `left` for its own seat answers with `back` (its player left and came straight back before the room had heard the `left`).
- `room.mjs` must import `webcrypto` from `node:crypto`, and CI must use netlify-cli@26, the same version as the laptop.

## Menus
- The home screen is a bright menu shell over the live 3D yard (`ui/shell.js`, `ui/menu.css`): a top bar (your name and player, the Settings gear) and five fixed tabs. The in-match HUD stays dark.
- **Locked, do not re-open:** no coins or gems, no loot bags or timers, no stat upgrades, no prices or purchase buttons, no matchmaking with strangers, no made-up players or numbers. Nothing in a menu changes how a ball rolls.
- The tabs (one file each in `ui/`, listed in `ui/screens.js` with the shared parts; styles in `ui/screens.css`):
  - **Shop** (`shop.js`): nothing is for sale. The Clubhouse is "coming later", friends you invite always play free, and a button to Equipment.
  - **Equipment** (`equipment.js`): looks only. A mallet (shaft, head and band colours and a grip wrap) and a bocce ball pattern, from the fixed lists in `lib/profile.js`. Eight ready-made mallets (`MALLETS`) each set shaft, head and bands in one touch (`setMallet`); "Mix your own" below picks them one by one, and `malletOf` says which of the eight a mix makes up, if any. Nothing is locked, priced or earned: every pick is there from the start. "Coop's own" is a stand-in until Cooper picks his three colours. The mallet colours show on the figure in the yard and on this phone's own mallet in a croquet match (`tintMallet` in `sims/common/kit.js`); other phones never see them. The bocce pattern is drawn on the balls of this phone's own side in a bocce match (`patternBall` in `sims/common/kit.js`), on this phone only. Croquet ball colours are the turn order and cannot be picked.
  - **Play**: in `app.js`.
  - **Leaders** (`leaders.js`): this phone's own record (played and won per game, wickets run, best run of wins, the last 10 results). Not a world ranking, and it says so. A match against bots alone (Practice, or a room nobody else joined) is not kept: `noteResult` in `app.js` needs two people in the match.
  - **Social** (`social.js`): start a game and invite, join with a code, and the names of up to 12 people played online lately. No online status, gifts or clubs.
  - **Settings** (`settings.js`, behind the gear): name and player, vibrate on your turn, reduce motion, how to play, the licences link, credits and version, and clearing the saved data.
- All of it is one versioned record on this phone, `sf.profile` (`{ v: 1, gear, settings, stats, results, friends }`), behind `lib/profile.js`: pure functions plus `profileStore`, tested in `test/profile.test.js`. It never travels through a room. Clearing it leaves the name and player (`sf.setup`) and the seat in a room (`sf.room`).
- A match tells the shell who won through `onResult`, passed from `begin()` in `app.js` and called once a match by each game at its match-over point. Presentation only: no rule and no match state depends on it. An online result carries an id (room code and the match's count) so a match replayed after a reload is counted once. On a shared phone the record is the first player's.
- The Reduce motion setting (`setCalm` in `ui/dom.js`, `html.calm`) does what the phone's own reduced-motion setting does: `reduceMotion()` answers for both.

## Counting players
- The site counts for itself; no other company is involved. `lib/tally.js` says what is kept: a phone opened the game, or started a match, at most once a day each (`lib/count.js`, `netlify/functions/count.mjs`), and a room was made, or its match started with so many people (`room.mjs`). A phone is a random number it made itself. Never add a name, a room code, an IP address or a device detail to a count.
- Nothing is sent with the Settings switch "Count this phone" off, when the browser asks not to be tracked, or when the phone stores nothing. "Clear saved data" throws the number away.
- Days are Kansas City days for every phone. Preview deploys count into their own store (`stats-preview`); the dev server only prints counts.
- The site cannot read the counts back. The report runs on a computer signed in to Netlify: `npm run stats`, with `-- --from 2027-01-04 --to 2027-01-15` for a stretch of days and `-- --preview` for previews.
- A player is a phone that started a match, against bots included. Next-day return is the share of new players who opened the game the day after their first match.
- A count that fails or is slow never holds up a room.

## Players and art
- Players: Polo, Shades, Cap, Brad, JBock, Haus, Ari, Clara and Luigi. Their looks are defined in `lib/figure.js` (`LOOKS`), with heights and builds checked by `test/players.test.js`.
  - Brad is 3 in shorter, pudgy, with a backwards navy cap.
  - JBock is 1 in shorter and lean.
  - Haus is full height and broad.
  - Ari is a child: 21 in shorter (about 4 ft 2 in), slim, in a red polo over grey track pants. Added 2026-12-14 at Cooper's ask.
  - Clara and Luigi are made up, not friends. Added 2026-12-17 from Matthew's Gemini art.
    - Clara: 4 in shorter (about 5 ft 7 in), athletic, brown skin, dark hair in two braids, a white sun visor, a pale yellow polo with a navy collar and sleeve bands, a navy pleated skirt with a white stripe, ankle socks, white trainers, gold hoops.
    - Luigi: 5 in shorter (about 5 ft 6 in), older and stocky, grey hair and a big grey moustache, a tan flat cap, a cream check shirt with the sleeves rolled, brown braces and trousers, dark shoes.
    - What only they wear (`skirt`, `braces`, the braids, `visor`, `flatCap`, `tash`, `earrings`, the check on the shirt) is built only for a figure made as them, so the other seven are drawn mesh for mesh as before (`test/players.test.js` holds the counts). Each is one mesh: the skirt's stripe is painted on, the braces are cut to the shirt and bound to the trunk.
    - The skirt is bound to the hips and thighs (each side follows its own leg) over short shorts. The braids are moved by `Figure.hang()`, called at the end of `setFK` and `lookAt`: the one in front of her left shoulder hangs from the head, the one down her back lies along it and swings forward as she leans over a ball. Looks only, on every phone.
    - Both putt side-on like everyone but Brad, and throw as any grown-up does: nothing in a stance was changed for them.
- Ari is the one `junior` in `LOOKS`. A junior is stood and equipped to their own size, and nothing else about the game changes for them (physics never reads the figure):
  - `stand()` in `sims/common/kit.js` draws a junior's stance to their size about the spot they stand on (`reach`), so every joint bends as a grown-up's does and the feet stay on the turf.
  - Croquet: `poseStriker` in `sims/croquet/stance.js` scales the one mallet for a junior and back to full size for everyone else, and sets the stance back and the mallet up by what the full-size ball did not shrink.
  - Bocce: `poseThrower` in `sims/bocce/game.js` stands a junior nearer the line, so the shorter arm lets go where a grown-up's does.
  - `test/stance.test.js` and `test/bocce-thrower.test.js` hold it. The six grown-ups are posed exactly as before.
- Bots and seats with no look of their own keep to the eight grown-ups (`AUTO_LOOKS` in `lib/figure.js`), the first six in the order they have always had: a junior is only ever picked. Brad stays the fourth, and only the fourth, seat's look in every size of game, so his lost turns do not move. Clara and Luigi are the seventh and eighth: they turn up as bots only in an eight-ball Teams game.
- `CROQUET_VERSION` was not raised for Ari (the match state is unchanged). A phone still on a page loaded before him draws a player who picked Ari as one of the six until it reloads. That is looks only, with one corner: if that phone is the one playing the bots, in Coop's backyard, and a player who picked Ari in the fourth seat has left, it plays his stand-in bot as Brad, lost turns and all (every phone still agrees, since the lost turn travels through the room).
- The same holds for Clara and Luigi, and `CROQUET_VERSION` was not raised for them either (the match state is unchanged; the room takes any look name of 2 to 12 letters). A phone on an older page draws a player who picked one of them as one of the six by seat, and draws the bots in the seventh and eighth seats of an eight-ball game as Polo and Shades where a new page draws Clara and Luigi. Looks only, with the one corner above.
- **Card art is Matthew's stylized 3D character art only:**
  - never photo crops;
  - never renders of the in-game figure.
- He makes the art himself, in Gemini until 2026-12-17 and in ChatGPT since (`C:\dev\game_content\chatgpt\`, the briefs beside it in `C:\dev\game_content\MESSAGE-FOR-CHATGPT*.md`). Images pasted in chat don't reach the disk, so always ask for the folder.
- Ari's, Clara's and Luigi's card and hero are Matthew's ChatGPT art of 2026-12-17, full body on a plain lawn like the other six, cut to 3:4 from the top so the head is kept.
- Polo's and JBock's card and hero are Matthew's Gemini art of 2026-12-18 (sets 3 and 4), in the same style: no aim line, no hoop behind.
- Brad, Haus and Luigi hold a bocce ball on their usual card, so each has a second card and hero with a mallet (`art/players/<look>-croquet-card.webp` and `-hero.webp`). `artOf(look, game)` in `lib/portraits.js` picks it (`CROQUET_ART`): in a croquet match, and in the menus while croquet is the game picked, which is always in the phone app. Each has its own entry in `HERO_CROP` and `FACE_CROP`. Looks only.
- **Mood faces** (`art/players/<look>-moods.webp`, 360 x 360, four 180 px squares: happy, focused / shocked, laughing) are in for all nine players (`MOOD_LOOKS`). `moodStyle(look, mood)` in `lib/portraits.js` gives the CSS that shows one, or null for a look with no sheet. The shared-phone handoff card shows the next player's focused face.
- Use the `player-card-art` skill. The prompts are in `docs/player-art-prompts.md`.
- Other art (all Matthew's, 2026-12-17; `test/art.test.js` checks every file the game asks for is there):
  - `art/courts/<game>-<court>.webp`: a 720 x 180 strip of each court for its card in the New game sheet.
  - `art/home/backdrop.webp`: the backyard behind the menus when there is no 3D view (`?no3d`).
  - `art/screens/*.webp`: pictures across the top of the Shop's Clubhouse card, Leaders with no matches yet, Social's Invite card and a guest's lobby (`picture()` in `ui/screens.js`), and Cooper's dogs in Brad's pop card.
  - `art/callouts/*.webp`: a burst over the play (`hud.callout`), for a person's own shot on the phone that played it, never a bot's. Looks only; the toast still says it in words. Reduce motion turns the bounce into a fade.
    - Croquet shows one a shot, the first that fits: `home-stake`, `partners` (the shot that set this player's partner), `far-stake`, `wicket`, `hit`. Online, `your-turn` shows as a new turn of this phone's own begins.
    - Bocce: `out` (over the boards), `kiss` (the ball rests within 2 cm of the pallino, `KISS` in `sims/bocce/game.js`), `point` (the throw took the point from the other side).
  - More pictures across the top of a card (`art/screens`, 2026-12-18): the host's lobby (`lobby-host`), Finding your match (`finding-match`) and Reconnecting (`reconnecting`), the Equipment tab (`equipment`), and a notice on the Play screen that has one (`NOTICE_ART` in `app.js`: `room-closed`, `room-full`, `update-ready`, `reconnecting`). A banner can carry one too (`image` on `hud.banner`): `player-left` when someone leaves an online match, `good-game` on the croquet result when nobody on this phone is among the winners.
  - `art/teach/*.webp`: small teaching pictures. The four choices after a hit show theirs on the buttons (`image` on a `hud.actions` item), and How to play shows them under the Wickets, Hitting a ball and Off the lawn lines, and under bocce's Hold to loft and Let go lines (a third item on a `hud.howTo` entry: a list of picture names).
  - `art/tiles/*.webp`: the pictures on the Play screen's four tiles.
  - `art/gear/*.webp` (set 5, 2026-12-19): the item pictures on Equipment's buttons, one for each entry of `MALLETS`, `GRIPS` and `PATTERNS` (`mallet-<id>`, `grip-<id>`, `bocce-<id>`). The 3D mallet and ball are coloured from the lists' hex values and `patternBall`, not from the pictures, so a new entry needs both. Set 5 also gave Cap's, Shades's and Haus's card and hero again at full size (the same pictures, sharper) and a WICKET! burst with a round-topped hoop.
  - `icons/` and `og.jpg` are cut from the app icon and the store picture. `store/` holds the store art (icon, feature graphic, splash, win pictures, and two soft backgrounds to set real screenshots on: `store-bg-croquet.webp`, `store-bg-bocce.webp`); the build does not copy it into the site.
- Not verified on a real phone: Clara's skirt and braids and Luigi's braces in motion (in the deepest bocce lunge the front of the skirt folds up at the hip), and what the two cost an older iPhone.
- When the art changes a player's outfit, change their in-game figure to match.

## Media
- A match won plays a clip of all nine players celebrating, once a match, before the result: `media/win-croquet.mp4` and `media/win-bocce.mp4` (Matthew's Gemini clips of 2026-12-18: 540 x 960 upright, the first 7 of their 10 seconds, about 1 MB each, each with a `.jpg` poster). The game closes a clip at 9 seconds whatever happens.
- `media/trailer.mp4` was the croquet win's clip until then, and `media/intro.mp4` the old home screen's hero loop; nothing plays either now. Both are 720p H.264, re-encoded from Matthew's 1080p HEVC originals with the portable ffmpeg at `C:\dev\tools\ffmpeg\node_modules\ffmpeg-static\ffmpeg.exe`.

## Licences
- `THIRD-PARTY-NOTICES.md` lists everything in the game that someone else made (three.js and OrbitControls, MIT; the Archivo typeface, SIL OFL 1.1, text in `fonts/OFL.txt`; the room server's Netlify packages, MIT). Players see the same list as `licenses.html`, a page that stands alone (its own styles, no scripts) and is copied into `dist` by the list in `scripts/static-files.mjs`.
- Change both in the same pull request whenever `lib/vendor/`, `fonts/` or `dependencies` in `package.json` change, or someone else's sound, image or model is added. `test/licenses.test.js` holds it.

## Scenes and phone cost
- **Bocce:** shell courts at golden hour, string lights, pergola, live scoreboard (`sims/bocce/scene.js`).
- **Croquet:** Coop's backyard (`sims/croquet/scene.js`).
- No spectators in either game: the beach club's crowd (`GUESTS`, `SEATS`, `crowd.js`, `Figure.simplify`) was removed on 2026-12-13. `react.js` stays for the players who laugh at Brad's mishap.
- Build scenery with the shared kit in `lib/scenery.js`. Its merged meshes keep each new yard to about 22 meshes on top of the players, who are most of the cost.
- Losing the 3D view: when a phone takes the WebGL context away, the stage stops drawing (the clock and the match go on) and draws again when the context comes back (`contextLost` and `contextRestored` in `lib/stage.js`, the bookkeeping in `lib/glwatch.js`, `test/glwatch.test.js`). three.js sends the scene to the graphics card again by itself; the stage only rebuilds its lens pass. `stage.onContext` (unset) is called with true or false if a screen wants to say so. A context the phone never gives back still leaves a black view: nothing rebuilds the renderer.
- Keep the camera out of fences, houses, posts and trees: `CAMERA_BOX` and `CANOPY` in the croquet scene, `POST_X` in the bocce scene.

## Not verified yet
- Set 5 (2026-12-22) on a real phone: the Equipment screen's pictured buttons under a finger (the six grips are 44 px wide at 390), the head and grip colours on the mallet in a croquet match, and the diamonds pattern on a bocce ball in a match (the Equipment screen and the yard behind the menus were looked at in a desktop browser at 390 x 844; no match was played with them).
- The art of sets 3 and 4 (2026-12-18) on a real phone. Checked in a desktop browser at 390 x 844 only: the Play screen's tiles, the Equipment picture, the host's lobby, the player picker with the croquet cards, the four pictured choice buttons, the pictures in How to play, a burst and a pictured banner (the last three were placed on the page by hand, not reached by play). Not seen at all: the win clips playing at the end of a real match in either game, the bocce bursts, `your-turn` online, and the new Android icon on a phone.
- The Android test app (2026-12-18): nothing about it has been run. The APK is built by GitHub, not here; whether it opens, draws the 3D yard, plays sound, keeps a seat and reaches the rooms from `https://localhost` is to be checked in an emulator and then on a real Android phone.
- The shared-phone handoff (Pass to, Ready), Carry on after a reload, and the summary cards waiting for Continue, on a real iPhone. Checked in the desktop preview at 390 x 844, 320 x 568 and 568 x 320.
- The bocce ball pattern on a real phone (how it reads at court distance), and that a match against bots alone stays out of the record (the rule was read in the code, not played through).
- Croquet: the first-game guide on a real phone (whether the longer hint lines read well above the buttons on a small iPhone, and that a phone on its side, where the hint line is hidden, simply gets no hint tips).
- The 3D view coming back on a real iPhone that dropped it under memory pressure. In the desktop preview a forced loss and restore drew the same picture again in both games.
- The new home screen on a real iPhone: the 3D yard behind the menus (frame rate, heat, battery), the safe areas round the top bar and the tabs, and the sheet's scroll under a finger.
- The home screen with no 3D view (`?no3d`) on a real phone.
- Hold-to-loft under a real finger.
- Four-phone 2 v 2 on the live server.
- The link-preview card in Messages.
- Croquet: the feel of the two sends and of the mallet-head placing step under a real finger.
- Croquet: an eight-phone Teams game on the live server.
- Croquet bots (2026-12-16): the bot's thinking time on a real phone (the phone playing the bots works out each shot in one frame, more often a slow one than before), and whether the stronger bots (games about 15 percent shorter in all-bot tests) are still the right challenge.
- Croquet: leaving and coming back on real phones.
- Croquet: 2 v 2 doubles under the four-choice shot rules, on real phones.
- Croquet: the round card and Brad's lost turn in a Teams game with bots, on real phones.
- Croquet: a send from a ball lying against the beach club's curb, under a real finger.
- Croquet: side spin from a real finger's pull (the curl's feel, and whether 6° is enough dead zone for a normal pull). A synthetic mouse drag in the preview pane did not strike; the arrow keys and `stroke(power, aim, curl)` did.
- Menus: the four tabs and Settings under a real finger on an iPhone (swatch size, scrolling under the tab bar, the switch).
- Menus: recent friends after a real online match (the names come from the room at the start; checked only with a seeded record).
- Menus: an online result counted once after a reload on a real phone (the id is tested in `test/profile.test.js`, not on the live server).
- Menus: the vibration setting on an Android phone (iPhones do not let a web page vibrate).
- Croquet: the four USCA rules (clear-through wickets, one bonus shot, off the lawn ends the turn, nothing before wicket 1) in a real match.
- Croquet bots in Coop's backyard (2026-12-17): whether bots that read the slope, and so finish all-bot games in a third fewer turns, are still the right challenge there.
- Croquet bots in Teams (2026-12-19): in a real game with people, that bots on the way down now leave balls out of their way alone and never send, that they still go for balls and send on the way back, and whether the fifth wider aim and pull make their misses look clumsy.
- Ari, the junior figure: how his stance, his small mallet and his throw look on a real phone.
- The new art on a real phone (2026-12-17): the WICKET! burst over a real shot, the court strips at card size, and the new home-screen icon after adding the site to an iPhone's home screen.
- Two-week rooms (2026-12-17): a match left for days and picked up again on real phones; the daily clear-out on the live site (a scheduled function runs on the published site only, so no preview shows it: look for "rooms swept" in the function's log the day after a release); and whether an iPhone still has its seat after a week away.
