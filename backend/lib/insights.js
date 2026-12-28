// Fun facts about a group of players. Only ever fed with the matches the signed-in player sat in (matchesOf).
// Scores are read, never changed.
const crypto = require('crypto');
const MJ = require('./scoring');
const { seasonFor } = require('./seasons');
const { breaksBy } = require('./fun');

const list = v => (Array.isArray(v) ? v : []);
const isWin = r => r.outcome === 'self' || r.outcome === 'discard';
const pct = (a, b) => (b > 0 ? Math.round(a / b * 1000) / 10 : 0);
const clamp = v => Math.max(0, Math.min(100, Math.round(v)));
const settingsOf = s => ({ maxFan: 10, ...(s.settings || {}), mode: s.mode });
// People are addressed by a short code, so account ids of strangers at the table are not handed out
const keyOf = id => crypto.createHash('sha256').update(id).digest('hex').slice(0, 12);

// Hands worth collecting. The keys match the fan calculator.
const HANDS = ['allSeq', 'allTrip', 'sevenPairs', 'mixFlush', 'pureFlush', 'winByKong', 'robbingKong', 'lastTile', 'smallDragons', 'bigDragons', 'smallWinds', 'bigWinds',
  'allHonors', 'fourKongs', 'thirteenOrphans', 'nineGates', 'heavenly', 'earthly', 'noFlowers', 'fourFlies'];

// Who sat where, and what every round did. Everything below works on this.
function tables(matches, me) {
  return matches.map(({ session, players, linkOf, seat, totals }) => {
    const settings = settingsOf(session), rounds = list(session.rounds);
    const keys = players.map((name, i) => keyOf(i === seat ? `u:${me}` : linkOf(i) ? `u:${linkOf(i).userId}` : `n:${String(name).normalize('NFKC').replace(/\s+/g, '').toLowerCase()}`));
    const names = players.map((name, i) => linkOf(i)?.user?.name || name);
    const steps = rounds.map((r, i) => { const dealer = MJ.computeDealerIdx(rounds, settings, i); return { r, dealer, deltas: MJ.computeDeltas(r, settings, dealer).map(v => v || 0) }; });
    return { session, settings, rounds, keys, names, totals, steps, N: players.length };
  });
}

// Points that went from each losing seat to each winning seat, shared by how much each one won
function flows(deltas) {
  const gain = deltas.reduce((a, v) => a + Math.max(0, v), 0);
  return deltas.flatMap((lost, from) => (lost < 0 ? deltas.flatMap((won, to) => (won > 0 ? [{ from, to, points: -lost * won / gain }] : [])) : []));
}

function rivals(all, key) {
  const by = new Map();
  for (const m of all) {
    const me = m.keys.indexOf(key);
    if (me < 0) continue;
    m.keys.forEach((k, i) => {
      if (i === me) return;
      if (!by.has(k)) by.set(k, { key: k, name: m.names[i], games: 0, net: 0, fedMe: 0, fedThem: 0, above: 0 });
      const o = by.get(k);
      o.name = m.names[i]; o.games++;
      if (m.totals[me] > m.totals[i]) o.above++;
    });
    for (const { r, deltas } of m.steps) {
      for (const f of flows(deltas)) {
        if (f.to === me) by.get(m.keys[f.from]).net += f.points;
        if (f.from === me) by.get(m.keys[f.to]).net -= f.points;
      }
      if (r.outcome === 'discard' && r.winnerIdx === me && m.keys[r.discarderIdx]) by.get(m.keys[r.discarderIdx]).fedMe++;
      if (r.outcome === 'discard' && r.discarderIdx === me && m.keys[r.winnerIdx]) by.get(m.keys[r.winnerIdx]).fedThem++;
    }
  }
  const people = [...by.values()].map(o => ({ ...o, net: Math.round(o.net) })).sort((a, b) => b.games - a.games);
  const pick = sign => people.filter(o => o.net * sign > 0).sort((a, b) => (b.net - a.net) * sign)[0] || null;
  return { people, nemesis: pick(-1), atm: pick(1) };
}

// Compared with the others at the same table: 50 = the same as everyone else
function style(all, key) {
  let rounds = 0, fairWins = 0, wins = 0, discards = 0, fairIn = 0, dealIns = 0, myFan = 0, allFan = 0, allWins = 0, selfs = 0, allSelfs = 0, games = 0, up = 0;
  let luckMine = 0, luckFair = 0;
  for (const m of all) {
    const me = m.keys.indexOf(key);
    if (me < 0) continue;
    games++; if (m.totals[me] > 0) up++;
    for (const { r } of m.steps) {
      // Flowers and drawn wins are luck: nobody chooses them
      list(r.bonuses).forEach((b, i) => { const n = (Number(b?.flowers) || 0) + (Number(b?.flies) || 0); if (i === me) luckMine += n; luckFair += n / m.N; });
      if (!isWin(r)) continue;
      rounds++; fairWins += 1 / m.N; allWins++; allFan += Number(r.fan) || 0;
      if (r.outcome === 'self') { allSelfs++; luckFair += 2 / m.N; }
      if (r.outcome === 'discard') { discards++; fairIn += 1 / m.N; if (r.discarderIdx === me) dealIns++; }
      if (r.winnerIdx === me) { wins++; myFan += Number(r.fan) || 0; if (r.outcome === 'self') { selfs++; luckMine += 2; } }
    }
  }
  if (rounds < 20) return null;
  const ratio = (a, b) => clamp(b > 0 ? 50 * a / b : 50);
  const bars = {
    attack: ratio(wins, fairWins), defence: 100 - ratio(dealIns, fairIn), big: wins ? clamp(50 + (myFan / wins - allFan / allWins) * 20) : 0,
    self: wins ? ratio(selfs / wins, allSelfs / allWins) : 0, steady: clamp(up / games * 100),
  };
  const [top, value] = Object.entries(bars).sort((a, b) => b[1] - a[1])[0];
  // Skill: winning more than a fair share off others' discards and feeding less than a fair share
  return { type: value < 52 ? 'zen' : top, bars, luck: ratio(luckMine, luckFair), skill: clamp((ratio(wins - selfs, fairIn) + bars.defence) / 2), rounds };
}

function split(all, key, bucketOf, order) {
  const by = new Map(order.map(k => [k, { key: k, rounds: 0, wins: 0, points: 0 }]));
  for (const m of all) {
    const me = m.keys.indexOf(key);
    if (me < 0) continue;
    m.steps.forEach((s, i) => {
      const b = by.get(bucketOf(m, s, i, me));
      if (!b) return;
      b.points += s.deltas[me];
      if (!isWin(s.r)) return;
      b.rounds++; if (s.r.winnerIdx === me) b.wins++;
    });
  }
  const rows = [...by.values()].filter(b => b.rounds > 0).map(b => ({ ...b, winRate: pct(b.wins, b.rounds) }));
  const enough = rows.filter(b => b.rounds >= 10), top = Math.max(...enough.map(b => b.winRate));
  const best = enough.filter(b => b.winRate === top);
  return { rows, best: enough.length > 1 && best.length === 1 ? best[0].key : null };
}

function analysis(all, key, calendar) {
  const time = (m, { r }) => { const h = calendar.hour(r.ts > 1e12 ? r.ts : m.session.startedAt); return h < 6 ? 'late' : h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening'; };
  const tired = split(all, key, (m, s, i) => (i < 8 ? 'early' : i < 16 ? 'middle' : 'end'), ['early', 'middle', 'end']);
  const early = tired.rows.find(r => r.key === 'early'), end = tired.rows.find(r => r.key === 'end' && r.rounds >= 10) || tired.rows.find(r => r.key === 'middle' && r.rounds >= 10);
  return {
    seats: split(all, key, (m, s, i, me) => 'ESWN'[MJ.seatWind(me, s.dealer, m.N)], ['E', 'S', 'W', 'N']),
    times: split(all, key, time, ['morning', 'afternoon', 'evening', 'late']),
    tired: { rows: tired.rows, verdict: !early || early.rounds < 10 || !end ? null : end.winRate <= early.winRate - 5 ? 'tired' : end.winRate >= early.winRate + 5 ? 'warm' : 'steady' },
    style: style(all, key),
  };
}

function records(all) {
  const best = new Map();
  for (const m of all) {
    for (const f of MJ.matchRecords(m.rounds, m.settings)) {
      const old = best.get(f.key);
      if (f.value > 0 && (!old || f.value > old.value)) best.set(f.key, { key: f.key, value: f.value, name: f.seat === null ? null : m.names[f.seat], at: m.session.startedAt });
    }
  }
  return [...best.values()];
}

function hands(all, key) {
  const found = new Map();
  for (const m of all) {
    m.rounds.forEach(r => {
      if (!isWin(r)) return;
      for (const h of new Set(list(r.hand))) {
        if (!HANDS.includes(h)) continue;
        if (!found.has(h)) found.set(h, { key: h, mine: 0, all: 0, first: null, firstBy: m.names[r.winnerIdx] });
        const e = found.get(h);
        e.all++;
        if (m.keys[r.winnerIdx] === key) { e.mine++; e.first ||= m.session.startedAt; }
      }
    });
  }
  return HANDS.map(h => found.get(h) || { key: h, mine: 0, all: 0, first: null, firstBy: null });
}

const card = m => ({ id: m.session.id, at: m.session.startedAt, rounds: m.rounds.length, players: m.names.map((name, i) => ({ name, points: m.totals[i] })) });

// The same date in earlier years; until there are any, the same day of earlier months
function onThisDay(all, calendar, now = Date.now()) {
  const today = calendar.day(now), past = all.filter(m => calendar.day(m.session.startedAt) < today);
  const years = past.filter(m => calendar.day(m.session.startedAt).slice(5) === today.slice(5));
  const hit = years.length ? years : past.filter(m => calendar.day(m.session.startedAt).slice(8) === today.slice(8));
  return hit.slice(-3).reverse().map(m => ({ ...card(m), months: (Number(today.slice(0, 4)) - Number(calendar.day(m.session.startedAt).slice(0, 4))) * 12 + Number(today.slice(5, 7)) - Number(calendar.day(m.session.startedAt).slice(5, 7)) }));
}

function people(all, me) {
  const by = new Map();
  for (const m of all) m.keys.forEach((k, i) => { const p = by.get(k) || { key: k, games: 0 }; p.name = m.names[i]; p.games++; by.set(k, p); });
  return [...by.values()].map(p => ({ ...p, me: p.key === me, style: style(all, p.key), breaks: all.reduce((n, m) => n + (m.keys.includes(p.key) ? breaksBy(m.rounds, m.settings, m.keys.indexOf(p.key)) : 0), 0) })).sort((a, b) => b.me - a.me || b.games - a.games);
}

// "Year in review" of one person, from the matches they played with me
function review(all, key, year, calendar) {
  const own = all.filter(m => m.keys.includes(key) && calendar.year(m.session.startedAt) === year);
  if (!own.length) return null;
  const at = m => m.keys.indexOf(key), points = m => m.totals[at(m)];
  const entries = own.map(m => ({ session: m.session, seat: at(m), totals: m.totals, people: m.keys.filter(k => k !== key) }));
  const s = seasonFor(year, entries, calendar.month);
  const months = new Map();
  let wins = 0, selfs = 0, limits = 0, bestFan = 0, decided = 0, minutes = 0, rounds = 0;
  for (const m of own) {
    const mo = Number(calendar.month(m.session.startedAt).slice(5));
    months.set(mo, (months.get(mo) || 0) + points(m));
    rounds += m.rounds.length;
    const ts = m.rounds.map(r => r.ts).filter(v => v > 1e12);
    if (ts.length > 1) minutes += Math.min(720, (Math.max(...ts) - Math.min(...ts)) / 60000);
    for (const r of m.rounds.filter(isWin)) {
      decided++;
      if (r.winnerIdx !== at(m)) continue;
      wins++; bestFan = Math.max(bestFan, Number(r.fan) || 0);
      if (r.outcome === 'self') selfs++;
      if (Number(r.fan) >= m.settings.maxFan) limits++;
    }
  }
  const sorted = [...own].sort((a, b) => points(b) - points(a)), riv = rivals(own, key), month = [...months].sort((a, b) => b[1] - a[1])[0];
  const brief = m => ({ at: m.session.startedAt, points: points(m) });
  return {
    year, name: own.at(-1).names[at(own.at(-1))], games: own.length, rounds, wins, winRate: pct(wins, decided), selfs, limits, bestFan, points: s.points, firsts: s.firstPlaces,
    hours: Math.round(minutes / 60), level: s.level, done: s.done, total: s.total, streak: s.achievements && seasonStreak(own, points),
    best: brief(sorted[0]), worst: brief(sorted.at(-1)), bestMonth: month[1] > 0 ? month[0] : null,
    partner: riv.people[0] ? { name: riv.people[0].name, games: riv.people[0].games } : null, nemesis: riv.nemesis, atm: riv.atm, style: style(own, key),
  };
}
function seasonStreak(own, points) { let s = 0, best = 0; for (const m of own) { s = points(m) > 0 ? s + 1 : 0; best = Math.max(best, s); } return best; }

// Two people who sat at the same table
function pair(all, a, b) {
  const both = all.filter(m => m.keys.includes(a) && m.keys.includes(b));
  if (!both.length || a === b) return null;
  const between = rivals(both, a).people.find(p => p.key === b);
  const side = k => {
    let wins = 0; for (const m of both) wins += m.rounds.filter(r => isWin(r) && m.keys[r.winnerIdx] === k).length;
    return { name: both.at(-1).names[both.at(-1).keys.indexOf(k)], wins, points: both.reduce((n, m) => n + m.totals[m.keys.indexOf(k)], 0) };
  };
  const gap = m => m.totals[m.keys.indexOf(a)] - m.totals[m.keys.indexOf(b)];
  return {
    games: both.length, rounds: both.reduce((n, m) => n + m.rounds.length, 0), since: both[0].session.startedAt, last: both.at(-1).session.startedAt,
    a: { ...side(a), above: both.filter(m => gap(m) > 0).length, fed: between.fedThem }, b: { ...side(b), above: both.filter(m => gap(m) < 0).length, fed: between.fedMe },
    net: between.net, recent: both.slice(-10).map(m => Math.sign(gap(m))), closest: card([...both].sort((x, y) => Math.abs(gap(x)) - Math.abs(gap(y)))[0]),
    bothUp: both.filter(m => m.totals[m.keys.indexOf(a)] > 0 && m.totals[m.keys.indexOf(b)] > 0).length,
  };
}

module.exports = { tables, rivals, style, analysis, records, hands, onThisDay, people, review, pair, keyOf, flows, HANDS };
