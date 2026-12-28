const test = require('node:test');
const assert = require('node:assert');
const MJ = require('../lib/scoring');
const win = (w, d) => ({ outcome: d == null ? 'self' : 'discard', winnerIdx: w, discarderIdx: d, fan: 5 });
const dealers = (rounds, settings) => Array.from({ length: rounds.length + 1 }, (_, i) => MJ.computeDealerIdx(rounds, settings, i));

test('3-player: the winner deals next, a draw goes to the last drawer', () => {
  const rounds = [win(2), win(2, 0), win(1, 2), { outcome: 'draw', nextDealerIdx: 0 }, { outcome: 'draw' }, { outcome: 'penalty', penaltyIdx: 1 }, win(1)];
  assert.deepEqual(dealers(rounds, { mode: 3 }), [0, 2, 2, 1, 0, 0, 0, 1]);
  assert.deepEqual(dealers(rounds, { mode: 3, dealerHold: true }), [0, 2, 2, 1, 0, 0, 0, 1]);
});
test('4-player dealer rules are unchanged', () => {
  const rounds = [win(0), win(0), win(3)];
  assert.deepEqual(dealers(rounds, { mode: 4 }), [0, 1, 2, 3]);
  assert.deepEqual(dealers(rounds, { mode: 4, dealerHold: true }), [0, 0, 0, 1]);
});
test('seats follow the dealer, and points never depend on who deals', () => {
  assert.deepEqual([0, 1, 2].map(i => MJ.seatWind(i, 2, 3)), [1, 2, 0]);
  const s = { mode: 3, maxFan: 10, minFan: 5, basePoint: 1, flowerPts: 1, flyPts: 1, kongOpenPts: 1, kongClosedPts: 2 };
  for (const r of [win(1), win(1, 0)]) assert.deepEqual(MJ.computeDeltas(r, s, 0), MJ.computeDeltas(r, s, 2));
});
