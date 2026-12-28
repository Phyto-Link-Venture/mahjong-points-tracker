const router = require('express').Router();
const { Prisma } = require('@prisma/client');
const prisma = require('../db');
const requireAuth = require('../middleware/requireAuth');
const { wrap, HttpError } = require('../lib/http');
const { matchesOf, seasonsFor, totalsOf } = require('../lib/stats');
const { cleanLook, tierOf, LEVEL } = require('../lib/look');
const { finished } = require('../lib/groups');
const { XP, give } = require('../lib/rewards');
const period = require('../lib/period');
const audit = require('../lib/audit');
const { sharedMatch } = require('../lib/seats');
router.use(requireAuth, requireAuth.humanOnly);

const best = async (id, tz) => Math.max(0, ...(await seasonsFor(id, period.calendar(tz))).map(s => s.level));
router.get('/', wrap(async (req, res) => {
  const [user, level] = await Promise.all([prisma.user.findUnique({ where: { id: req.user.id }, select: { look: true } }), best(req.user.id, req.query.tz)]);
  res.json({ look: cleanLook(user?.look || {}), tier: tierOf(level), needs: LEVEL });
}));
router.put('/', wrap(async (req, res) => {
  const look = { ...cleanLook(req.body), tier: tierOf(await best(req.user.id, req.query.tz)) };   // what is unlocked is decided here, not by the phone
  await prisma.user.update({ where: { id: req.user.id }, data: { look: look ?? Prisma.DbNull } });
  res.json({ look });
}));
// Winning a revenge match: once a day
router.post('/revenge', wrap(async (req, res) => {
  const { matches } = await matchesOf(req.user.id), m = matches.find(x => x.session.id === req.body.sessionId), r = m?.session.settings?.revenge;
  if (!r || r.from !== m.seat || !finished(m.session) || m.session.rounds.length < 4) throw new HttpError(409, 'This reward is not ready yet');
  const totals = totalsOf(m.session);
  if (!(totals[r.from] > totals[r.to])) throw new HttpError(409, 'This reward is not ready yet');
  const calendar = period.calendar(req.query.tz), at = m.session.startedAt;
  res.json({ given: await prisma.$transaction(tx => give(tx, req.user.id, 'revenge', calendar.day(at), calendar.year(at))), points: XP.revenge });
}));

// A player's own recorded shout: plain 16 kHz sound, 3 seconds at most. Heard only by people who shared a match with them.
function wav(data) {
  const b = typeof data === 'string' && data.length < 140000 ? Buffer.from(data, 'base64') : Buffer.alloc(0);
  if (b.length < 1000 || b.length > 44 + 96100 || b.toString('latin1', 0, 4) !== 'RIFF' || b.toString('latin1', 8, 16) !== 'WAVEfmt ' || b.toString('latin1', 36, 40) !== 'data' || b.readUInt32LE(24) !== 16000 || b.readUInt32LE(40) !== b.length - 44) throw new HttpError(400, 'Invalid recording');
  return b;
}
router.get('/shout', wrap(async (req, res) => {
  const s = await prisma.shout.findUnique({ where: { userId: req.user.id } });
  res.set('Cache-Control', 'private, no-store').json({ sound: s ? Buffer.from(s.sound).toString('base64') : null });
}));
router.get('/shout/:userId', wrap(async (req, res) => {
  const s = await prisma.shout.findUnique({ where: { userId: req.params.userId } });
  if (!s || (s.userId !== req.user.id && !(await sharedMatch(req.user.id, s.userId)))) throw new HttpError(404, 'Not found');
  res.set('Cache-Control', 'private, no-store').json({ sound: Buffer.from(s.sound).toString('base64') });
}));
router.put('/shout', wrap(async (req, res) => {
  const sound = wav(req.body.sound);
  await prisma.$transaction(async tx => {
    await tx.shout.upsert({ where: { userId: req.user.id }, create: { userId: req.user.id, sound }, update: { sound } });
    await audit(tx, req, { action: 'user.shout', resourceType: 'user', resourceId: req.user.id, summary: 'Saved a win shout' });
  });
  res.json({ ok: true });
}));
router.delete('/shout', wrap(async (req, res) => {
  await prisma.$transaction(async tx => {
    await tx.shout.deleteMany({ where: { userId: req.user.id } });
    const { look } = await tx.user.findUnique({ where: { id: req.user.id }, select: { look: true } });
    if (look?.sound === 'own') await tx.user.update({ where: { id: req.user.id }, data: { look: { ...look, sound: 'none' } } });
    await audit(tx, req, { action: 'user.shout', resourceType: 'user', resourceId: req.user.id, summary: 'Deleted a win shout' });
  });
  res.json({ ok: true });
}));
module.exports = router;
