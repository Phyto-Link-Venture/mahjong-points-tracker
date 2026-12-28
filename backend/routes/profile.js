const router = require('express').Router();
const requireAuth = require('../middleware/requireAuth');
const { wrap } = require('../lib/http');
const { profileFor } = require('../lib/stats');
const prisma = require('../db');
const period = require('../lib/period');

// When the first game was, so the app knows which years to offer
router.get('/first', requireAuth, wrap(async (req, res) => {
  const links = await prisma.playerLink.findMany({ where: { userId: req.user.id }, select: { ownerId: true } });
  const first = await prisma.gameSession.findFirst({ where: { userId: { in: [req.user.id, ...links.map(l => l.ownerId)] }, deletedAt: null }, orderBy: { startedAt: 'asc' }, select: { startedAt: true } });
  res.json({ firstGameAt: first?.startedAt || null });
}));

router.get('/', requireAuth, wrap(async (req, res) => {
  res.json({ profile: { name: req.user.name, ...(await profileFor(req.user.id, period(req.query))) } });
}));
module.exports = router;
