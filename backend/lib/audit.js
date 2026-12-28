// Write inside the same transaction as the change it describes.
// ownerId = whose records were touched, so owners see what linked players do.
async function audit(tx, req, { action, resourceType, resourceId, summary, changes, ownerId, actorId, actorType }) {
  await tx.activityLog.create({
    data: {
      actorType: actorType || (req.adminId ? 'admin' : req.apiKey ? 'api_key' : 'user'),
      actorId: req.adminId ?? actorId ?? req.user?.id ?? null,
      ownerId: ownerId ?? actorId ?? req.user?.id ?? null,
      action, resourceType, resourceId: resourceId ?? null, summary,
      changes: changes ?? undefined,
      ipAddress: req.ip ?? null,
      userAgent: (req.get('user-agent') || '').slice(0, 300) || null,
    },
  });
}
module.exports = audit;
