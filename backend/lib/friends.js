const pairKey = (a, b) => [a, b].sort().join('|');

async function areFriends(tx, a, b) {
  const row = await tx.friendship.findUnique({ where: { pairKey: pairKey(a, b) } });
  return !!row?.acceptedAt;
}

// Both sides agreed (request + accept, or a profile link sent and claimed)
async function befriend(tx, requesterId, addresseeId) {
  if (requesterId === addresseeId) return;
  await tx.friendship.upsert({
    where: { pairKey: pairKey(requesterId, addresseeId) },
    create: { pairKey: pairKey(requesterId, addresseeId), requesterId, addresseeId, acceptedAt: new Date() },
    update: { acceptedAt: new Date() },
  });
}

module.exports = { pairKey, areFriends, befriend };
