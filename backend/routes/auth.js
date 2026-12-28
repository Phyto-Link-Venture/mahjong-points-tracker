const router = require('express').Router();
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { OAuth2Client } = require('google-auth-library');
const { body, validationResult } = require('express-validator');

const prisma = require('../db');
const audit = require('../lib/audit');
const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

function makeToken(user) {
  return jwt.sign(
    { id: user.id, email: user.email, name: user.name },
    process.env.JWT_SECRET,
    { expiresIn: '30d' }
  );
}

function safeUser(u) {
  return { id: u.id, email: u.email, name: u.name, createdAt: u.createdAt };
}

// Register
router.post('/register', [
  body('email').isEmail().normalizeEmail(),
  body('password').isLength({ min: 6 }).withMessage('Password must be at least 6 characters'),
  body('name').trim().isLength({ min: 1 }).withMessage('Name is required'),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });

  const { email, password, name } = req.body;
  try {
    if (await prisma.user.findUnique({ where: { email } })) {
      return res.status(400).json({ error: 'Email already registered' });
    }
    const passwordHash = await bcrypt.hash(password, 10);
    const user = await prisma.$transaction(async tx => {
      const created = await tx.user.create({ data: { email, name, passwordHash } });
      await audit(tx, req, { actorId: created.id, action: 'auth.register', resourceType: 'user', resourceId: created.id, summary: 'Created the account' });
      return created;
    });
    res.json({ token: makeToken(user), user: safeUser(user) });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Server error' });
  }
});

// Login
router.post('/login', [
  body('email').isEmail().normalizeEmail(),
  body('password').exists(),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });

  const { email, password } = req.body;
  try {
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || !user.passwordHash) return res.status(400).json({ error: 'Invalid credentials' });
    const log = (action, summary) => audit(prisma, req, { actorId: user.id, action, resourceType: 'user', resourceId: user.id, summary });
    if (!await bcrypt.compare(password, user.passwordHash)) {
      await log('auth.login_failed', 'Failed sign-in attempt');
      return res.status(400).json({ error: 'Invalid credentials' });
    }
    await log('auth.login', 'Signed in');
    res.json({ token: makeToken(user), user: safeUser(user) });
  } catch {
    res.status(500).json({ error: 'Server error' });
  }
});

// Google Sign-In
router.post('/google', async (req, res) => {
  const { credential } = req.body;
  if (!credential) return res.status(400).json({ error: 'Missing credential' });
  if (!process.env.GOOGLE_CLIENT_ID) return res.status(503).json({ error: 'Google login not configured' });

  try {
    const ticket = await googleClient.verifyIdToken({
      idToken: credential,
      audience: process.env.GOOGLE_CLIENT_ID,
    });
    const { sub: googleId, email, email_verified: verified, name } = ticket.getPayload();
    // Accounts are matched by email, so an unverified address could take over someone else's
    if (!verified) return res.status(400).json({ error: 'Google email is not verified' });

    let user = await prisma.user.findUnique({ where: { googleId } });
    if (!user) {
      const byEmail = await prisma.user.findUnique({ where: { email } });
      user = byEmail
        ? await prisma.user.update({ where: { id: byEmail.id }, data: { googleId } })
        : await prisma.user.create({ data: { email, name, googleId } });
    }
    await audit(prisma, req, { actorId: user.id, action: 'auth.login', resourceType: 'user', resourceId: user.id, summary: 'Signed in with Google' });
    res.json({ token: makeToken(user), user: safeUser(user) });
  } catch (e) {
    console.error(e);
    res.status(400).json({ error: 'Invalid Google credential' });
  }
});

// Get current user
router.get('/me', require('../middleware/requireAuth'), async (req, res) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.user.id } });
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json({ user: safeUser(user) });
  } catch {
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;
