// Fun titles for a season. Rates need enough rounds, so one lucky evening does not win them.
const MIN_ROUNDS = 20;
const TITLES = [
  { key: 'champion', value: p => p.netPoints, ok: v => v > 0 },
  { key: 'winRate', value: p => p.winRate, rate: true, ok: v => v > 0 },
  { key: 'selfDraw', value: p => p.selfDrawWins, ok: v => v > 0 },
  { key: 'limit', value: p => p.limitHands, ok: v => v > 0 },
  { key: 'streak', value: p => p.bestStreak, ok: v => v >= 2 },
  { key: 'defence', value: p => -p.dealInRate, rate: true, ok: () => true },
  { key: 'dealIn', value: p => p.dealInRate, rate: true, ok: v => v > 0 },
  { key: 'regular', value: p => p.gamesPlayed, ok: v => v > 0 },
];
function titlesFor(players) {
  return TITLES.flatMap(({ key, value, rate, ok }) => {
    const pool = players.filter(p => p.gamesPlayed > 0 && (!rate || p.decidedRounds >= MIN_ROUNDS));
    if (pool.length < 2) return [];
    const best = Math.max(...pool.map(value));
    const holders = pool.filter(p => value(p) === best);
    return ok(best) && holders.length < pool.length ? [{ key, value: Math.abs(best), names: holders.map(p => p.name) }] : [];
  });
}
module.exports = { titlesFor, MIN_ROUNDS };
