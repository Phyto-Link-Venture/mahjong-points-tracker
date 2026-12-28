const MJ = require('./scoring');
const prisma = require('../db');
const { nameKey } = require('./names');
const { seasonFor } = require('./seasons');
const { sumFor } = require('./rewards');
const { placeName, placeKey } = require('./places');

const isWin = r => r.outcome === 'self' || r.outcome === 'discard';
const pct = (a, b) => (b > 0 ? +(a / b * 100).toFixed(1) : 0);
const list = v => (Array.isArray(v) ? v : []);
const settingsOf = s => ({ maxFan: 10, ...(s.settings || {}), mode: s.mode });
const formOf = pts => (pts > 0 ? 'W' : pts < 0 ? 'L' : 'D');

function totalsOf(session) {
  const totals = MJ.computeTotals(list(session.rounds), settingsOf(session));
  return totals.map(v => (Number.isFinite(v) ? v : 0));
}

function emptyTally() {
  return { gamesPlayed: 0, totalRounds: 0, decidedRounds: 0, wins: 0, selfDrawWins: 0, discardWins: 0,
    dealIns: 0, totalFan: 0, bestFan: 0, limitHands: 0, netPoints: 0 };
}

function addGame(tally, session, seat, totals) {
  const maxFan = settingsOf(session).maxFan;
  tally.gamesPlayed++;
  tally.netPoints += totals[seat] || 0;
  for (const r of list(session.rounds)) {
    tally.totalRounds++;
    if (!isWin(r)) continue;
    tally.decidedRounds++;
    if (r.outcome === 'discard' && r.discarderIdx === seat) tally.dealIns++;
    if (r.winnerIdx !== seat) continue;
    const fan = Number(r.fan) || 0;
    tally.wins++;
    if (r.outcome === 'self') tally.selfDrawWins++; else tally.discardWins++;
    tally.totalFan += fan;
    tally.bestFan = Math.max(tally.bestFan, fan);
    if (fan >= maxFan) tally.limitHands++;
  }
}

function finish(tally) {
  return { ...tally, winRate: pct(tally.wins, tally.decidedRounds), dealInRate: pct(tally.dealIns, tally.decidedRounds),
    avgFan: tally.wins > 0 ? +(tally.totalFan / tally.wins).toFixed(1) : 0 };
}

const winsAt = (session, seat) => list(session.rounds).filter(r => isWin(r) && r.winnerIdx === seat).length;

// Everyone in one person's records. Spellings of a name are grouped; the newest spelling is shown.
function ownerStats(sessions) {
  const byKey = new Map();
  const newestFirst = [...sessions].sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt));
  for (const session of newestFirst) {
    const players = list(session.players);
    const totals = totalsOf(session);
    players.forEach((name, seat) => {
      const key = nameKey(name);
      if (!byKey.has(key)) byKey.set(key, { name, key, tally: emptyTally(), recentForm: [], h2h: {} });
      const entry = byKey.get(key);
      addGame(entry.tally, session, seat, totals);
      if (entry.recentForm.length < 5) entry.recentForm.push(formOf(totals[seat]));
      players.forEach((opponent, other) => {
        const oppKey = nameKey(opponent);
        if (other === seat || oppKey === key) return;
        const rec = entry.h2h[oppKey] ||= { sessions: 0, aWins: 0, bWins: 0 };
        rec.sessions++;
        rec.aWins += winsAt(session, seat);
        rec.bWins += winsAt(session, other);
      });
    });
  }
  return [...byKey.values()].map(e => ({
    name: e.name, key: e.key, ...finish(e.tally), recentForm: e.recentForm,
    h2h: Object.fromEntries(Object.entries(e.h2h).map(([k, rec]) => [byKey.get(k).name, rec])),
  })).sort((a, b) => b.winRate - a.winRate || b.wins - a.wins);
}

// One person's matches across every scorekeeper who linked them, oldest first
async function matchesOf(userId, when = {}) {
  const myLinks = await prisma.playerLink.findMany({
    where: { userId }, include: { owner: { select: { id: true, name: true } } }, orderBy: { createdAt: 'asc' },
  });
  const ownerIds = [...new Set(myLinks.map(l => l.ownerId))];
  const [sessions, allLinks] = ownerIds.length === 0 ? [[], []] : await Promise.all([
    prisma.gameSession.findMany({
      where: { userId: { in: ownerIds }, deletedAt: null, ...when },
      select: { id: true, userId: true, mode: true, players: true, rounds: true, settings: true, place: true, startedAt: true },
      orderBy: { startedAt: 'asc' },
    }),
    prisma.playerLink.findMany({ where: { ownerId: { in: ownerIds } }, include: { user: { select: { name: true } } } }),
  ]);
  const linkAt = new Map(allLinks.map(l => [`${l.ownerId}|${l.nameKey}`, l]));
  const matches = [];
  for (const session of sessions) {
    const players = list(session.players);
    const linkOf = i => linkAt.get(`${session.userId}|${nameKey(players[i])}`);
    const seat = players.findIndex((_, i) => linkOf(i)?.userId === userId);
    if (seat < 0 || list(session.rounds).length === 0) continue;
    const people = players.flatMap((name, i) => (i === seat ? [] : [linkOf(i) ? `u:${linkOf(i).userId}` : `n:${nameKey(name)}`]));
    matches.push({ session, players, linkOf, seat, people, totals: totalsOf(session) });
  }
  return { myLinks, matches };
}

// season: { year, calendar } adds that year's achievements. places: only for the player's own screen.
async function profileFor(userId, when = {}, { season, places } = {}) {
  const { myLinks, matches } = await matchesOf(userId, when);
  const ownerName = new Map(myLinks.map(l => [l.ownerId, l.owner.name]));

  const tally = emptyTally();
  const games = [];
  const opponents = new Map();
  const gamesPerLink = new Map();
  let netCash = 0;

  const atPlace = new Map();

  for (const { session, players, linkOf, seat, totals } of matches) {
    addGame(tally, session, seat, totals);
    const points = totals[seat];
    const cash = Math.round(points * (session.settings?.pointValue ?? 0.1) * 100) / 100;
    netCash += cash;
    const linkId = linkOf(seat).id;
    gamesPerLink.set(linkId, (gamesPerLink.get(linkId) || 0) + 1);

    players.forEach((name, other) => {
      if (other === seat) return;
      const link = linkOf(other);
      const id = link ? `u:${link.userId}` : `n:${nameKey(name)}`;
      if (!opponents.has(id)) opponents.set(id, { name: link ? link.user.name : name, games: 0, myWins: 0, theirWins: 0 });
      const rec = opponents.get(id);
      rec.games++;
      rec.myWins += winsAt(session, seat);
      rec.theirWins += winsAt(session, other);
    });

    const place = places ? placeName(session.place) : null;
    if (place) {
      const key = placeKey(place);
      if (!atPlace.has(key)) atPlace.set(key, { name: place, tally: emptyTally() });
      addGame(atPlace.get(key).tally, session, seat, totals);
    }

    games.push({
      ...(place ? { place } : {}),
      id: session.id, startedAt: session.startedAt, mode: session.mode, recordedBy: ownerName.get(session.userId),
      rounds: list(session.rounds).length, wins: winsAt(session, seat), points, cash,
      rank: 1 + totals.filter(v => v > points).length,
      players: players.map((name, i) => ({ name, points: totals[i], me: i === seat })),
    });
  }

  let running = 0, streak = 0, bestStreak = 0;
  for (const g of games) { streak = g.points > 0 ? streak + 1 : 0; bestStreak = Math.max(bestStreak, streak); }
  const trend = games.map(g => ({ startedAt: g.startedAt, points: g.points, total: (running += g.points) }));
  games.reverse();
  return {
    ...finish(tally),
    netCash: Math.round(netCash * 100) / 100,
    firstPlaces: games.filter(g => g.rank === 1).length,
    bestStreak, streak,
    recentForm: games.slice(0, 5).map(g => formOf(g.points)),
    trend, games: games.slice(0, 50),
    opponents: [...opponents.values()].sort((a, b) => b.games - a.games),
    ...(places ? { places: [...atPlace.values()].map(p => { const f = finish(p.tally); return { name: p.name, games: f.gamesPlayed, winRate: f.winRate, points: f.netPoints }; }).sort((a, b) => b.games - a.games) } : {}),
    ...(season ? { season: seasonFor(season.year, matches, season.calendar.month, await sumFor(userId, season.year)) } : {}),
    links: myLinks.map(l => ({ id: l.id, name: l.name, owner: l.owner.name, own: l.ownerId === userId, games: gamesPerLink.get(l.id) || 0 })),
  };
}

// Every season this person has played, newest first
async function seasonsFor(userId, calendar) {
  const { matches } = await matchesOf(userId);
  const byYear = new Map();
  for (const m of matches) { const y = calendar.year(m.session.startedAt); if (!byYear.has(y)) byYear.set(y, []); byYear.get(y).push(m); }
  const extra = new Map((await prisma.xpAward.groupBy({ by: ['year'], where: { userId }, _sum: { points: true } })).map(x => [x.year, x._sum.points]));
  return [...byYear].sort((a, b) => b[0] - a[0]).map(([year, own]) => { const { achievements, ...s } = seasonFor(year, own, calendar.month, extra.get(year) || 0); return { ...s, special: achievements[0].done }; });
}

module.exports = { matchesOf, ownerStats, profileFor, seasonsFor, totalsOf };
