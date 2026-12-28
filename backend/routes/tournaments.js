const router = require('express').Router();
const { Prisma } = require('@prisma/client');
const prisma = require('../db');
const requireAuth = require('../middleware/requireAuth');
const { wrap, HttpError } = require('../lib/http');
const { nameKey } = require('../lib/names');
const { areFriends } = require('../lib/friends');
const { seating, standings } = require('../lib/seating');
const audit = require('../lib/audit');
router.use(requireAuth, requireAuth.humanOnly);

const plays = (t, id) => t.ownerId === id || t.players.some(p => p.userId === id);
async function find(req) {
  const t = await prisma.tournament.findFirst({ where: { id: req.params.id, deletedAt: null, cup: { equals: Prisma.DbNull } } });
  if (!t || !plays(t, req.user.id)) throw new HttpError(404, 'Not found');
  return t;
}
const view = (t, me) => ({ id: t.id, name: t.name, createdAt: t.createdAt, owner: t.ownerId === me, players: t.players.map(p => ({ name: p.name, userId: p.userId, me: p.userId === me })), sittings: t.sittings, standings: standings(t.players, t.sittings), done: t.sittings.flat().every(x => x.scores) });

router.get('/', wrap(async (req, res) => {
  const rows = await prisma.tournament.findMany({ where: { deletedAt: null, cup: { equals: Prisma.DbNull }, OR: [{ ownerId: req.user.id }, { players: { array_contains: [{ userId: req.user.id }] } }] }, orderBy: { createdAt: 'desc' }, take: 30 });
  res.json({ tournaments: rows.map(t => { const v = view(t, req.user.id); return { id: t.id, name: t.name, createdAt: t.createdAt, players: t.players.length, done: v.done, winner: v.done ? v.standings[0].name : null }; }) });
}));
router.post('/', wrap(async (req, res) => {
  const name = String(req.body.name || '').trim().slice(0, 30), people = Array.isArray(req.body.players) ? req.body.players : [], sittings = Number(req.body.sittings), prefer = Number(req.body.prefer) === 4 ? 4 : 3;
  const players = people.map(p => ({ name: String(p?.name || '').trim().slice(0, 40), userId: typeof p?.userId === 'string' ? p.userId : null }));
  if (!name || players.length < 6 || players.length > 12 || players.some(p => !p.name) || new Set(players.map(p => nameKey(p.name))).size !== players.length) throw new HttpError(400, 'A tournament needs 6 to 12 different names');
  if (!Number.isInteger(sittings) || sittings < 1 || sittings > 6) throw new HttpError(400, 'Invalid number of sittings');
  for (const p of players) if (p.userId && p.userId !== req.user.id && !await areFriends(prisma, req.user.id, p.userId)) throw new HttpError(403, 'Only friends can be added');
  const t = await prisma.$transaction(async tx => {
    const row = await tx.tournament.create({ data: { ownerId: req.user.id, name, players, sittings: seating(players.length, sittings, prefer) } });
    await audit(tx, req, { action: 'tournament.create', resourceType: 'tournament', resourceId: row.id, summary: 'Started a tournament' });
    return row;
  });
  res.json({ tournament: view(t, req.user.id) });
}));
router.get('/:id', wrap(async (req, res) => res.json({ tournament: view(await find(req), req.user.id) })));
// The organiser, or someone sitting at that table, enters its result. scores null clears it.
router.put('/:id/result', wrap(async (req, res) => {
  await find(req);
  const { sitting, table, scores } = req.body;
  const saved = await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "Tournament" WHERE id = ${req.params.id} FOR UPDATE`;
    const t = await tx.tournament.findUnique({ where: { id: req.params.id } }), cell = t.sittings[sitting]?.[table];
    if (!cell) throw new HttpError(404, 'Not found');
    if (t.ownerId !== req.user.id && !cell.seats.some(i => t.players[i].userId === req.user.id)) throw new HttpError(403, 'Only players at this table can enter its result');
    if (scores !== null && (!Array.isArray(scores) || scores.length !== cell.seats.length || scores.some(v => !Number.isInteger(v) || Math.abs(v) > 99999))) throw new HttpError(400, 'Invalid result');
    cell.scores = scores;
    const row = await tx.tournament.update({ where: { id: t.id }, data: { sittings: t.sittings } });
    await audit(tx, req, { action: 'tournament.result', resourceType: 'tournament', resourceId: t.id, ownerId: t.ownerId, summary: 'Entered a tournament result', changes: { sitting, table, scores } });
    return row;
  });
  res.json({ tournament: view(saved, req.user.id) });
}));
router.delete('/:id', wrap(async (req, res) => {
  const t = await find(req);
  if (t.ownerId !== req.user.id) throw new HttpError(403, 'Only the organiser can do this');
  await prisma.$transaction(async tx => { await tx.tournament.update({ where: { id: t.id }, data: { deletedAt: new Date() } }); await audit(tx, req, { action: 'tournament.delete', resourceType: 'tournament', resourceId: t.id, summary: 'Deleted a tournament' }); });
  res.json({ ok: true });
}));
module.exports = router;
