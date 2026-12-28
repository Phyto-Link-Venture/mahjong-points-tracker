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
