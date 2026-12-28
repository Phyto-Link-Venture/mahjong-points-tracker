const router = require('express').Router();
const prisma = require('../db');
const requireAuth = require('../middleware/requireAuth');
const { wrap } = require('../lib/http');
const { profileFor } = require('../lib/stats');
const { titlesFor, MIN_ROUNDS } = require('../lib/titles');
const period = require('../lib/period');

// Me and my friends, totals only: a friend's opponents and match list stay private
router.get('/', requireAuth, wrap(async (req, res) => {
  const me = req.user.id, when = period(req.query);
  const year = period.seasonYear(req.query.season), season = year && { year, calendar: period.calendar(req.query.tz) };
  const who = { select: { id: true, name: true } };
  const [rows, links] = await Promise.all([
    prisma.friendship.findMany({ where: { acceptedAt: { not: null }, OR: [{ requesterId: me }, { addresseeId: me }] }, include: { requester: who, addressee: who }, orderBy: { acceptedAt: 'asc' }, take: 30 }),
    prisma.playerLink.findMany({ where: { ownerId: me }, orderBy: { createdAt: 'asc' } }),
  ]);
  const people = [{ id: me, name: req.user.name }, ...rows.map(r => (r.requesterId === me ? r.addressee : r.requester))];
  const players = await Promise.all(people.map(async u => {
    const p = await profileFor(u.id, when, { season });
    return { name: links.find(l => l.userId === u.id)?.name || u.name, me: u.id === me, ...(p.season ? { level: p.season.level, xp: p.season.xp, done: p.season.done, total: p.season.total } : {}),
      gamesPlayed: p.gamesPlayed, decidedRounds: p.decidedRounds, wins: p.wins, winRate: p.winRate, dealInRate: p.dealInRate, avgFan: p.avgFan,
      selfDrawWins: p.selfDrawWins, limitHands: p.limitHands, netPoints: p.netPoints, firstPlaces: p.firstPlaces, bestStreak: p.bestStreak, recentForm: p.recentForm };
  }));
  res.json({ players: players.filter(p => p.gamesPlayed > 0).sort((a, b) => b.netPoints - a.netPoints), titles: titlesFor(players), minRounds: MIN_ROUNDS });
}));
module.exports = router;
