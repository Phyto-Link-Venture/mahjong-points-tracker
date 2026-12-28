// node scripts/set-admin.js <email> [off]
const prisma = require('../db');
(async () => {
  const isAdmin = process.argv[3] !== 'off';
  const user = await prisma.user.update({ where: { email: process.argv[2] }, data: { isAdmin } });
  await prisma.activityLog.create({ data: { actorType: 'system', ownerId: user.id, action: 'admin.role', resourceType: 'user', resourceId: user.id, summary: `${isAdmin ? 'Made' : 'Removed'} ${user.name} ${isAdmin ? 'an' : 'as'} admin` } });
  console.log(`${user.name}: admin ${isAdmin ? 'on' : 'off'}`);
})().catch(e => { console.error(e.code === 'P2025' ? 'No account with that email' : e.message); process.exitCode = 1; }).finally(() => prisma.$disconnect());
