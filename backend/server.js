require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { rateLimit } = require('express-rate-limit');
const { errorHandler } = require('./lib/http');
const release = require('./lib/release');

const app = express();
app.set('etag', false);   // a 304 makes the browser reuse old headers, including an old X-Renewed-Token
app.set('trust proxy', 1);   // nginx is the only thing in front
app.use(cors({ origin: true }));
app.use(express.json({ limit: '4mb' }));

const limit = (max, minutes, extra) => rateLimit({
  windowMs: minutes * 60000, limit: max, standardHeaders: 'draft-7', legacyHeaders: false,
  message: { error: 'Too many requests, please wait a moment', code: 'rate_limited' }, ...extra,
});
const authLimit = limit(20, 15, { skipSuccessfulRequests: true });
const byCredential = limit(120, 1, { keyGenerator: req => req.headers.authorization || req.ip });

const api = express.Router();
api.use('/auth/login', authLimit);
api.use('/auth/register', limit(30, 60));
api.use('/ai', limit(20, 1, { skip: req => req.method === 'GET' }));
api.use('/watch/code', limit(30, 1));
api.use('/links/invites', limit(60, 1));
api.use('/friends/code', limit(30, 1));
api.use('/groups/join', limit(20, 1));
api.use('/cups/join', limit(20, 1));
api.use('/cups/code', limit(30, 1));
api.use('/auth', require('./routes/auth'));
api.use('/watch', require('./routes/watch'));
api.get('/health', (_, res) => res.json({ ok: true, ts: Date.now(), version: release.latest }));
api.get('/changelog', (_, res) => res.json({ latest: release.latest, releases: release.releases }));
api.get('/version', (req, res) => {
  const status = release.statusOf(req.query.version);
  if (status === 'forced') console.log(`[version] forced update for ${String(req.query.version).slice(0, 20)}`);
  res.json({ status, latest: release.latest, minimumSupported: release.minimumSupported });
});
api.use(byCredential);
api.post('/friends', limit(20, 1));   // stops guessing friend codes
for (const name of ['sessions', 'stats', 'players', 'links', 'friends', 'profile', 'activity', 'keys', 'feedback', 'ai', 'mcp', 'admin', 'ranking', 'places', 'insights', 'photos', 'groups', 'tournaments', 'cups', 'look']) {
  api.use(`/${name}`, require(`./routes/${name}`));
}
api.use((_, res) => res.status(404).json({ error: 'Not found' }));

app.use('/api/v1', api);
app.use('/api', api);
app.use(errorHandler);

const PORT = process.env.PORT || 3002;
if (require.main === module) app.listen(PORT, () => console.log(`Mahjong backend :${PORT}`));
module.exports = app;
