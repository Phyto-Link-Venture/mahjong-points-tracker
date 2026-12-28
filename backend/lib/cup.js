// Knockout cup for three-player tables: rounds such as 36 > 18 > 9 > 3, each drawn by lot when the one before is finished.
// players: [{ name, userId, paid, out }]   sittings[stage] = [{ seats: [player], scores: [change] | null }]
const SIZES = { 9: [9, 3], 18: [18, 9, 3], 27: [27, 9, 3], 36: [36, 18, 9, 3], 54: [54, 18, 9, 3], 72: [72, 36, 18, 9, 3] };
const SHARES = ['standard', 'shooter_solo'];
const text = (v, n) => String(v ?? '').replace(/[\p{C}]+/gu, ' ').trim().slice(0, n);
const int = (v, min, max, or) => { const n = Math.round(Number(v)); return Number.isFinite(n) && v !== '' && v !== null ? Math.min(max, Math.max(min, n)) : or; };
const time = v => (/^([01]\d|2[0-3]):[0-5]\d$/.test(v || '') ? v : '');
function cleanCup(c = {}) {
  const size = SIZES[c.size] ? Number(c.size) : 36, r = c.rules || {}, old = Array.isArray(c.stages) ? c.stages : [];
  return {
    size, start: int(c.start, 0, 99999, 500), rank: c.rank === 'table' ? 'table' : 'points', late: int(c.late, 0, 120, 15),
    date: /^\d{4}-\d\d-\d\d$/.test(c.date || '') ? c.date : '', place: text(c.place, 60), fee: int(c.fee, 0, 999999, 0), prizes: [0, 1, 2].map(i => text(c.prizes?.[i], 40)), notes: text(c.notes, 400),
    stages: SIZES[size].map((n, i) => {
      const groups = Math.min(4, Math.max(1, int(old[i]?.groups, 1, 4, 1))), ok = (n / 3) % groups === 0 ? groups : 1;
      return { size: n, minutes: int(old[i]?.minutes, 5, 240, 60), groups: ok, starts: Array.from({ length: ok }, (_, g) => time(old[i]?.starts?.[g])) };
    }),
    hands: (Array.isArray(c.hands) ? c.hands : []).slice(0, 40).map(h => ({ key: text(h?.key, 20), name: text(h?.name, 40), points: int(h?.points, 2, 9999, 40) })).filter(h => h.key && h.name),
    rules: { minFan: int(r.minFan, 0, 50, 5), maxFan: int(r.maxFan, 1, 99, 10), basePoint: int(r.basePoint, 1, 1000, 1), discardShare: SHARES.includes(r.discardShare) ? r.discardShare : 'shooter_solo', pairwiseLoser: !!r.pairwiseLoser, dealerHold: !!r.dealerHold,
      ...Object.fromEntries(['flowerPts', 'flyPts', 'kongOpenPts', 'kongClosedPts'].map(k => [k, int(r[k], 0, 1000, k === 'kongClosedPts' ? 2 : 1)])) },
  };
}
// Points first (or place at the table first), then the points of earlier rounds, then the drawn seat
function ranking(t, stage) {
  const earlier = {};
  t.sittings.slice(0, stage).forEach(s => s.forEach(c => c.seats.forEach((p, i) => { earlier[p] = (earlier[p] || 0) + (c.scores?.[i] || 0); })));
  let lot = 0;
  const rows = (t.sittings[stage] || []).flatMap((c, table) => c.seats.map((p, i) => ({ p, table, lot: lot++, played: !!c.scores, change: c.scores?.[i] ?? 0, place: c.scores ? 1 + c.scores.filter(v => v > c.scores[i]).length : 9, before: earlier[p] || 0, out: !!t.players[p].out })));
  const byPlace = t.cup.rank === 'table' ? (a, b) => a.place - b.place : () => 0;
  return rows.sort((a, b) => a.out - b.out || b.played - a.played || byPlace(a, b) || b.change - a.change || a.place - b.place || b.before - a.before || a.lot - b.lot);
}
const complete = (t, stage) => !!t.sittings[stage]?.length && t.sittings[stage].every(c => c.scores);
const doneCup = t => complete(t, t.cup.stages.length - 1);
// Who plays next, or why the draw has to wait
function nextDraw(t) {
  const stage = t.sittings.length;
  if (stage >= t.cup.stages.length) return { error: 'The cup is finished' };
  if (stage && !complete(t, stage - 1)) return { error: 'Some tables have no result yet' };
  const want = t.cup.stages[stage].size, last = stage === t.cup.stages.length - 1;
  const pool = stage ? ranking(t, stage - 1).filter(r => !r.out).map(r => r.p) : t.players.map((_, i) => i).filter(i => !t.players[i].out);
  const who = pool.slice(0, want);
  if (last ? who.length !== 3 : who.length < 3 || who.length % 3) return { error: 'The number of players must be a multiple of 3', missing: (3 - who.length % 3) % 3 };
  if (!stage && who.length <= t.cup.stages[1].size) return { error: 'Not enough players for this cup' };
  return { stage, who };
}
// First round: any seat. Later rounds: people who just met are kept apart when that is possible.
function draw(who, met, random = Math.random) {
  let best = null, cost = Infinity;
  for (let tries = 0; tries < 300 && cost > 0; tries++) {
    const order = [...who];
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    const tables = Array.from({ length: order.length / 3 }, (_, i) => order.slice(i * 3, i * 3 + 3));
    const c = tables.reduce((n, [a, b, d]) => n + [[a, b], [a, d], [b, d]].filter(([x, y]) => met.has(x < y ? `${x}-${y}` : `${y}-${x}`)).length, 0);
    if (c < cost) { best = tables; cost = c; }
  }
  return best.map(seats => ({ seats, scores: null }));
}
const metIn = stage => new Set((stage || []).flatMap(({ seats: s }) => s.flatMap((a, i) => s.slice(i + 1).map(b => (a < b ? `${a}-${b}` : `${b}-${a}`)))));
module.exports = { SIZES, cleanCup, ranking, complete, doneCup, nextDraw, draw, metIn, text };
