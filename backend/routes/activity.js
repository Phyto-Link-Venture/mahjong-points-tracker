const router = require('express').Router();
const prisma = require('../db');
const requireAuth = require('../middleware/requireAuth');
const { wrap, HttpError } = require('../lib/http');

// What I did, plus what others did in my records. Admins can ask for everyone (?all=1) or one player (?user=<id>).
router.get('/', requireAuth, wrap(async (req, res) => {
  const { action, resourceId, before, from, to, all, user } = req.query;
  const wide = all === '1' || user;
  if (wide) {
    const me = req.apiKey || req.adminId ? null : await prisma.user.findUnique({ where: { id: req.user.id }, select: { isAdmin: true } });
    if (!me?.isAdmin) throw new HttpError(403, 'Admins only');
  }
  const who = user ? String(user) : req.user.id;
  const date = v => { const d = new Date(v); return v && !Number.isNaN(d.getTime()) ? d : undefined; };
  const rows = await prisma.activityLog.findMany({
    where: {
      ...(wide && !user ? {} : { OR: [{ actorId: who }, { ownerId: who }] }),
      ...(action ? { action: { startsWith: String(action) } } : {}),
      ...(resourceId ? { resourceId: String(resourceId) } : {}),
      createdAt: { lt: date(before), gte: date(from), lte: date(to) },
    },
    orderBy: { createdAt: 'desc' }, take: 50,
    select: { id: true, createdAt: true, actorType: true, actorId: true, ownerId: true, action: true, resourceId: true, summary: true, changes: true },
  });
  const users = await prisma.user.findMany({ where: { id: { in: [...new Set(rows.flatMap(r => [r.actorId, r.ownerId]).filter(Boolean))] } }, select: { id: true, name: true } });
  const names = new Map(users.map(u => [u.id, u.name]));
  res.json({ entries: rows.map(({ actorId, ownerId, ...r }) => ({ ...r, actor: names.get(actorId) || null, ...(wide && ownerId !== actorId ? { owner: names.get(ownerId) || null } : {}) })), hasMore: rows.length === 50 });
}));
module.exports = router;
