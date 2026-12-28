const router = require('express').Router();
const requireAuth = require('../middleware/requireAuth');
const { wrap } = require('../lib/http');
const { profileFor } = require('../lib/stats');

router.get('/', requireAuth, wrap(async (req, res) => {
  res.json({ profile: { name: req.user.name, ...(await profileFor(req.user.id)) } });
}));
module.exports = router;
