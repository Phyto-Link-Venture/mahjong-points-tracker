// Who sat in a match: the scorekeeper, and everyone whose account is linked to a name in it.
const prisma = require('../db');
const { nameKey } = require('./names');
const sat = (s, userId, keys) => s.userId === userId || s.players.some(p => keys.has(`${s.userId}|${nameKey(p)}`));
async function myKeys(userId) {
  const links = await prisma.playerLink.findMany({ where: { userId }, select: { ownerId: true, nameKey: true } });
  return { keys: new Set(links.map(l => `${l.ownerId}|${l.nameKey}`)), owners: [...new Set([userId, ...links.map(l => l.ownerId)])] };
}
async function sharedMatch(a, b) {
  const [x, y] = await Promise.all([myKeys(a), myKeys(b)]);
  const list = await prisma.gameSession.findMany({ where: { userId: { in: x.owners.filter(o => y.owners.includes(o)) }, deletedAt: null }, select: { userId: true, players: true } });
  return list.some(s => sat(s, a, x.keys) && sat(s, b, y.keys));
}
module.exports = { sat, myKeys, sharedMatch };
