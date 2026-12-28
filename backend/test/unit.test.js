const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { nameKey } = require('../lib/names');
const { onlyAppends, same } = require('../lib/versions');
const { statusOf, latest } = require('../lib/release');

const root = path.join(__dirname, '../..');

test('browser and server use the same fun rules', () => {
  assert.equal(fs.readFileSync(path.join(root, 'fun.js'), 'utf8'), fs.readFileSync(path.join(__dirname, '../lib/fun.js'), 'utf8'));
});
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

const FUN = require('../lib/fun');
test('fun rules only read: rounds and scores stay the same, XP is capped', () => {
  const settings = { mode: 3, minFan: 5, maxFan: 10, basePoint: 1, discardShare: 'shooter_solo', fun: true, guesses: [0, 1, 0] };
  const rounds = Array.from({ length: 40 }, (_, i) => ({ id: 'r' + i, outcome: 'self', winnerIdx: i < 35 ? 0 : 1, fan: 6 }));
  const before = JSON.stringify([rounds, settings]), session = { id: 'x', mode: 3, settings, rounds };
  const xp = [0, 1, 2].map(s => FUN.bonusOf(session, s));
  for (let i = 0; i < rounds.length; i++) FUN.eventOf(rounds, settings, i, 'x');
  assert.equal(JSON.stringify([rounds, settings]), before);
  assert.ok(xp.every(b => b.xp >= 0 && b.xp <= FUN.XP.cap));
  assert.deepEqual(xp.map(b => b.guess), [10, 0, 10]);
  assert.equal(FUN.bonusOf({ ...session, settings: { ...settings, fun: undefined } }, 0).xp, 0);   // older matches keep their XP
  const e = FUN.eventOf(rounds, settings, 35, 'x');
  assert.equal(e.breaker, 35); assert.equal(FUN.breaksBy(rounds, settings, 1), 1);
  assert.equal(FUN.eventOf(rounds, settings, 5, 'x').banker, 6);
  const some = Array.from({ length: 900 }, (_, i) => FUN.wealth('m' + i, 3)).filter(Boolean).length;
  assert.ok(some > 60 && some < 140, String(some));
  const levels = new Set(Array.from({ length: 200 }, (_, i) => FUN.fortune('u' + i, '2027-01-01').level));
  assert.equal(levels.size, 6);
  for (let s = 0; s < 3; s++) assert.ok(FUN.MISSIONS[FUN.mission('abc', s, [], settings).key]);
  assert.equal(new Set([0, 1, 2, 3].map(s => FUN.mission('abc', s, [], settings).key)).size, 4);
});
const { seating, standings, tableSizes } = require('../lib/seating');
test('tournament seating: 6 to 12 players, nobody sits out, partners change', () => {
  for (let n = 6; n <= 12; n++) for (const prefer of [3, 4]) {
    assert.equal(tableSizes(n, prefer).reduce((a, b) => a + b), n);
    const plan = seating(n, 4, prefer);
    for (const s of plan) assert.deepEqual(s.flatMap(x => x.seats).sort((a, b) => a - b), Array.from({ length: n }, (_, i) => i));
  }
  const nine = seating(9, 4, 3), pairs = new Set(nine.flat().flatMap(x => x.seats.flatMap((a, i) => x.seats.slice(i + 1).map(b => [a, b].sort().join()))));
  assert.ok(pairs.size >= 28, `${pairs.size} of 36 pairs meet`);
  const rows = standings([{ name: 'a' }, { name: 'b' }, { name: 'c' }], [[{ seats: [0, 1, 2], scores: [5, 5, -10] }]]);
  assert.deepEqual(rows.map(r => r.score), [2.5, 2.5, 1]);
});
const G = require('../lib/groups');
test('belt: at stake only when the holder plays, a tie keeps it', () => {
  const m = (seats, totals, d) => ({ seats, totals, session: { startedAt: new Date(2026, 0, d) } });
  const b = G.belt([m(['a', 'b', 'c'], [5, 0, -5], 1), m(['b', 'c', 'd'], [9, 0, -9], 2), m(['a', 'b', 'c'], [3, 3, -6], 3), m(['a', 'b', 'c'], [0, 4, -4], 4), m(['a', 'b', 'c'], [-1, 4, -3], 5)]);
  assert.equal(b.holder.userId, 'b'); assert.equal(b.holder.defences, 1); assert.equal(b.holder.beat, 'a');
  assert.equal(b.history[1].defences, 1); assert.equal(b.changes, 1);
  assert.equal(G.belt([]).holder, null);
});
test('group challenge changes every month and team changes never move others', () => {
  const months = Array.from({ length: 24 }, (_, i) => `${2027 + Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, '0')}`).map(m => G.challenge('g', m, [], ['a', 'b', 'c'], () => '').key);
  months.slice(1).forEach((k, i) => assert.notEqual(k, months[i]));
  assert.equal(new Set(months).size, 8);
  assert.equal(G.monthBefore('2027-01'), '2026-12');
});
const { cleanLook } = require('../lib/look');
test('a look is cleaned', () => {
  assert.deepEqual(cleanLook({ color: 'red', flag: '龙龙', name: ' 一二三四五六七八九 ', sound: 'x', tier: { lion: true } }), { color: null, flag: '龙', name: '一二三四五六七八', gold: true, sound: 'none' });
});

test('cup: hand values, cleaning, ranking and draws', () => {
  const C = require('../lib/cup'), MJ = require('../lib/scoring'), S = { mode: 3, minFan: 5, maxFan: 10, basePoint: 1, discardShare: 'shooter_solo' };
  const win = x => MJ.computeDeltas({ winnerIdx: 0, fan: 10, bonuses: [], outcome: 'self', ...x }, S, 0);
  assert.deepEqual(win({}), [80, -40, -40]);
  assert.deepEqual(win({ limitPoints: 40 }), win({}));
  assert.deepEqual(win({ limitPoints: 128 }), [256, -128, -128]);
  assert.deepEqual(win({ limitPoints: 80, outcome: 'discard', discarderIdx: 2 }), [120, 0, -120]);
  assert.deepEqual(win({ limitPoints: 128, fan: 5 }), [20, -10, -10], 'only a limit hand uses it');
  const cup = C.cleanCup({ size: 36, start: 500, stages: [{ groups: 2, minutes: 60, starts: ['11:00', 'x'] }, { groups: 4 }], hands: [{ key: 'a', name: 'A', points: 1e9 }, {}] });
  assert.deepEqual(cup.stages.map(s => s.size), [36, 18, 9, 3]); assert.deepEqual(cup.stages[0].starts, ['11:00', '']); assert.equal(cup.stages[1].groups, 1); assert.equal(cup.hands.length, 1);
  for (const size of Object.keys(C.SIZES).map(Number)) {
    const t = { cup: C.cleanCup({ size }), players: Array.from({ length: size + 2 }, (_, i) => ({ name: 'p' + i })), sittings: [] };
    t.players[1].out = true;
    for (let s = 0; s < t.cup.stages.length; s++) {
      const n = C.nextDraw(t); assert.equal(n.who.length, t.cup.stages[s].size); assert.ok(!n.who.includes(1));
      if (s) { const r = C.ranking(t, s - 1); assert.deepEqual([...n.who].sort(), r.slice(0, n.who.length).map(x => x.p).sort()); }
      const met = C.metIn(t.sittings.at(-1)); t.sittings.push(C.draw(n.who, met));
      assert.equal(new Set(t.sittings[s].flatMap(c => c.seats)).size, n.who.length);
      assert.ok(C.nextDraw(t).error); t.sittings[s].forEach((c, i) => { c.scores = [i + 5, -5, -i]; });
    }
    assert.ok(C.doneCup(t)); assert.equal(C.nextDraw(t).error, 'The cup is finished');
  }
});
