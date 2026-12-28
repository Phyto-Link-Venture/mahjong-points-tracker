const router = require('express').Router();
const requireAuth = require('../middleware/requireAuth');
const { wrap, HttpError } = require('../lib/http');
const { matchesOf } = require('../lib/stats');
const period = require('../lib/period');
const I = require('../lib/insights');

async function load(req) {
  const { matches } = await matchesOf(req.user.id);
  return { all: I.tables(matches, req.user.id), me: I.keyOf(`u:${req.user.id}`), calendar: period.calendar(req.query.tz) };
}
const code = v => { if (!/^[0-9a-f]{12}$/.test(v || '')) throw new HttpError(400, 'Invalid player'); return v; };

router.get('/', requireAuth, wrap(async (req, res) => {
  const { all, me, calendar } = await load(req);
  const { nemesis, atm } = I.rivals(all, me);
  res.json({ me, people: I.people(all, me), nemesis, atm, analysis: I.analysis(all, me, calendar), records: I.records(all), hands: I.hands(all, me),
    onThisDay: I.onThisDay(all, calendar), years: [...new Set(all.map(m => calendar.year(m.session.startedAt)))].sort((a, b) => b - a) });
}));
// Asked once when a match starts, to notice a broken record. ?not= leaves out the match being played.
router.get('/records', requireAuth, wrap(async (req, res) => {
  const { all } = await load(req), past = all.filter(m => m.session.id !== req.query.not);
  res.json({ matches: past.length, records: I.records(past) });
}));
router.get('/review', requireAuth, wrap(async (req, res) => {
  const { all, me, calendar } = await load(req);
  const year = period.seasonYear(req.query.season) || calendar.year(Date.now());
  const review = I.review(all, req.query.player ? code(req.query.player) : me, year, calendar);
  if (!review) throw new HttpError(404, 'Not found');
  res.json({ review });
}));
router.get('/pair', requireAuth, wrap(async (req, res) => {
  const { all } = await load(req), pair = I.pair(all, code(req.query.a), code(req.query.b));
  if (!pair) throw new HttpError(404, 'Not found');
  res.json({ pair });
}));
module.exports = router;
