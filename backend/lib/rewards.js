// Extra XP. Each reward can be taken once (kind + key), and is never turned into points.
const prisma = require('../db');
const XP = { challenge: 60, boss: 80, team: 150, revenge: 30 };
async function give(tx, userId, kind, key, year) {
  const r = await tx.xpAward.createMany({ data: [{ userId, kind, key, points: XP[kind], year }], skipDuplicates: true });
  return r.count === 1;
}
const sumFor = async (userId, year) => (await prisma.xpAward.aggregate({ where: { userId, year }, _sum: { points: true } }))._sum.points || 0;
module.exports = { XP, give, sumFor };
