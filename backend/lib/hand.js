// Works out which patterns of the fan calculator a winning hand has, from the tiles alone.
// Tiles: 1-9 + m (characters) / p (dots) / s (bamboo); winds E S W N; dragons C (red) F (green) P (white).
// Jokers (3-player "flies") can stand for any tile. The keys match getFanCategories in fan-helper.jsx.
const KINDS = [...['m', 'p', 's'].flatMap(s => [1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => n + s)), 'E', 'S', 'W', 'N', 'C', 'F', 'P'];
const INDEX = new Map(KINDS.map((k, i) => [k, i]));
const suit = i => (i < 27 ? Math.floor(i / 9) : 3);
const ORPHANS = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];
const FAN = { allSeq: 1, allTrip: 2, sevenPairs: 1, mixFlush: 1, pureFlush: 3, smallDragons: 3, dragonRed: 1, dragonGreen: 1, dragonWhite: 1 };
const LIMIT = ['bigDragons', 'smallWinds', 'bigWinds', 'allHonors', 'fourKongs', 'thirteenOrphans', 'nineGates', 'fourFlies'];
const score = keys => (keys.some(k => LIMIT.includes(k)) ? 100 : keys.reduce((n, k) => n + (FAN[k] || 0), 0));

// Every way to split the tiles into 4 sets and a pair. `kind` is -1 for a group made only of jokers.
function* splits(counts, jokers, kongs) {
  function* sets(left, j, k, done) {
    if (left === 0) { if (j === 0 && k === 0) yield done; return; }
    const i = counts.findIndex(c => c > 0);
    if (i < 0) {
      if (j === 3 * left + k) yield [...done, ...Array.from({ length: left }, (_, n) => ({ type: n < k ? 'kong' : 'any', kind: -1 }))];
      return;
    }
    for (const size of k > 0 ? [3, 4] : [3]) {
      for (let real = Math.min(counts[i], size); real >= 1; real--) {
        if (size - real > j) break;
        counts[i] -= real;
        yield* sets(left - 1, j - (size - real), k - (size === 4 ? 1 : 0), [...done, { type: size === 4 ? 'kong' : 'trip', kind: i }]);
        counts[i] += real;
      }
    }
    if (i >= 27) return;
    for (let start = Math.max(i - 2, Math.floor(i / 9) * 9); start <= i && start % 9 <= 6; start++) {
      const have = [start, start + 1, start + 2].filter(x => counts[x] > 0);
      if (3 - have.length > j) continue;
      have.forEach(x => counts[x]--);
      yield* sets(left - 1, j - (3 - have.length), k, [...done, { type: 'seq', kind: start }]);
      have.forEach(x => counts[x]++);
    }
  }
  for (let i = 0; i < 34; i++) {
    for (let real = Math.min(counts[i], 2); real >= 1; real--) {
      if (2 - real > jokers) continue;
      counts[i] -= real;
      for (const s of sets(4, jokers - (2 - real), kongs, [])) yield { pair: i, sets: s };
      counts[i] += real;
    }
  }
  if (jokers >= 2) for (const s of sets(4, jokers - 2, kongs, [])) yield { pair: -1, sets: s };
}

function flush(kinds) {
  const suits = new Set(kinds.filter(k => k >= 0).map(suit));
  if (suits.size === 1) return suits.has(3) ? ['allHonors'] : ['pureFlush'];
  return suits.size === 2 && suits.has(3) ? ['mixFlush'] : [];
}

function patterns({ pair, sets }) {
  const keys = flush([pair, ...sets.map(s => s.kind)]);
  const trips = sets.filter(s => s.type === 'trip' || s.type === 'kong').map(s => s.kind);
  if (sets.every(s => s.type === 'seq' || s.type === 'any')) keys.push('allSeq');
  else if (sets.every(s => s.type !== 'seq')) keys.push('allTrip');
  if (sets.every(s => s.type === 'kong')) keys.push('fourKongs');
  ['dragonRed', 'dragonGreen', 'dragonWhite'].forEach((key, n) => { if (trips.includes(31 + n)) keys.push(key); });
  const dragons = trips.filter(k => k >= 31).length, winds = trips.filter(k => k >= 27 && k <= 30).length;
  if (dragons === 3) keys.push('bigDragons'); else if (dragons === 2 && pair >= 31) keys.push('smallDragons');
  if (winds === 4) keys.push('bigWinds'); else if (winds === 3 && pair >= 27 && pair <= 30) keys.push('smallWinds');
  return keys;
}

const tiles = g => (g.type === 'seq' ? [0, 1, 2].map(n => KINDS[g.kind + n]) : Array(g.type === 'kong' ? 4 : g.type === 'pair' ? 2 : 3).fill(g.kind < 0 ? 'X' : KINDS[g.kind]));

// Returns the best-scoring reading, or null when the tiles are not a complete winning hand
function evaluate(list, jokers = 0) {
  const counts = Array(34).fill(0);
  for (const t of list) { if (!INDEX.has(t)) return null; counts[INDEX.get(t)]++; }
  const total = list.length + jokers, kongs = total - 14;
  if (kongs < 0 || kongs > 4 || jokers > 4 || counts.some(c => c > 4)) return null;

  let best = null;
  const offer = (keys, groups) => {
    if (jokers === 4) keys = [...keys, 'fourFlies'];
    if (!best || score(keys) > score(best.keys)) best = { keys, groups };
  };
  if (kongs === 0) {
    const present = ORPHANS.filter(i => counts[i] > 0).length;
    const onlyOrphans = counts.every((c, i) => c === 0 || ORPHANS.includes(i)) && counts.every(c => c <= 2) && counts.filter(c => c === 2).length <= 1;
    if (onlyOrphans && present + jokers >= 13) offer(['thirteenOrphans'], [[...list, ...Array(jokers).fill('X')]]);
    const odd = counts.filter(c => c % 2).length;
    if (jokers >= odd && (jokers - odd) % 2 === 0) {
      const pairs = counts.flatMap((c, i) => Array(Math.ceil(c / 2)).fill(i));
      offer(['sevenPairs', ...flush(pairs)], [...pairs, ...Array(7 - pairs.length).fill(-1)].map(kind => tiles({ type: 'pair', kind })));
    }
    const s = [0, 1, 2].find(x => counts.slice(x * 9, x * 9 + 9).reduce((a, b) => a + b, 0) === 14);
    if (s !== undefined && [3, 1, 1, 1, 1, 1, 1, 1, 3].every((n, x) => counts[s * 9 + x] >= n)) offer(['nineGates', 'pureFlush'], [list]);
  }
  for (const h of splits(counts, jokers, kongs)) offer(patterns(h), [...h.sets.map(tiles), tiles({ type: 'pair', kind: h.pair })]);
  return best;
}

module.exports = { evaluate, KINDS };
