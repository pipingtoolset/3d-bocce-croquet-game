import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COURTS, defaultCourt, cleanCourt, courtOf } from '../sims/common/courts.js';

test('each game has its first court as the default and a turf court beside it', () => {
  assert.equal(defaultCourt('bocce'), 'shell'); assert.equal(defaultCourt('croquet'), 'yard');
  for (const g of ['bocce', 'croquet']) {
    assert.ok(COURTS[g].some(c => c.id === 'turf'));
    assert.equal(new Set(COURTS[g].map(c => c.id)).size, COURTS[g].length, 'ids are unique');
    for (const c of COURTS[g]) for (const k of ['name', 'surface', 'pace', 'blurb']) assert.ok(typeof c[k] === 'string' && c[k].length > 2, `${g}/${c.id}.${k}`);
  }
});
test('an unknown court falls back to the default', () => {
  assert.equal(cleanCourt('bocce', 'turf'), 'turf'); assert.equal(cleanCourt('bocce', 'yard'), 'shell');
  assert.equal(cleanCourt('croquet', undefined), 'yard'); assert.equal(courtOf('croquet', 'nope').id, 'yard');
});
test('each beach club court card has its picture, and the page asks for it by a path the build leaves alone', () => {
  const css = readFileSync(new URL('../app.css', import.meta.url), 'utf8');
  for (const g of ['bocce', 'croquet']) {
    const b = readFileSync(new URL(`../art/courts/${g}-turf.webp`, import.meta.url));
    assert.equal(b.toString('latin1', 8, 16), 'WEBPVP8 '); assert.ok(b.length < 40e3, `${g}: ${b.length} bytes`);
    assert.ok(css.includes(`[data-court="${g}-turf"] .court-swatch{background:#1d2c4f url(fonts/../art/courts/${g}-turf.webp)`), `${g}-turf swatch`);
  }
});
