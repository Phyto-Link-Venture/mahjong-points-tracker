const { HttpError } = require('./http');
const { nameKey } = require('./names');
const { areFriends } = require('./friends');
const audit = require('./audit');

async function gamesWith(tx, ownerId, key) {
  const sessions = await tx.gameSession.findMany({ where: { userId: ownerId, deletedAt: null }, select: { players: true } });
  return sessions.filter(s => Array.isArray(s.players) && s.players.some(p => nameKey(p) === key));
}

async function createLink(tx, { ownerId, key, name, userId }) {
  const existing = await tx.playerLink.findUnique({ where: { ownerId_nameKey: { ownerId, nameKey: key } } });
  if (existing) {
    throw new HttpError(409, existing.userId === userId ? 'Already linked to this account' : 'This player is already linked to someone else', 'already_linked');
  }
  // One person cannot sit in two seats, so two names from the same game cannot both be them.
  const theirs = await tx.playerLink.findMany({ where: { ownerId, userId }, select: { nameKey: true, name: true } });
  if (theirs.length) {
    for (const s of await gamesWith(tx, ownerId, key)) {
      const clash = theirs.find(l => s.players.some(p => nameKey(p) === l.nameKey));
      if (clash) throw new HttpError(409, `"${name}" and "${clash.name}" played in the same game, so they cannot be the same person`, 'same_game');
    }
  }
  await tx.playerInvite.updateMany({ where: { ownerId, nameKey: key, claimedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
  return tx.playerLink.create({ data: { ownerId, nameKey: key, name, userId } });
}

// A new game whose seats were picked from the friend list: bind those names to the accounts.
// Anything not allowed (not a friend, name already taken) is skipped; the game itself still saves.
async function linkSeats(tx, req, players, playerIds) {
  if (!Array.isArray(playerIds)) return;
  const ownerId = req.user.id;
  const picked = playerIds.slice(0, players.length);
  for (const [i, userId] of picked.entries()) {
    if (typeof userId !== 'string' || picked.indexOf(userId) !== i) continue;
    if (userId !== ownerId && !(await areFriends(tx, ownerId, userId))) continue;
    try {
      const link = await createLink(tx, { ownerId, key: nameKey(players[i]), name: players[i], userId });
      await audit(tx, req, { action: 'player.link', resourceType: 'player', resourceId: link.id, summary: `Added "${players[i]}" to a game from the friend list` });
    } catch (e) { if (!(e instanceof HttpError)) throw e; }
  }
}

module.exports = { gamesWith, createLink, linkSeats };
