// Binding a name in someone's records to a real account.
const crypto = require('crypto');
const router = require('express').Router();
const prisma = require('../db');
const requireAuth = require('../middleware/requireAuth');
const { humanOnly } = requireAuth;
const { wrap, HttpError } = require('../lib/http');
const { nameKey } = require('../lib/names');
const { gamesWith, createLink } = require('../lib/links');
const { areFriends, befriend } = require('../lib/friends');
const audit = require('../lib/audit');

const INVITE_DAYS = 30;

const inviteState = i => (i.revokedAt ? 'revoked' : i.claimedAt ? 'claimed' : i.expiresAt < new Date() ? 'expired' : 'open');

// Create (or return the still-open) invite for one player name
router.post('/invites', requireAuth, humanOnly, wrap(async (req, res) => {
  const key = nameKey(req.body.name);
  if (!key) throw new HttpError(400, 'name is required');
  const ownerId = req.user.id;
  const games = await gamesWith(prisma, ownerId, key);
  if (!games.length) throw new HttpError(404, 'No games with that player');
  if (await prisma.playerLink.findUnique({ where: { ownerId_nameKey: { ownerId, nameKey: key } } })) {
    throw new HttpError(409, 'This player is already linked', 'already_linked');
  }
  const open = await prisma.playerInvite.findFirst({
    where: { ownerId, nameKey: key, claimedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
  });
  if (open) return res.json({ invite: { token: open.token, name: open.name, expiresAt: open.expiresAt } });

  const invite = await prisma.$transaction(async tx => {
    const created = await tx.playerInvite.create({
      data: { ownerId, nameKey: key, name: String(req.body.name).trim(), token: crypto.randomBytes(16).toString('base64url'),
        expiresAt: new Date(Date.now() + INVITE_DAYS * 86400000) },
    });
    await audit(tx, req, { action: 'invite.create', resourceType: 'player', resourceId: created.id, summary: `Created a profile link for "${created.name}"` });
    return created;
  });
  res.json({ invite: { token: invite.token, name: invite.name, expiresAt: invite.expiresAt } });
}));

// Public preview, shown before sign-in. Only reveals who invited and for which name.
router.get('/invites/:token', wrap(async (req, res) => {
  const invite = await prisma.playerInvite.findUnique({ where: { token: req.params.token }, include: { owner: { select: { name: true } } } });
  if (!invite) throw new HttpError(404, 'Link not found');
  res.json({ invite: { name: invite.name, owner: invite.owner.name, state: inviteState(invite) } });
}));

router.post('/invites/:token/claim', requireAuth, humanOnly, wrap(async (req, res) => {
  const link = await prisma.$transaction(async tx => {
    const invite = await tx.playerInvite.findUnique({ where: { token: req.params.token }, include: { owner: { select: { name: true } } } });
    if (!invite) throw new HttpError(404, 'Link not found');
    if (inviteState(invite) !== 'open') throw new HttpError(410, 'This link has already been used or has expired', inviteState(invite));
    if (invite.ownerId === req.user.id) {
      throw new HttpError(400, 'You created this link. Send it to the player, or use "This is me" if it is you.', 'own_invite');
    }
    // Conditional update: two people tapping the same link cannot both win.
    const { count } = await tx.playerInvite.updateMany({
      where: { id: invite.id, claimedAt: null, revokedAt: null }, data: { claimedAt: new Date(), claimedById: req.user.id },
    });
    if (!count) throw new HttpError(410, 'This link has already been used', 'claimed');
    const created = await createLink(tx, { ownerId: invite.ownerId, key: invite.nameKey, name: invite.name, userId: req.user.id });
    await befriend(tx, invite.ownerId, req.user.id);
    await audit(tx, req, { action: 'player.link', resourceType: 'player', resourceId: created.id, ownerId: invite.ownerId,
      summary: `${req.user.name} linked to "${invite.name}" in ${invite.owner.name}'s games` });
    return created;
  });
  res.json({ link: { id: link.id, name: link.name } });
}));

// "This is me" in my own records
router.post('/self', requireAuth, humanOnly, wrap(async (req, res) => {
  const key = nameKey(req.body.name);
  if (!key) throw new HttpError(400, 'name is required');
  const name = String(req.body.name).trim();
  const link = await prisma.$transaction(async tx => {
    if (!(await gamesWith(tx, req.user.id, key)).length) throw new HttpError(404, 'No games with that player');
    const created = await createLink(tx, { ownerId: req.user.id, key, name, userId: req.user.id });
    await audit(tx, req, { action: 'player.link', resourceType: 'player', resourceId: created.id, summary: `Linked own account to "${name}"` });
    return created;
  });
  res.json({ link: { id: link.id, name: link.name } });
}));

// "This name is my friend ..." (they already agreed by being friends)
router.post('/friend', requireAuth, humanOnly, wrap(async (req, res) => {
  const key = nameKey(req.body.name), name = String(req.body.name || '').trim(), userId = String(req.body.userId || '');
  if (!key) throw new HttpError(400, 'name is required');
  const link = await prisma.$transaction(async tx => {
    if (!(await areFriends(tx, req.user.id, userId))) throw new HttpError(403, 'You can only link friends', 'not_friends');
    if (!(await gamesWith(tx, req.user.id, key)).length) throw new HttpError(404, 'No games with that player');
    const created = await createLink(tx, { ownerId: req.user.id, key, name, userId });
    const friend = await tx.user.findUnique({ where: { id: userId }, select: { name: true } });
    await audit(tx, req, { action: 'player.link', resourceType: 'player', resourceId: created.id, summary: `Linked "${name}" to ${friend.name}` });
    return created;
  });
  res.json({ link: { id: link.id, name: link.name } });
}));

// Either side can undo a link: the scorekeeper or the linked player
router.delete('/:id', requireAuth, humanOnly, wrap(async (req, res) => {
  await prisma.$transaction(async tx => {
    const link = await tx.playerLink.findFirst({
      where: { id: req.params.id, OR: [{ ownerId: req.user.id }, { userId: req.user.id }] }, include: { user: { select: { name: true } } },
    });
    if (!link) throw new HttpError(404, 'Not found');
    await tx.playerLink.delete({ where: { id: link.id } });
    await audit(tx, req, { action: 'player.unlink', resourceType: 'player', resourceId: link.id, ownerId: link.ownerId, summary: `Unlinked ${link.user.name} from "${link.name}"` });
  });
  res.json({ ok: true });
}));

module.exports = router;
