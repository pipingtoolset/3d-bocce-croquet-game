// One name for the game (lib/brand.js). The files that cannot read it must still say it: a rename fails here, file by file.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BRAND } from '../lib/brand.js';

const read = f => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const html = s => s.replace(/&/g, '&amp;');

test('every file that cannot read lib/brand.js carries the name set there', () => {
  for (const f of ['index.html', 'licenses.html']) {
    assert.ok(read(f).includes(`<title>`) && read(f).includes(html(BRAND.name)), `${f} still has another name: set its title and text to "${BRAND.name}"`);
  }
  assert.ok(read('index.html').includes(`content="${BRAND.short}"`), 'index.html: apple-mobile-web-app-title');
  const man = JSON.parse(read('manifest.webmanifest'));
  assert.equal(man.name, BRAND.name, 'manifest.webmanifest name'); assert.equal(man.short_name, BRAND.short, 'manifest.webmanifest short_name');
  assert.ok(JSON.parse(read('package.json')).description.startsWith(BRAND.name), 'package.json description');
});
test('the code says the name only through lib/brand.js', () => {
  for (const f of ['app.js', 'ui/settings.js', 'scripts/build.mjs']) {
    const code = read(f).split('\n').filter(l => !l.trimStart().startsWith('//')).join('\n');
    assert.ok(!code.includes(BRAND.name), `${f} writes the name out: use BRAND.name`);
  }
});
