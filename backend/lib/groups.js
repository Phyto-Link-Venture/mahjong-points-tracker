// Clubs: everything is worked out from matches where at least three members sat at the table.
const prisma = require('../db');
const MJ = require('./scoring');
const { nameKey } = require('./names');
const { hash } = require('./fun');
const { progress } = require('./seasons');

const list = v => (Array.isArray(v) ? v : []);
const settingsOf = s => ({ maxFan: 10, ...(s.settings || {}), mode: s.mode });
const IDLE = 30 * 60000;
// A match counts once it is over: the app marks it, or nobody has recorded a round for half an hour
function finished(s, now = Date.now()) {
  if (s.settings?.done) return true;
  const last = Math.max(0, ...list(s.rounds).map(r => (Number(r?.ts) > 1e12 ? Number(r.ts) : 0)));
  return now - (last || new Date(s.startedAt).getTime()) > IDLE;
}

async function matchesOfGroup(memberIds) {
  const [sessions, links] = await Promise.all([
    prisma.gameSession.findMany({ where: { userId: { in: memberIds }, deletedAt: null }, select: { id: true, userId: true, mode: true, players: true, rounds: true, settings: true, startedAt: true }, orderBy: { startedAt: 'asc' } }),
    prisma.playerLink.findMany({ where: { ownerId: { in: memberIds }, userId: { in: memberIds } }, select: { ownerId: true, nameKey: true, userId: true } }),
  ]);
  const at = new Map(links.map(l => [`${l.ownerId}|${l.nameKey}`, l.userId]));
  return sessions.flatMap(session => {
    const seats = list(session.players).map(p => at.get(`${session.userId}|${nameKey(p)}`) || null);
    if (!list(session.rounds).length || new Set(seats.filter(Boolean)).size < 3 || !finished(session)) return [];
    return [{ session, seats, totals: MJ.computeTotals(session.rounds, settingsOf(session)).map(v => v || 0) }];
  });
}
const pointsOf = (m, id) => m.totals[m.seats.indexOf(id)];

// The belt goes to the first sole winner. It is only at stake when the holder plays; a tie at the top keeps it.
function belt(matches) {
  const history = [];
  let now = null;
  for (const m of matches) {
    const top = Math.max(...m.totals), winners = m.totals.filter(v => v === top).length, champion = winners === 1 ? m.seats[m.totals.indexOf(top)] : null;
    if (!now) { if (champion && top > 0) { now = { userId: champion, from: m.session.startedAt, to: null, defences: 0, beat: null }; history.push(now); } continue; }
    if (!m.seats.includes(now.userId)) continue;
    if (champion && champion !== now.userId) { now.to = m.session.startedAt; now = { userId: champion, from: m.session.startedAt, to: null, defences: 0, beat: now.userId }; history.push(now); }
    else now.defences++;
  }
  return { holder: now, history: history.slice(-20).reverse(), changes: Math.max(0, history.length - 1), longest: [...history].sort((a, b) => b.defences - a.defences)[0] || null };
}

function table(matches, ids) {
  return ids.map(id => {
    const mine = matches.filter(m => m.seats.includes(id));
    let wins = 0, decided = 0;
    for (const m of mine) for (const r of m.session.rounds) if (r.outcome === 'self' || r.outcome === 'discard') { decided++; if (m.seats[r.winnerIdx] === id) wins++; }
    return { userId: id, games: mine.length, points: mine.reduce((n, m) => n + pointsOf(m, id), 0), firsts: mine.filter(m => m.totals.every(v => v <= pointsOf(m, id))).length, winRate: decided ? Math.round(wins / decided * 1000) / 10 : 0 };
  }).sort((a, b) => (b.games > 0) - (a.games > 0) || b.points - a.points);
}

// One shared goal per month. The goal grows with the number of members.
const CHALLENGES = [['self', 5], ['flowers', 12], ['games', 3], ['bank', 4], ['limit', 2], ['kongs', 3], ['fan', 60], ['ron', 7]];
function challenge(groupId, month, matches, ids, monthOf) {
  const now = matches.filter(m => monthOf(m.session.startedAt) === month);
  const index = Number(month.slice(0, 4)) * 12 + Number(month.slice(5));   // moves one step each month, so it never repeats right away
  const [key, each] = CHALLENGES[(hash(groupId) + index * 3) % CHALLENGES.length], goal = each * ids.length;
  const people = ids.map(id => ({ userId: id, value: progress(now.filter(m => m.seats.includes(id)).map(m => ({ session: m.session, seat: m.seats.indexOf(id), totals: m.totals, people: [] })), monthOf)[key] })).filter(p => p.value > 0).sort((a, b) => b.value - a.value);
  const value = people.reduce((n, p) => n + p.value, 0);
  return { key, goal, value, done: value >= goal, people };
}
const monthBefore = month => { const [y, m] = month.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; };
// Last month's best player is this month's boss. Finish above the boss in any match to beat them.
function boss(month, matches, ids, monthOf) {
  const [best] = table(matches.filter(m => monthOf(m.session.startedAt) === monthBefore(month)), ids);
  if (!best || !best.games || best.points <= 0) return null;
  const fights = matches.filter(m => monthOf(m.session.startedAt) === month && m.seats.includes(best.userId));
  const beaten = ids.filter(id => id !== best.userId && fights.some(m => m.seats.includes(id) && pointsOf(m, id) > pointsOf(m, best.userId)));
  return { userId: best.userId, points: best.points, fights: fights.length, beaten };
}
// Two teams per season: 3 points for first, 1 for second, divided by team size so uneven teams stay fair
function teams(members, matches) {
  const side = new Map(members.map((m, i) => [m.userId, m.team === 0 || m.team === 1 ? m.team : i % 2]));
  const sides = [0, 1].map(team => ({ team, members: members.filter(m => side.get(m.userId) === team).map(m => m.userId), raw: 0 }));
  for (const m of matches) m.seats.forEach(id => {
    if (!id) return;
    const place = m.totals.filter(v => v > pointsOf(m, id)).length;
    sides[side.get(id)].raw += place === 0 ? 3 : place === 1 ? 1 : 0;
  });
  return sides.map(s => ({ team: s.team, members: s.members, score: s.members.length ? Math.round(s.raw / s.members.length * 10) / 10 : 0 }));
}

module.exports = { matchesOfGroup, belt, table, challenge, boss, teams, finished, monthBefore, CHALLENGES };
