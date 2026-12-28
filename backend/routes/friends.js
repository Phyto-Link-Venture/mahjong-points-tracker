const crypto = require('crypto');
const router = require('express').Router();
const prisma = require('../db');
const requireAuth = require('../middleware/requireAuth');
const { humanOnly } = requireAuth;
const { wrap, HttpError } = require('../lib/http');
const { nameKey } = require('../lib/names');
const { pairKey } = require('../lib/friends');
const audit = require('../lib/audit');

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from({ length: 8 }, () => CODE_CHARS[crypto.randomInt(CODE_CHARS.length)]).join('');
const cleanCode = v => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

async function myCode(userId) {
  // Conditional update, so two first requests at once agree on one code
  await prisma.user.updateMany({ where: { id: userId, friendCode: null }, data: { friendCode: newCode() } });
  const me = await prisma.user.findUnique({ where: { id: userId }, select: { friendCode: true, name: true, look: true } });
  if (!me) throw new HttpError(401, 'Account not found');
  return me;
}

// Public preview for a friend link: name only
router.get('/code/:code', wrap(async (req, res) => {
  const user = await prisma.user.findUnique({ where: { friendCode: cleanCode(req.params.code) }, select: { name: true } });
  if (!user) throw new HttpError(404, 'Friend code not found');
  res.json({ name: user.name });
}));

router.use(requireAuth, humanOnly);

router.get('/', wrap(async (req, res) => {
  const userId = req.user.id;
  const who = { select: { id: true, name: true, look: true } };
  const [me, rows, links] = await Promise.all([
    myCode(userId),
    prisma.friendship.findMany({ where: { OR: [{ requesterId: userId }, { addresseeId: userId }] }, include: { requester: who, addressee: who }, orderBy: { createdAt: 'asc' } }),
    prisma.playerLink.findMany({ where: { ownerId: userId }, orderBy: { createdAt: 'desc' } }),
  ]);
  // The name to write in a match: what I already call them, else their own name (made unique)
  const taken = new Set(links.map(l => l.nameKey));
  const seatName = (id, name) => {
    const known = links.find(l => l.userId === id);
    if (known) return known.name;
    let candidate = name;
    for (let n = 2; taken.has(nameKey(candidate)); n++) candidate = `${name} ${n}`;
    taken.add(nameKey(candidate));
    return candidate;
  };
  const view = r => {
    const other = r.requesterId === userId ? r.addressee : r.requester;
    return { id: r.id, userId: other.id, name: other.name, ...(r.acceptedAt ? { look: other.look } : {}) };
  };
  const accepted = rows.filter(r => r.acceptedAt).map(view);
  res.json({
    code: me.friendCode,
    me: { userId, name: me.name, seatName: seatName(userId, me.name), look: me.look },
    friends: accepted.map(f => ({ ...f, seatName: seatName(f.userId, f.name) })),
    incoming: rows.filter(r => !r.acceptedAt && r.addresseeId === userId).map(view),
    outgoing: rows.filter(r => !r.acceptedAt && r.requesterId === userId).map(view),
  });
}));

// Ask by friend code. If they already asked me, this accepts.
router.post('/', wrap(async (req, res) => {
  const userId = req.user.id;
  const other = await prisma.user.findUnique({ where: { friendCode: cleanCode(req.body.code) }, select: { id: true, name: true } });
  if (!other) throw new HttpError(404, 'Friend code not found', 'bad_code');
  if (other.id === userId) throw new HttpError(400, 'That is your own code', 'own_code');
  const status = await prisma.$transaction(async tx => {
    const key = pairKey(userId, other.id);
    const existing = await tx.friendship.findUnique({ where: { pairKey: key } });
    if (existing?.acceptedAt) return 'friends';
    if (existing?.requesterId === userId) return 'pending';
    if (existing) await tx.friendship.update({ where: { id: existing.id }, data: { acceptedAt: new Date() } });
    else await tx.friendship.create({ data: { pairKey: key, requesterId: userId, addresseeId: other.id } });
    await audit(tx, req, { action: existing ? 'friend.accept' : 'friend.request', resourceType: 'friend', resourceId: other.id, ownerId: other.id,
      summary: existing ? `${req.user.name} and ${other.name} are now friends` : `${req.user.name} asked ${other.name} to be friends` });
    return existing ? 'friends' : 'pending';
  });
  res.json({ status, name: other.name });
}));

router.post('/:id/accept', wrap(async (req, res) => {
  await prisma.$transaction(async tx => {
    // Only the person who was asked can accept
    const row = await tx.friendship.findFirst({ where: { id: req.params.id, addresseeId: req.user.id, acceptedAt: null }, include: { requester: { select: { name: true } } } });
    if (!row) throw new HttpError(404, 'Request not found');
    await tx.friendship.update({ where: { id: row.id }, data: { acceptedAt: new Date() } });
    await audit(tx, req, { action: 'friend.accept', resourceType: 'friend', resourceId: row.requesterId, ownerId: row.requesterId, summary: `${req.user.name} and ${row.requester.name} are now friends` });
  });
  res.json({ ok: true });
}));

// Decline, cancel or remove. Names that are already linked stay linked until someone unlinks them.
router.delete('/:id', wrap(async (req, res) => {
  await prisma.$transaction(async tx => {
    const row = await tx.friendship.findFirst({ where: { id: req.params.id, OR: [{ requesterId: req.user.id }, { addresseeId: req.user.id }] } });
    if (!row) throw new HttpError(404, 'Not found');
    await tx.friendship.delete({ where: { id: row.id } });
    await audit(tx, req, { action: 'friend.remove', resourceType: 'friend', resourceId: row.id, summary: row.acceptedAt ? 'Removed a friend' : 'Removed a friend request' });
  });
  res.json({ ok: true });
}));

module.exports = router;
