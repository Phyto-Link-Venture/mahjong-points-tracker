const test = require('node:test');
const assert = require('node:assert');
const { evaluate } = require('../lib/hand');
const T = s => s.split(' ').flatMap(g => (/^\d+[mps]$/.test(g) ? [...g.slice(0, -1)].map(n => n + g.at(-1)) : [...g]));
const CASES = [
  ['123m 456p 789s 234s 55p', 0, ['allSeq']],
  ['111m 222p 333s 444s 55p', 0, ['allTrip']],
  ['123p 456p 789p 234p 55p', 0, ['allSeq', 'pureFlush']],
  ['123p 456p 789p EEE 55p', 0, ['mixFlush']],
  ['111p 222p 333p 444p 55p', 0, ['allTrip', 'pureFlush']],
  ['1133m 5577p 99s EE CC', 0, ['sevenPairs']],
  ['CCC FFF PP 123m 456s', 0, ['dragonGreen', 'dragonRed', 'smallDragons']],
  ['CCC FFF PPP 123m 55s', 0, ['bigDragons', 'dragonGreen', 'dragonRed', 'dragonWhite']],
  ['EEE SSS WWW NN 123p', 0, ['mixFlush', 'smallWinds']],
  ['EEE SSS WWW NNN 11p', 0, ['allTrip', 'bigWinds', 'mixFlush']],
  ['EEE SSS CCC FFF PP', 0, ['allHonors', 'allTrip', 'dragonGreen', 'dragonRed', 'smallDragons']],
  ['19m 19p 19s ESWNCFP E', 0, ['thirteenOrphans']],
  ['1112345678999p 5p', 0, ['nineGates', 'pureFlush']],
  ['1111m 2222p 3333s 4444s 55p', 0, ['allTrip', 'fourKongs']],
  ['1111m 234p 567s 789s 55p', 0, []],
  ['12p 456p 789p 234p 55p', 1, ['allSeq', 'pureFlush']],
  ['11p 22p 33p CC 5p', 5, null],
  ['11p 22p 33p CC 5p E', 4, 'fourFlies'],
  ['123m 456p 789s 234s 5p', 0, null],
  ['123m 456p 789s 234s 56p', 0, null],
  ['11111m 222p 333s 44s 5p', 0, null],
];
for (const [hand, jokers, want] of CASES) test(`${hand} +${jokers}`, () => {
  const r = evaluate(T(hand), jokers);
  if (want === null) return assert.equal(r, null);
  assert.ok(r, 'complete');
  if (typeof want === 'string') return assert.ok(r.keys.includes(want));
  assert.deepEqual([...r.keys].sort(), want);
  assert.equal(r.groups.flat().length, T(hand).length + jokers);
});
