// The phone app's wrapper (Capacitor, capacitor.config.json and android/): it packages the app edition's build and nothing
// else, carries the game's name, serves its pages from an address the room server answers, and holds no signing key.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BRAND } from '../lib/brand.js';
import { APP_ORIGINS } from '../netlify/lib/cors.mjs';

const read = f => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const config = JSON.parse(read('capacitor.config.json'));

test('the wrapper packages the app edition, by the game\'s name, and never loads the site by URL', () => {
  assert.equal(config.webDir, 'dist-app');
  assert.equal(config.appName, BRAND.name);
  assert.equal(config.server?.url, undefined, 'the app must not load its pages from a site');
  assert.match(JSON.parse(read('package.json')).scripts['app:android'], /build:app.*cap sync android/);
  assert.ok(read('android/app/src/main/res/values/strings.xml').includes(BRAND.name.replace(/&/g, '&amp;')), 'the Android app carries the name');
});

test('the Android app serves its pages from an address the room server answers', () => {
  const scheme = config.server?.androidScheme ?? 'https', host = config.server?.hostname ?? 'localhost';   // Capacitor's defaults
  assert.ok(APP_ORIGINS.includes(`${scheme}://${host}`), `add ${scheme}://${host} to APP_ORIGINS in netlify/lib/cors.mjs`);
});

test('the Android project has one app id throughout and keeps signing keys out of the repo', () => {
  const gradle = read('android/app/build.gradle');
  assert.ok(gradle.includes(`applicationId "${config.appId}"`) && gradle.includes(`namespace = "${config.appId}"`));
  const ignored = read('android/.gitignore').split('\n');
  for (const line of ['*.jks', '*.keystore', 'app/src/main/assets/public']) assert.ok(ignored.includes(line), `android/.gitignore must ignore ${line}`);
});
