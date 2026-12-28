const router = require('express').Router();
const prisma = require('../db');
const requireAuth = require('../middleware/requireAuth');
const { wrap, HttpError } = require('../lib/http');
const { makeAdminToken } = require('../lib/token');
const audit = require('../lib/audit');

// Checked against the database on every request, so removing an admin takes effect at once
router.use(requireAuth, requireAuth.humanOnly, wrap(async (req, res, next) => {
  const me = req.adminId ? null : await prisma.user.findUnique({ where: { id: req.user.id }, select: { isAdmin: true } });
  if (!me?.isAdmin) throw new HttpError(403, 'Admins only');
  next();
}));

router.get('/users', wrap(async (req, res) => {
  const [users, active] = await Promise.all([
    prisma.user.findMany({
      orderBy: { createdAt: 'asc' }, take: 500,
      select: { id: true, name: true, email: true, isAdmin: true, createdAt: true, _count: { select: { sessions: { where: { deletedAt: null } } } }, sessions: { orderBy: { syncedAt: 'desc' }, take: 1, select: { syncedAt: true } } },
    }),
    prisma.activityLog.groupBy({ by: ['actorId'], _max: { createdAt: true } }),
  ]);
  const last = new Map(active.map(a => [a.actorId, a._max.createdAt]));
  res.json({ users: users.map(({ _count, sessions, ...u }) => ({ ...u, games: _count.sessions,
    lastActive: [last.get(u.id), sessions[0]?.syncedAt].filter(Boolean).sort((a, b) => b - a)[0] || null })) });
}));

// Open a player's account for an hour. The player sees this in their own activity log.
router.post('/users/:id/open', wrap(async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.params.id }, select: { id: true, name: true, email: true, isAdmin: true } });
  if (!user) throw new HttpError(404, 'User not found');
  if (user.isAdmin) throw new HttpError(403, 'Admin accounts cannot be opened');
  await audit(prisma, req, { action: 'admin.open', resourceType: 'user', resourceId: user.id, ownerId: user.id, summary: `Opened the account of ${user.name} as admin` });
  res.json({ token: makeAdminToken(user, req.user.id), user: { id: user.id, name: user.name } });
}));

module.exports = router;
