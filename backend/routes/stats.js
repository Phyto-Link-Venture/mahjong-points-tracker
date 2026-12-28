const router = require('express').Router();
const prisma = require('../db');
const requireAuth = require('../middleware/requireAuth');
const { wrap } = require('../lib/http');
const { ownerStats } = require('../lib/stats');

router.get('/', requireAuth, wrap(async (req, res) => {
  const sessions = await prisma.gameSession.findMany({
    where: { userId: req.user.id, deletedAt: null },
    select: { mode: true, players: true, rounds: true, settings: true, startedAt: true },
  });
  res.json({ stats: ownerStats(sessions), sessionCount: sessions.length });
}));
module.exports = router;
