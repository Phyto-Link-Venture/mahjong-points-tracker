const crypto = require('crypto');
const router = require('express').Router();
const prisma = require('../db');
const requireAuth = require('../middleware/requireAuth');
const { wrap, HttpError } = require('../lib/http');
const { areFriends } = require('../lib/friends');
const period = require('../lib/period');
const G = require('../lib/groups');
const { XP, give } = require('../lib/rewards');
const audit = require('../lib/audit');

const CODE = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', MAX_MEMBERS = 30, MAX_GROUPS = 20;
const newCode = () => Array.from({ length: 8 }, () => CODE[crypto.randomInt(CODE.length)]).join('');
const text = (v, max) => { const s = String(v ?? '').replace(/\s+/g, ' ').trim(); if (!s || [...s].length > max) throw new HttpError(400, 'Invalid name'); return s; };
router.use(requireAuth, requireAuth.humanOnly);

const members = { include: { user: { select: { id: true, name: true } } }, orderBy: { joinedAt: 'asc' } };
async function mine(req, id = req.params.id) {
  const g = await prisma.group.findFirst({ where: { id, deletedAt: null, members: { some: { userId: req.user.id } } }, include: { members } });
  if (!g) throw new HttpError(404, 'Not found');
  return g;
}
const owned = async req => { const g = await mine(req); if (g.ownerId !== req.user.id) throw new HttpError(403, 'Only the club owner can do this'); return g; };
const log = (tx, req, g, summary) => audit(tx, req, { action: 'group.update', resourceType: 'group', resourceId: g.id, ownerId: g.ownerId, summary });
async function join(tx, g, userId) {
  await tx.$queryRaw`SELECT id FROM "Group" WHERE id = ${g.id} FOR UPDATE`;
  if (await tx.groupMember.count({ where: { groupId: g.id } }) >= MAX_MEMBERS) throw new HttpError(409, 'The club is full');
  await tx.groupMember.createMany({ data: [{ groupId: g.id, userId }], skipDuplicates: true });
}

router.get('/', wrap(async (req, res) => {
  const groups = await prisma.group.findMany({ where: { deletedAt: null, members: { some: { userId: req.user.id } } }, include: { _count: { select: { members: true } } }, orderBy: { createdAt: 'asc' } });
  res.json({ groups: groups.map(g => ({ id: g.id, name: g.name, icon: g.icon, members: g._count.members })) });
}));
router.post('/', wrap(async (req, res) => {
  const name = text(req.body.name, 20), icon = [...String(req.body.icon || '🀄')].slice(0, 2).join('');
  if (await prisma.group.count({ where: { ownerId: req.user.id, deletedAt: null } }) >= MAX_GROUPS) throw new HttpError(409, 'Too many clubs');
  const group = await prisma.$transaction(async tx => {
    const g = await tx.group.create({ data: { name, icon, ownerId: req.user.id, code: newCode(), members: { create: { userId: req.user.id } } } });
    await log(tx, req, g, 'Created a club');
    return g;
  });
  res.json({ id: group.id });
}));
router.post('/join', wrap(async (req, res) => {
  const g = await prisma.group.findFirst({ where: { code: String(req.body.code || '').toUpperCase().replace(/[^A-Z0-9]/g, ''), deletedAt: null } });
  if (!g) throw new HttpError(404, 'Club code not found');
  await prisma.$transaction(async tx => { await join(tx, g, req.user.id); await log(tx, req, g, 'Joined a club'); });
  res.json({ id: g.id });
}));

async function board(g, req) {
  const calendar = period.calendar(req.query.tz || req.body?.tz), month = calendar.month(Date.now()), year = period.seasonYear(req.query.season) || calendar.year(Date.now());
  const ids = g.members.map(m => m.userId), all = await G.matchesOfGroup(ids), season = all.filter(m => calendar.year(m.session.startedAt) === year);
  return { month, year, matches: season.length, belt: G.belt(all), table: G.table(season, ids), challenge: G.challenge(g.id, month, all, ids, calendar.month), boss: G.boss(month, all, ids, calendar.month), teams: G.teams(g.members, season),
    lastTeams: G.teams(g.members, all.filter(m => calendar.year(m.session.startedAt) === calendar.year(Date.now()) - 1)), thisYear: calendar.year(Date.now()) };
}
const winnerOf = sides => (sides[0].score === sides[1].score ? null : sides[0].score > sides[1].score ? sides[0] : sides[1]);
// Club-wide keys, so being in several clubs does not multiply a reward
function claimable(b, me) {
  return [
    ...(b.challenge.done && b.challenge.people.some(p => p.userId === me) ? [{ kind: 'challenge', key: b.month, year: Number(b.month.slice(0, 4)) }] : []),
    ...(b.boss?.beaten.includes(me) ? [{ kind: 'boss', key: b.month, year: Number(b.month.slice(0, 4)) }] : []),
    ...(winnerOf(b.lastTeams)?.members.includes(me) ? [{ kind: 'team', key: String(b.thisYear - 1), year: b.thisYear }] : []),   // last season's winners, in the new season
  ];
}
router.get('/:id', wrap(async (req, res) => {
  const g = await mine(req), b = await board(g, req), can = claimable(b, req.user.id);
  const [taken, titles, looks] = await Promise.all([
    prisma.xpAward.findMany({ where: { userId: req.user.id, OR: can.length ? can.map(c => ({ kind: c.kind, key: c.key })) : [{ id: '' }] }, select: { kind: true } }),
    prisma.groupTitle.findMany({ where: { groupId: g.id }, orderBy: { createdAt: 'asc' }, take: 200 }),
    prisma.user.findMany({ where: { id: { in: g.members.map(m => m.userId) } }, select: { id: true, look: true } }),
  ]);
  res.json({ group: { id: g.id, name: g.name, icon: g.icon, code: g.code, owner: g.ownerId === req.user.id, me: req.user.id }, board: { ...b, lastTeams: undefined },
    members: g.members.map(m => ({ userId: m.userId, name: m.user.name, owner: m.userId === g.ownerId, look: looks.find(u => u.id === m.userId)?.look || null })),
    rewards: can.map(c => ({ kind: c.kind, points: XP[c.kind], taken: taken.some(x => x.kind === c.kind) })),
    titles: titles.map(x => ({ id: x.id, userId: x.userId, text: x.text, votes: x.votes.length, voted: x.votes.includes(req.user.id), canDelete: x.byId === req.user.id || x.userId === req.user.id || g.ownerId === req.user.id })) });
}));
router.post('/:id/claim', wrap(async (req, res) => {
  const g = await mine(req), hit = claimable(await board(g, req), req.user.id).find(c => c.kind === req.body.kind);
  if (!hit) throw new HttpError(409, 'This reward is not ready yet');
  const given = await prisma.$transaction(tx => give(tx, req.user.id, hit.kind, hit.key, hit.year));
  res.json({ given, points: XP[hit.kind] });
}));
router.patch('/:id', wrap(async (req, res) => {
  const g = await owned(req), { name, team } = req.body;
  await prisma.$transaction(async tx => {
    if (name !== undefined) await tx.group.update({ where: { id: g.id }, data: { name: text(name, 20) } });
    if (team) {
      if (![0, 1].includes(team.side) || !g.members.some(m => m.userId === team.userId)) throw new HttpError(400, 'Invalid player');
      // The first change writes down everybody's side, so moving one person never moves another
      for (const [i, m] of g.members.entries()) if (m.userId === team.userId || m.team === null) await tx.groupMember.update({ where: { id: m.id }, data: { team: m.userId === team.userId ? team.side : i % 2 } });
    }
    await log(tx, req, g, 'Changed a club');
  });
  res.json({ ok: true });
}));
router.post('/:id/members', wrap(async (req, res) => {
  const g = await mine(req);
  await prisma.$transaction(async tx => {
    if (typeof req.body.userId !== 'string' || !await areFriends(tx, req.user.id, req.body.userId)) throw new HttpError(403, 'Only friends can be added');
    await join(tx, g, req.body.userId);
    await log(tx, req, g, 'Added a friend to a club');
  });
  res.json({ ok: true });
}));
router.delete('/:id/members/:userId', wrap(async (req, res) => {
  const g = await mine(req), who = req.params.userId;
  if (who !== req.user.id && g.ownerId !== req.user.id) throw new HttpError(403, 'Only the club owner can do this');
  await prisma.$transaction(async tx => {
    await tx.groupMember.deleteMany({ where: { groupId: g.id, userId: who } });
    if (who === g.ownerId) {   // the longest member takes over; an empty club closes
      const next = g.members.find(m => m.userId !== who);
      await tx.group.update({ where: { id: g.id }, data: next ? { ownerId: next.userId } : { deletedAt: new Date() } });
    }
    await log(tx, req, g, who === req.user.id ? 'Left a club' : 'Removed someone from a club');
  });
  res.json({ ok: true });
}));
router.delete('/:id', wrap(async (req, res) => {
  const g = await owned(req);
  await prisma.$transaction(async tx => { await tx.group.update({ where: { id: g.id }, data: { deletedAt: new Date() } }); await log(tx, req, g, 'Closed a club'); });
  res.json({ ok: true });
}));

// Titles friends give each other. The one with the most votes (at least two) is worn.
router.post('/:id/titles', wrap(async (req, res) => {
  const g = await mine(req), title = text(req.body.text, 10);
  if (!g.members.some(m => m.userId === req.body.userId)) throw new HttpError(400, 'Invalid player');
  if (await prisma.groupTitle.count({ where: { groupId: g.id, userId: req.body.userId } }) >= 10) throw new HttpError(409, 'Too many titles');
  await prisma.groupTitle.create({ data: { groupId: g.id, userId: req.body.userId, byId: req.user.id, text: title, votes: [req.user.id] } });
  res.json({ ok: true });
}));
const titleOf = async (req, g) => { const x = await prisma.groupTitle.findFirst({ where: { id: req.params.title, groupId: g.id } }); if (!x) throw new HttpError(404, 'Not found'); return x; };
router.post('/:id/titles/:title/vote', wrap(async (req, res) => {
  const g = await mine(req);
  await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "GroupTitle" WHERE id = ${req.params.title} FOR UPDATE`;
    const x = await tx.groupTitle.findFirst({ where: { id: req.params.title, groupId: g.id } });
    if (!x) throw new HttpError(404, 'Not found');
    await tx.groupTitle.update({ where: { id: x.id }, data: { votes: x.votes.includes(req.user.id) ? x.votes.filter(v => v !== req.user.id) : [...x.votes, req.user.id] } });
  });
  res.json({ ok: true });
}));
// The person who got the title can always remove it
router.delete('/:id/titles/:title', wrap(async (req, res) => {
  const g = await mine(req), x = await titleOf(req, g);
  if (![x.byId, x.userId, g.ownerId].includes(req.user.id)) throw new HttpError(403, 'Only the club owner can do this');
  await prisma.groupTitle.delete({ where: { id: x.id } });
  res.json({ ok: true });
}));
module.exports = router;
