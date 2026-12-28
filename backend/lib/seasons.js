// Every calendar year is a season with its own set of achievements and a level that starts from zero.
// Everything is worked out from the year number, so nothing has to be added when a new year begins.
const MJ = require('./scoring');
const { bonusOf } = require('./fun');

const list = v => (Array.isArray(v) ? v : []);
const isWin = r => r.outcome === 'self' || r.outcome === 'discard';

// How each achievement is counted, and the goals it can have (easier to harder)
const GOALS = {
  games: [20, 30, 40], first: [8, 10, 15], streak: [3, 4, 5], wins: [100, 150, 200], self: [40, 50, 60], limit: [8, 10, 15],
  bank: [30, 40, 50], run: [3, 4, 5], clean: [3, 5, 8], comeback: [2, 3, 5], flowers: [60, 80, 100], kongs: [15, 20, 30],
  months: [6, 8, 10], friends: [3, 4, 5], big: [50, 80, 100], up: [12, 15, 20], long: [20, 24, 30], fan: [600, 800, 1000],
  ron: [50, 70, 90], net: [100, 200, 300], rounds: [300, 400, 500],
};
// One special achievement per zodiac animal, in the order rat ... pig
const SPECIAL = ['net', 'wins', 'limit', 'run', 'first', 'clean', 'up', 'streak', 'comeback', 'bank', 'games', 'big'];
const FIRST = 2026, PER_YEAR = 8;
// 2026 keeps the badges the app already had
const START = [['games', 10], ['first', 5], ['streak', 3], ['wins', 100], ['self', 50], ['limit', 10]].map(([key, goal]) => ({ key, goal }));

function random(seed) {   // small fixed random sequence (mulberry32): the same year always gives the same set
  let a = seed * 2654435761 >>> 0;
  return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const animalOf = year => (year - 4) % 12;
function specialOf(year) {
  const key = SPECIAL[animalOf(year)];
  return { key, goal: key === 'streak' ? 3 : GOALS[key][year < FIRST + 12 ? 1 : 2], special: true };
}
function achievementsOf(year) {
  let set = START;
  for (let y = FIRST + 1; y <= year; y++) {
    const next = random(y), used = new Set([specialOf(y).key, ...(y > FIRST + 1 ? set.map(a => a.key) : [])]);
    const pool = Object.keys(GOALS).filter(k => !used.has(k));   // nothing repeats from the year before
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    set = pool.slice(0, PER_YEAR).map(key => ({ key, goal: GOALS[key][Math.floor(next() * 3)] }));
  }
  return [specialOf(year), ...set];
}

const LEVELS = [0, 200, 600, 1200, 2000, 3200, 5000];

// games: [{ session, seat, totals, people }] of one player in one year, oldest first. people = who else was there.
function progress(games, monthOf) {
  const c = Object.fromEntries(Object.keys(GOALS).map(k => [k, 0]));
  const months = new Set(), friends = new Set();
  let streak = 0;
  for (const { session, seat, totals, people } of games) {
    const settings = { maxFan: 10, ...(session.settings || {}), mode: session.mode }, rounds = list(session.rounds), points = totals[seat];
    c.games++; c.net += points; c.rounds += rounds.length;
    months.add(monthOf(session.startedAt)); people.forEach(p => friends.add(p));
    c.long = Math.max(c.long, rounds.length); c.big = Math.max(c.big, points);
    if (points > 0) c.up++;
    streak = points > 0 ? streak + 1 : 0; c.streak = Math.max(c.streak, streak);
    const won = totals.every(v => v <= points);
    if (won) c.first++;
    let run = 0, fedOthers = false;
    const half = Math.floor(rounds.length / 2), at = totals.map(() => 0);
    rounds.forEach((r, i) => {
      const dealer = MJ.computeDealerIdx(rounds, settings, i), b = list(r.bonuses)[seat] || {};
      if (i < half) MJ.computeDeltas(r, settings, dealer).forEach((v, p) => { at[p] += v || 0; });
      c.flowers += Number(b.flowers) || 0;
      c.kongs += (Number(b.openKongs) || 0) + (Number(b.closedKongs) || 0) + Object.values(b.fedKongFeeders || {}).reduce((a, n) => a + (Number(n) || 0), 0);
      if (!isWin(r)) return;
      if (r.outcome === 'discard' && r.discarderIdx === seat) fedOthers = true;
      if (r.winnerIdx !== seat) { run = 0; return; }
      const fan = Number(r.fan) || 0;
      c.wins++; c.fan += fan; c.run = Math.max(c.run, ++run);
      if (r.outcome === 'self') c.self++; else c.ron++;
      if (dealer === seat) c.bank++;
      if (fan >= settings.maxFan) c.limit++;
    });
    if (rounds.length >= 8 && !fedOthers) c.clean++;
    if (rounds.length >= 6 && won && points > 0 && at.every((v, p) => p === seat || v > at[seat])) c.comeback++;
  }
  c.months = months.size; c.friends = friends.size;
  return c;
}

function seasonFor(year, games, monthOf, extra = 0) {
  const c = progress(games, monthOf);
  const achievements = achievementsOf(year).map(a => ({ ...a, value: Math.max(0, c[a.key]), done: c[a.key] >= a.goal }));
  const done = achievements.filter(a => a.done).length;
  const bonus = extra + games.reduce((n, g) => n + bonusOf(g.session, g.seat).xp, 0);   // missions, god of wealth, guesses and claimed rewards
  const xp = c.games * 10 + c.wins * 5 + c.first * 20 + done * 50 + bonus;
  const level = LEVELS.findLastIndex(v => xp >= v);
  return { year, xp, bonus, level, from: LEVELS[level], next: LEVELS[level + 1] ?? null, achievements, done, total: achievements.length,
    games: c.games, points: c.net, firstPlaces: c.first };
}

module.exports = { achievementsOf, seasonFor, progress, GOALS, LEVELS };
