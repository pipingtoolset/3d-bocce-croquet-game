import test from 'node:test';
import assert from 'node:assert/strict';
import { shownNames, sameName, nameParts } from '../lib/names.js';

const RG = ['Red', 'Green'], CQ = ['Blue', 'Red', 'Black', 'Yellow'];

test('the audit case: a blank name (shown as Player 1) and a typed "Player 1" are told apart by side', () => {
  assert.deepEqual(shownNames(['Player 1', 'Player 1'], RG), ['Player 1 (Red)', 'Player 1 (Green)']);
});
test('names that only differ in case or spaces count as the same, and each gets its tag', () => {
  assert.ok(sameName(' sam ', 'SAM')); assert.ok(sameName('Ann  Lee', 'ann lee')); assert.ok(!sameName('Sam', 'Sammy'));
  assert.deepEqual(shownNames(['Sam', ' sam ', 'Ann', 'SAM'], CQ), ['Sam (Blue)', 'sam (Red)', 'Ann', 'SAM (Yellow)']);
});
test('different names are left exactly as they are', () => {
  assert.deepEqual(shownNames(['Brad', 'Coop'], RG), ['Brad', 'Coop']);
});
test('a bot keeps "(bot)" last, and a bot that shares a cast name with a person is told apart', () => {
  assert.deepEqual(shownNames(['Polo', 'Polo (bot)', 'Polo (bot)'], ['Blue', 'Red', 'Black']), ['Polo', 'Polo (Red) (bot)', 'Polo (Black) (bot)']);
});
test('a typed name that looks like a tagged one still ends up unique', () => {
  const out = shownNames(['Sam (Red)', 'Sam', 'Sam'], ['Blue', 'Red', 'Black']);
  assert.equal(new Set(out.map(n => n.toLowerCase())).size, 3, out.join(' | '));
});
test('bocce team-mates who share a name get their place on the side', () => {
  assert.deepEqual(shownNames(['Jo', 'Jo', 'Jo', 'Max'], ['Red 1', 'Green 1', 'Red 2', 'Green 2']), ['Jo (Red 1)', 'Jo (Green 1)', 'Jo (Red 2)', 'Max']);
});
test('nameParts splits off the tags so a narrow label can shorten only the name', () => {
  assert.deepEqual(nameParts('Christopher (Red)'), ['Christopher', '(Red)']);
  assert.deepEqual(nameParts('Polo (Red) (bot)'), ['Polo', '(Red) (bot)']);
  assert.deepEqual(nameParts('Brad'), ['Brad', '']);
});
