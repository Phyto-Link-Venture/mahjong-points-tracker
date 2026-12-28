const crypto = require('crypto');
const router = require('express').Router();
const prisma = require('../db');
const requireAuth = require('../middleware/requireAuth');
const { humanOnly, hashKey } = requireAuth;
const { wrap, HttpError } = require('../lib/http');
const audit = require('../lib/audit');

router.use(requireAuth, humanOnly);

const view = k => ({ id: k.id, name: k.name, prefix: k.prefix, scopes: k.scopes, createdAt: k.createdAt, expiresAt: k.expiresAt, lastUsedAt: k.lastUsedAt });

router.get('/', wrap(async (req, res) => {
  const keys = await prisma.apiKey.findMany({ where: { userId: req.user.id, revokedAt: null }, orderBy: { createdAt: 'desc' } });
  res.json({ keys: keys.map(view) });
}));

router.post('/', wrap(async (req, res) => {
  const name = String(req.body.name || '').trim().slice(0, 60);
  if (!name) throw new HttpError(400, 'name is required');
  const days = req.body.expiresInDays == null ? null : Number(req.body.expiresInDays);
  if (days !== null && !(days > 0 && days <= 3650)) throw new HttpError(400, 'Invalid expiresInDays');
  if (await prisma.apiKey.count({ where: { userId: req.user.id, revokedAt: null } }) >= 10) throw new HttpError(400, 'Limit of 10 keys reached');
  const secret = `mjk_${crypto.randomBytes(24).toString('base64url')}`;
  const key = await prisma.$transaction(async tx => {
    const created = await tx.apiKey.create({ data: {
      userId: req.user.id, name, keyHash: hashKey(secret), prefix: secret.slice(0, 9),
      scopes: req.body.write ? ['read', 'write'] : ['read'],
      expiresAt: days ? new Date(Date.now() + days * 86400000) : null,
    } });
    await audit(tx, req, { action: 'apikey.create', resourceType: 'apikey', resourceId: created.id, summary: `Created API key "${name}"`, changes: { scopes: created.scopes } });
    return created;
  });
  res.json({ key: view(key), secret });   // the only time the full key is returned
}));

router.delete('/:id', wrap(async (req, res) => {
  await prisma.$transaction(async tx => {
    const key = await tx.apiKey.findFirst({ where: { id: req.params.id, userId: req.user.id, revokedAt: null } });
    if (!key) throw new HttpError(404, 'Not found');
    await tx.apiKey.update({ where: { id: key.id }, data: { revokedAt: new Date() } });
    await audit(tx, req, { action: 'apikey.revoke', resourceType: 'apikey', resourceId: key.id, summary: `Revoked API key "${key.name}"` });
  });
  res.json({ ok: true });
}));
module.exports = router;
