const jwt = require('jsonwebtoken');

// Sign-ins last 180 days from the last use: requireAuth sends a fresh token once the current one is a day old.
const RENEW_AFTER = 24 * 60 * 60;
const makeToken = user => jwt.sign({ id: user.id, email: user.email, name: user.name }, process.env.JWT_SECRET, { expiresIn: '180d' });
// An admin inside a player's account: short, and never renewed
const makeAdminToken = (user, adminId) => jwt.sign({ id: user.id, email: user.email, name: user.name, admin: adminId }, process.env.JWT_SECRET, { expiresIn: '1h' });
const needsRenewal = payload => !payload.admin && Date.now() / 1000 - payload.iat > RENEW_AFTER;

module.exports = { makeToken, makeAdminToken, needsRenewal };
