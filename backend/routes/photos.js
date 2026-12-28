// Photos of winning hands. Only the people who sat in that match can see them: not friends, watchers, admins or API keys.
const router = require('express').Router();
const prisma = require('../db');
const requireAuth = require('../middleware/requireAuth');
const { wrap, HttpError } = require('../lib/http');
const { sat, myKeys } = require('../lib/seats');
const audit = require('../lib/audit');

const MAX = 900 * 1024, MAX_THUMB = 80 * 1024, PER_ROUND = 3, PER_USER = 1000, PAGE = 12;
router.use(requireAuth, (req, res, next) => next(req.adminId || req.apiKey ? new HttpError(403, 'Not available to admins') : undefined));

function jpeg(data, max) {
  if (typeof data !== 'string' || data.length > max * 1.4) throw new HttpError(400, 'Invalid image');
  const b = Buffer.from(data, 'base64');
  if (b.length < 200 || b.length > max || b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) throw new HttpError(400, 'Invalid image');
  if (b.includes('Exif\0\0')) throw new HttpError(400, 'Invalid image');   // camera data can hold the exact position; the app removes it first
  return b;
}
async function match(req, id) {
  const s = typeof id === 'string' && await prisma.gameSession.findFirst({ where: { id, deletedAt: null } });
  if (!s || !sat(s, req.user.id, (await myKeys(req.user.id)).keys)) throw new HttpError(404, 'Not found');
  return s;
}

router.post('/', wrap(async (req, res) => {
  const { sessionId, roundId, caption } = req.body;
  const s = await match(req, sessionId);
  if (typeof roundId !== 'string' || !s.rounds.some(r => r.id === roundId)) throw new HttpError(404, 'Not found');
  const image = jpeg(req.body.image, MAX), thumb = jpeg(req.body.thumb, MAX_THUMB);
  const [here, mine] = await Promise.all([prisma.photo.count({ where: { sessionId, roundId } }), prisma.photo.count({ where: { userId: req.user.id } })]);
  if (here >= PER_ROUND || mine >= PER_USER) throw new HttpError(409, 'Too many photos', 'photo_limit');
  const photo = await prisma.$transaction(async tx => {
    const p = await tx.photo.create({ data: { sessionId, roundId, userId: req.user.id, image, thumb, caption: String(caption || '').trim().slice(0, 60) || null }, select: { id: true } });
    await audit(tx, req, { action: 'session.photo', resourceType: 'session', resourceId: sessionId, ownerId: s.userId, summary: 'Added a photo to a game' });
    return p;
  });
  res.json({ photo });
}));

router.get('/', wrap(async (req, res) => {
  const before = req.query.before ? new Date(req.query.before) : null;
  if (before && Number.isNaN(before.getTime())) throw new HttpError(400, 'Invalid before');
  const { keys, owners } = await myKeys(req.user.id);
  const sessions = (await prisma.gameSession.findMany({ where: { userId: { in: owners }, deletedAt: null, photos: { some: {} }, ...(req.query.session ? { id: String(req.query.session) } : {}) },
    select: { id: true, userId: true, players: true, rounds: true, startedAt: true } })).filter(s => sat(s, req.user.id, keys));
  const byId = new Map(sessions.map(s => [s.id, s]));
  const rows = await prisma.photo.findMany({ where: { sessionId: { in: [...byId.keys()] }, ...(before ? { createdAt: { lt: before } } : {}) }, orderBy: { createdAt: 'desc' }, take: PAGE + 1,
    select: { id: true, sessionId: true, roundId: true, userId: true, thumb: true, caption: true, createdAt: true } });
  res.json({
    hasMore: rows.length > PAGE,
    photos: rows.slice(0, PAGE).map(p => {
      const s = byId.get(p.sessionId), n = s.rounds.findIndex(r => r.id === p.roundId), r = s.rounds[n];
      return { id: p.id, sessionId: p.sessionId, roundId: p.roundId, thumb: `data:image/jpeg;base64,${Buffer.from(p.thumb).toString('base64')}`, caption: p.caption, createdAt: p.createdAt,
        startedAt: s.startedAt, round: n + 1 || null, winner: r?.winnerIdx != null ? s.players[r.winnerIdx] : null, fan: r?.winnerIdx != null ? r.fan : null, canDelete: p.userId === req.user.id || s.userId === req.user.id };
    }),
  });
}));

router.get('/:id', wrap(async (req, res) => {
  const p = await prisma.photo.findUnique({ where: { id: req.params.id }, select: { sessionId: true, image: true } });
  if (!p) throw new HttpError(404, 'Not found');
  await match(req, p.sessionId);
  res.set('Cache-Control', 'private, no-store').json({ image: `data:image/jpeg;base64,${Buffer.from(p.image).toString('base64')}` });
}));

// Gone for good. The person who took it and the scorekeeper can do this.
router.delete('/:id', wrap(async (req, res) => {
  const p = await prisma.photo.findUnique({ where: { id: req.params.id }, select: { id: true, userId: true, sessionId: true } });
  if (!p) throw new HttpError(404, 'Not found');
  const s = await prisma.gameSession.findUnique({ where: { id: p.sessionId }, select: { userId: true } });
  if (p.userId !== req.user.id && s.userId !== req.user.id) throw new HttpError(404, 'Not found');
  await prisma.$transaction(async tx => {
    await tx.photo.delete({ where: { id: p.id } });
    await audit(tx, req, { action: 'session.photo', resourceType: 'session', resourceId: p.sessionId, ownerId: s.userId, summary: 'Deleted a photo from a game' });
  });
  res.json({ ok: true });
}));
module.exports = router;
