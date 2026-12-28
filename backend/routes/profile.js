const router = require('express').Router();
const requireAuth = require('../middleware/requireAuth');
const { wrap } = require('../lib/http');
const { profileFor, seasonsFor } = require('../lib/stats');
const prisma = require('../db');
const period = require('../lib/period');

// When the first game was, so the app knows which years to offer
router.get('/first', requireAuth, wrap(async (req, res) => {
  const links = await prisma.playerLink.findMany({ where: { userId: req.user.id }, select: { ownerId: true } });
  const first = await prisma.gameSession.findFirst({ where: { userId: { in: [req.user.id, ...links.map(l => l.ownerId)] }, deletedAt: null }, orderBy: { startedAt: 'asc' }, select: { startedAt: true } });
  res.json({ firstGameAt: first?.startedAt || null });
}));

router.get('/seasons', requireAuth, wrap(async (req, res) => {
  res.json({ seasons: await seasonsFor(req.user.id, period.calendar(req.query.tz)) });
}));

router.get('/', requireAuth, wrap(async (req, res) => {
  const year = period.seasonYear(req.query.season), calendar = period.calendar(req.query.tz);
  const options = { season: year && { year, calendar }, places: !req.adminId && !req.apiKey };
  res.json({ profile: { name: req.user.name, ...(await profileFor(req.user.id, period(req.query), options)) } });
}));
module.exports = router;
