# Third-party notices

BackYard Bocce & Croquet is built with the open-source work listed here. The same list, written for players, is the page
`licenses.html` (linked from the game). Keep the two in step: `test/licenses.test.js` checks both against what the game ships.

Audited 2026-12-15 against the repository at that date.

## Shipped to the player (in the web game, and in any app built from `dist`)

| Component | Files | Version | Licence | Copyright |
|---|---|---|---|---|
| three.js | `lib/vendor/three.module.min.js` | r160 | MIT | Copyright © 2010-2023 three.js authors |
| OrbitControls (three.js examples) | `lib/vendor/OrbitControls.js` | r160 | MIT, as part of three.js | Copyright © 2010-2023 three.js authors |
| Archivo typeface | `fonts/archivo-latin.woff2`, `fonts/archivo-latin-ext.woff2` | 2.001 | SIL Open Font License 1.1 | Copyright 2020 The Archivo Project Authors (https://github.com/Omnibus-Type/Archivo) |

- three.js and OrbitControls are bundled and minified into `dist/app.js`. The build strips their licence comment, so the
  notice travels as `dist/licenses/THREE-LICENSE.txt` and in `dist/licenses.html`. Full text: `lib/vendor/THREE-LICENSE.txt`.
- The Archivo files are Latin and Latin Extended subsets of the variable font. Their licence was read from the fonts' own
  name tables (licence URL `http://scripts.sil.org/OFL`, the copyright line above, version 2.001). No Reserved Font Name is
  declared in the files. Full text: `fonts/OFL.txt`, which the build copies into `dist/fonts/` beside the fonts.

## In the phone app only (the Capacitor wrapper, `android/`)

The Android test build (`npm run app:android`, then Gradle) wraps `dist-app` with Capacitor. Added 2026-12-18.

| Component | Version | Licence | Copyright |
|---|---|---|---|
| Capacitor: `@capacitor/core`, `@capacitor/android` | 8.7.1 | MIT | Copyright (c) 2017-present Drifty Co. |
| AndroidX libraries (appcompat, core, activity, fragment, coordinatorlayout, webkit, core-splashscreen), pulled in by Gradle | as set in `android/variables.gradle` | Apache License 2.0 | The Android Open Source Project |
| Apache Cordova for Android (`org.apache.cordova:framework`), pulled in by Capacitor | as set in `android/variables.gradle` | Apache License 2.0 | The Apache Software Foundation |

- Both licence texts are on `licenses.html`, which is inside the app.
- `@capacitor/cli` is a build tool and is not shipped.
- The Gradle list was read from the project files, not from a built APK. Check it against the APK's real contents
  (`./gradlew app:dependencies`) before a store release.

## Used by the room server only (not shipped to the player)

`netlify/functions/room.mjs` is bundled by Netlify when the site is deployed. A local esbuild bundle of it on 2026-12-15
pulled in these packages and no others:

| Package | Version | Licence | Copyright |
|---|---|---|---|
| `@netlify/blobs` | 11.1.13 | MIT | Copyright (c) 2022 Netlify |
| `@netlify/otel` | 7.0.10 | MIT | Copyright (c) 2022 Netlify |
| `@netlify/runtime-utils` | 3.1.0 | MIT (stated in its `package.json`; the package carries no licence file) | Netlify |

Their full notices are the `LICENSE` files inside each package in `node_modules`.

## Build and test tools (never shipped)

esbuild, ESLint (`eslint`, `@eslint/js`), `globals` and TypeScript are development dependencies. Nothing from them is
copied into `dist`.

## Not third-party

The game's own code, the player card art in `art/`, the videos and posters in `media/`, the icons in `icons/` and `og.jpg`
are the work of the game's creators.

## When this list must change

- A file is added to or changed in `lib/vendor/` or `fonts/`.
- A package is added to `dependencies` in `package.json`.
- Sounds, music, images or models that someone else made are added.

Update this file and `licenses.html` in the same pull request.
