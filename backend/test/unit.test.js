const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { nameKey } = require('../lib/names');
const { onlyAppends, same } = require('../lib/versions');
const { statusOf, latest } = require('../lib/release');

const root = path.join(__dirname, '../..');

test('browser and server use the same scoring engine', () => {
  assert.equal(fs.readFileSync(path.join(root, 'scoring.js'), 'utf8'), fs.readFileSync(path.join(__dirname, '../lib/scoring.js'), 'utf8'));
});
test('client version matches the newest changelog release', () => {
  assert.match(fs.readFileSync(path.join(root, 'config.js'), 'utf8'), new RegExp(`APP_VERSION = '${latest.replace(/\./g, '\\.')}'`));
  assert.equal(require('../release/changelog.json').releases[0].version, latest);
});
test('spellings of a name match', () => {
  assert.equal(nameKey('k x'), nameKey('Kx'));
  assert.equal(nameKey('Zhen Wei'), nameKey('zhenwei'));
  assert.notEqual(nameKey('kx'), nameKey('Khai Xen'));
});
test('appending rounds is not an edit; key order does not matter', () => {
  const a = { players: ['a'], rounds: [{ x: 1, y: 2 }] };
  assert.ok(same({ x: 1, y: 2 }, { y: 2, x: 1 }));
  assert.ok(onlyAppends(a, { players: ['a'], rounds: [{ y: 2, x: 1 }, { x: 3 }] }));
  assert.ok(!onlyAppends(a, { players: ['a'], rounds: [] }));
  assert.ok(!onlyAppends(a, { players: ['a'], rounds: [{ x: 9, y: 2 }] }));
});
test('version status', () => {
  assert.equal(statusOf(latest), 'current');
  assert.equal(statusOf('1.5.0'), 'optional');
  assert.equal(statusOf('0.9.0'), 'forced');
  assert.equal(statusOf(undefined), 'forced');
});
test('every season up to 2050 has its own achievements', () => {
  const { achievementsOf } = require('../lib/seasons');
  const seen = new Set();
  let before = [];
  for (let y = 2026; y <= 2050; y++) {
    const [special, ...set] = achievementsOf(y);
    assert.ok(special.special);
    assert.ok([special, ...set].every(a => a.goal > 0));
    assert.equal(new Set([special, ...set].map(a => a.key)).size, set.length + 1, `${y}: no doubles`);
    if (y > 2027) assert.ok(set.every(a => !before.includes(a.key)), `${y}: nothing repeats from last year`);
    before = set.map(a => a.key);
    seen.add(JSON.stringify([special, ...set]));
    assert.deepEqual(achievementsOf(y), [special, ...set], 'the same every time');
  }
  assert.equal(seen.size, 25);
});
test('season progress', () => {
  const { progress } = require('../lib/seasons');
  const settings = { minFan: 5, maxFan: 10, basePoint: 1, discardShare: 'shooter_solo', flowerPts: 1, flyPts: 1, kongOpenPts: 1, kongClosedPts: 2 };
  const win = (winnerIdx, fan = 5, extra) => ({ outcome: 'self', winnerIdx, fan, ...extra });
  const MJ = require('../lib/scoring');
  const match = rounds => { const session = { mode: 3, settings, rounds, startedAt: new Date() }; return { session, seat: 0, people: ['a', 'b'], totals: MJ.computeTotals(rounds, { ...settings, mode: 3 }) }; };
  const c = progress([match([win(1), win(1), win(2), win(1), win(0, 10), win(0, 10), win(0, 10), win(0, 6, { bonuses: [{ flowers: 2, closedKongs: 1, fedKongFeeders: { 1: 1 } }] })])], () => '2027-01');
  assert.deepEqual([c.games, c.wins, c.run, c.limit, c.bank, c.comeback, c.clean, c.flowers, c.kongs, c.friends, c.months, c.first], [1, 4, 4, 3, 3, 1, 1, 2, 2, 2, 1, 1]);
});
test('a place is a name and at most a rough position', () => {
  const { cleanPlace } = require('../lib/places');
  assert.deepEqual(cleanPlace({ name: '  Ming  house ', lat: 3.139003, lng: 101.686855, secret: 1 }), { name: 'Ming house', lat: 3.14, lng: 101.69 });
  assert.deepEqual(cleanPlace({ name: 'x', lat: 999, lng: 1 }), { name: 'x' });
  for (const bad of [null, {}, { name: ' ' }, { lat: 1, lng: 1 }, 'x']) assert.equal(cleanPlace(bad), null);
});
