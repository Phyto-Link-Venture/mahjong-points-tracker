const router = require('express').Router();
const prisma = require('../db');
const requireAuth = require('../middleware/requireAuth');
const { wrap, HttpError } = require('../lib/http');
const { nameKey } = require('../lib/names');
const { snapshot } = require('../lib/versions');
const audit = require('../lib/audit');

// Rename a player across all of the user's sessions (also merges two names)
router.post('/rename', requireAuth, wrap(async (req, res) => {
  const { from, to } = req.body;
  if (typeof from !== 'string' || typeof to !== 'string' || !from.trim() || !to.trim()) {
    throw new HttpError(400, 'from and to are required strings');
  }
  const newName = to.trim().slice(0, 40);
  const fromKey = nameKey(from), toKey = nameKey(newName);
  const ownerId = req.user.id;

  const updated = await prisma.$transaction(async tx => {
    const sessions = await tx.gameSession.findMany({ where: { userId: ownerId, deletedAt: null } });
    const hits = sessions.filter(s => Array.isArray(s.players) && s.players.some(p => nameKey(p) === fromKey));
    if (!hits.length) throw new HttpError(404, 'No games with that player');
    if (fromKey !== toKey && hits.some(s => s.players.some(p => nameKey(p) === toKey))) {
      throw new HttpError(409, `"${from.trim()}" and "${newName}" played in the same game, so they cannot be merged`, 'same_game');
    }

    // Keep the account link attached to the renamed player
    if (fromKey !== toKey) {
      const at = k => tx.playerLink.findUnique({ where: { ownerId_nameKey: { ownerId, nameKey: k } } });
      const source = await at(fromKey), target = await at(toKey);
      if (source && target && source.userId !== target.userId) {
        throw new HttpError(409, 'These two players are linked to different accounts', 'already_linked');
      }
      if (source && target) await tx.playerLink.delete({ where: { id: source.id } });
      else if (source) await tx.playerLink.update({ where: { id: source.id }, data: { nameKey: toKey, name: newName } });
      await tx.playerInvite.updateMany({ where: { ownerId, nameKey: fromKey, claimedAt: null, revokedAt: null }, data: { nameKey: toKey, name: newName } });
    }

    let count = 0;
    for (const s of hits) {
      const players = s.players.map(p => (nameKey(p) === fromKey ? newName : p));
      if (players.every((p, i) => p === s.players[i])) continue;
      await snapshot(tx, s, ownerId, `Before renaming ${from.trim()} to ${newName}`);
      await tx.gameSession.update({ where: { id: s.id }, data: { players } });
      count++;
    }
    await audit(tx, req, { action: 'player.rename', resourceType: 'player', summary: `Renamed "${from.trim()}" to "${newName}" in ${count} games`,
      changes: { name: { from: from.trim(), to: newName } } });
    return count;
  }, { timeout: 20000 });
  res.json({ ok: true, updated });
}));

// Unique players (spellings grouped) with who they are linked to
router.get('/', requireAuth, wrap(async (req, res) => {
  const [sessions, links] = await Promise.all([
    prisma.gameSession.findMany({ where: { userId: req.user.id, deletedAt: null }, select: { players: true }, orderBy: { startedAt: 'desc' } }),
    prisma.playerLink.findMany({ where: { ownerId: req.user.id }, include: { user: { select: { id: true, name: true } } } }),
  ]);
  const byKey = new Map();
  for (const s of sessions) {
    for (const p of Array.isArray(s.players) ? s.players : []) {
      const key = nameKey(p);
      if (!byKey.has(key)) byKey.set(key, { name: p, games: 0, link: null });
      byKey.get(key).games++;
    }
  }
  for (const l of links) {
    if (byKey.has(l.nameKey)) byKey.get(l.nameKey).link = { id: l.id, user: l.user.name, me: l.user.id === req.user.id };
  }
  const details = [...byKey.values()].sort((a, b) => b.games - a.games);
  // "players" keeps its original shape for app versions still cached on phones
  res.json({ players: details.map(d => d.name).sort(), details });
}));

module.exports = router;
