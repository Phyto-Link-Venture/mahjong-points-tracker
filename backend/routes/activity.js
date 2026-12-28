const router = require('express').Router();
const prisma = require('../db');
const requireAuth = require('../middleware/requireAuth');
const { wrap } = require('../lib/http');

// What I did, plus what others did in my records
router.get('/', requireAuth, wrap(async (req, res) => {
  const { action, resourceId, before, from, to } = req.query;
  const date = v => { const d = new Date(v); return v && !Number.isNaN(d.getTime()) ? d : undefined; };
  const rows = await prisma.activityLog.findMany({
    where: {
      OR: [{ actorId: req.user.id }, { ownerId: req.user.id }],
      ...(action ? { action: { startsWith: String(action) } } : {}),
      ...(resourceId ? { resourceId: String(resourceId) } : {}),
      createdAt: { lt: date(before), gte: date(from), lte: date(to) },
    },
    orderBy: { createdAt: 'desc' }, take: 50,
    select: { id: true, createdAt: true, actorType: true, actorId: true, action: true, resourceId: true, summary: true, changes: true },
  });
  const users = await prisma.user.findMany({ where: { id: { in: [...new Set(rows.map(r => r.actorId).filter(Boolean))] } }, select: { id: true, name: true } });
  const names = new Map(users.map(u => [u.id, u.name]));
  res.json({ entries: rows.map(({ actorId, ...r }) => ({ ...r, actor: names.get(actorId) || null })), hasMore: rows.length === 50 });
}));
module.exports = router;
