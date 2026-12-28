const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const prisma = require('../db');
const { wrap } = require('../lib/http');
const { makeToken, needsRenewal } = require('../lib/token');

const hashKey = key => crypto.createHash('sha256').update(key).digest('hex');

// Accepts a sign-in token, or an API key ("mjk_...").
// API keys need the "write" scope for anything except GET (MCP is read-only, so it is exempt).
module.exports = wrap(async (req, res, next) => {
  const auth = req.headers.authorization;
  res.set('Cache-Control', 'no-store');   // personal answers never stay in the browser cache; a route may choose otherwise
  if (!auth?.startsWith('Bearer ')) return res.status(401).json({ error: 'Unauthorized' });
  const token = auth.slice(7).trim();

  if (token.startsWith('mjk_')) {
    const key = await prisma.apiKey.findUnique({ where: { keyHash: hashKey(token) }, include: { user: true } });
    if (!key || key.revokedAt || (key.expiresAt && key.expiresAt < new Date())) {
      return res.status(401).json({ error: 'Invalid or expired API key' });
    }
    const needed = req.method === 'GET' || req.baseUrl.endsWith('/mcp') ? 'read' : 'write';
    if (!key.scopes.includes(needed)) return res.status(403).json({ error: `API key lacks the "${needed}" scope` });
    if (!key.lastUsedAt || Date.now() - key.lastUsedAt > 60000) {
      await prisma.apiKey.update({ where: { id: key.id }, data: { lastUsedAt: new Date() } });
    }
    req.apiKey = key;
    req.user = { id: key.user.id, email: key.user.email, name: key.user.name };
    return next();
  }

  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
  if (req.user.admin) {
    const admin = await prisma.user.findUnique({ where: { id: req.user.admin }, select: { isAdmin: true } });
    if (!admin?.isAdmin) return res.status(401).json({ error: 'Invalid or expired token' });
    req.adminId = req.user.admin;
    // Admins can look at everything and correct games, names and links, but not speak for the player or mint keys
    if (req.method !== 'GET' && !/\/(sessions|players|links)$/.test(req.baseUrl)) return res.status(403).json({ error: 'Not available to admins' });
  }
  if (needsRenewal(req.user)) {
    const user = await prisma.user.findUnique({ where: { id: req.user.id }, select: { id: true, email: true, name: true } });
    if (!user) return res.status(401).json({ error: 'Invalid or expired token' });
    res.set('X-Renewed-Token', makeToken(user));
  }
  next();
});
module.exports.hashKey = hashKey;
// For identity and key management: a leaked API key must not be able to mint keys or claim profiles.
module.exports.humanOnly = (req, res, next) =>
  (req.apiKey ? res.status(403).json({ error: 'Not available to API keys' }) : next());
