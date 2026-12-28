// Tournament seating for 6 to 12 players: tables of three and four, nobody sits out,
// and people meet as many different opponents as possible.
function tableSizes(n, prefer) {
  for (let a = prefer === 4 ? Math.floor(n / 4) : 0; a >= 0 && a <= n / 4; a += prefer === 4 ? -1 : 1) if ((n - a * 4) % 3 === 0) return [...Array(a).fill(4), ...Array((n - a * 4) / 3).fill(3)];
  return null;
}
function seating(n, sittings, prefer, random = Math.random) {
  const sizes = tableSizes(n, prefer), met = Array.from({ length: n }, () => Array(n).fill(0)), small = Array(n).fill(0), out = [];
  for (let s = 0; s < sittings; s++) {
    let best = null, bestCost = Infinity;
    for (let tries = 0; tries < 600 && bestCost > 0; tries++) {
      const order = Array.from({ length: n }, (_, i) => i);
      for (let i = n - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
      let at = 0, cost = 0;
      const tables = sizes.map(size => order.slice(at, at += size));
      for (const seats of tables) seats.forEach((a, x) => { if (sizes[0] !== sizes.at(-1) && seats.length === 3) cost += small[a]; seats.slice(x + 1).forEach(b => { cost += met[a][b] ** 2 * 4; }); });
      if (cost < bestCost) { best = tables; bestCost = cost; }
    }
    for (const seats of best) seats.forEach((a, x) => { if (seats.length === 3) small[a]++; seats.slice(x + 1).forEach(b => { met[a][b]++; met[b][a]++; }); });
    out.push(best.map(seats => ({ seats, scores: null })));
  }
  return out;
}
// 3 points for first, 2 for second, 1 for third; ties share. Match points only separate equal players.
function standings(players, sittings) {
  const rows = players.map((p, i) => ({ i, name: p.name, played: 0, score: 0, points: 0, firsts: 0 }));
  for (const table of sittings.flat()) {
    if (!table.scores) continue;
    table.seats.forEach((p, x) => {
      const v = table.scores[x], above = table.scores.filter(q => q > v).length, same = table.scores.filter(q => q === v).length;
      let sum = 0; for (let k = 0; k < same; k++) sum += Math.max(0, 3 - above - k);
      const r = rows[p]; r.played++; r.points += v; r.score += Math.round(sum / same * 100) / 100; if (above === 0) r.firsts++;
    });
  }
  return rows.sort((a, b) => b.score - a.score || b.points - a.points || b.firsts - a.firsts);
}
module.exports = { seating, standings, tableSizes };
