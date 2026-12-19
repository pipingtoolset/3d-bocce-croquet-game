# Working in this repo with Claude

How Claude works here, in Matthew's sessions and in Cooper's alike.
`CLAUDE.md` says what the game is and how it is built. This file says how to work.
On the game itself `CLAUDE.md` wins; on process this file wins.

## Before you change anything
- Read `CLAUDE.md` in full. It is long because the rules of play are exact.
- Run `git fetch origin` and compare your checkout with `origin/main`. A local `main` can be many commits behind; never start from a stale one.
- Run `git worktree list` and `gh pr list`. Another session may already be in the files you want. One writer per set of files.
- Say in one line what you are about to change and which files, then start.

## Who decides what
- **Matthew Norris (MegaWattMatt):** product and engineering. Game code, the room server, builds and releases. Only he approves a push to `main`.
- **Cooper (Coop Da Scoop, GitHub `coop8585`):** how croquet is played in his yard, store and marketing copy, and tester feedback. His changes arrive as pull requests from his fork.
- A rule of play is never settled from a rulebook alone. `CLAUDE.md` records which rules were adopted and which are Coop's; if a change would touch one, ask whose call it is first.
- Already decided, do not re-open:
  - The name is BackYard Bocce & Croquet.
  - Each player on their own phone is the main way to play.
  - Feet, inches and mph on screen.
  - The phone app ships croquet first; bocce follows as an update to the same app, never as a second app.

## Branches, commits and pull requests
- Never commit to `main`. Branch from `origin/main` as `claude/<short-topic>`.
- Work in a worktree under `.claude/worktrees/<topic>`; that folder is ignored by git.
- Keep commits small. The message says what changed for the player first, then how. End it with the Co-Authored-By line.
- Leave the author as the repo's git config sets it (a GitHub no-reply address). Never write a personal email into this history.
- `npm run check` must pass before you offer anything for merge.
- Open a pull request. Do not merge your own, and do not push to `main`: that push is a production release.
- Publish a preview deploy (the command is in `CLAUDE.md`), give the link, then ask Matthew.
- Do not delete or rebase a branch or worktree you did not create.

## This repo is public
Anyone can read every file and every commit, for good. Keep out of it:
- Secrets of any kind: tokens, keys, `.env` files, signing keys, keystores, store-account details.
- Personal emails, phone numbers and home addresses.
- Photos of real people. Only finished card art goes in; source photos stay in `art/players/incoming/` (ignored) or outside the repo.
- Business papers: ownership, money, contracts, tax, and any plan that carries those figures. They live outside the repo.
- Friends appear by the player names in `CLAUDE.md` only.

If something of this kind is already committed, stop and tell Matthew. Do not try to rewrite history yourself.

## Changing the game
- A change to either rule engine comes with a test in `test/`.
- The physics stays deterministic: every phone must replay a move to the same result.
- A new field on a move needs its check in `netlify/functions/room.mjs`.
- Raise `CROQUET_VERSION` when the croquet match state changes shape.
- Check the phone cost of new scenery with the draw-call count on `window.__stage`.
- When behaviour changes, update `CLAUDE.md` in the same pull request.
- Headless tests cannot judge feel. Anything only a real finger can confirm goes in the "Not verified yet" list in `CLAUDE.md`, and you say so in your report.

## Phone app work (started 2026-12-17: the app's web bundle only)
- The target is the App Store and Google Play, with the app edition's build (`npm run build:app`, into `dist-app`) bundled inside the app. The app never loads the live site by URL.
- The web game stays free and complete. App work must not break it; both ship from the same code.
- A match waits 14 days for its next move (since 2026-12-17, still in Netlify Blobs: `netlify/lib/rooms.mjs`). Do not change where rooms are kept without Matthew.
- iPhone limits to design for: sound starts only after a tap, the 3D view can be lost when the phone is short of memory and must recover, and saved state should not rely on the browser's own storage inside an app.
- Built: the croquet-only app edition of the web bundle (`lib/edition.js`), and the room server's leave for the app's pages to read its answers (`netlify/lib/cors.mjs`). The wrapper is Capacitor, with an Android project and a test build made by GitHub (`CLAUDE.md`, Build and test); not yet run on a phone, and there is no iPhone project yet. Not built and not chosen: push alerts, the paid unlock, haptics beyond vibrate, and app analytics. Do not describe those as done.

## How to report
- First line: what changed and what the player will see.
- Then three short lists: **Verified** (the command and its result), **Not verified**, **Needs Matthew or Cooper**.
- Give every file you made or changed by its full path.
- Do the thing before you write "done". A passing `npm run check` and a preview link are the proof for code; a commit hash is the proof for a commit.
- When you are blocked on a decision, ask one question and say which answer you would pick.
