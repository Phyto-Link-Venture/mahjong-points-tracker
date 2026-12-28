// Knockout cups: sign-up by code, draw by lot, one result per table. No money is handled here: fee and prizes are only text.
const router = require('express').Router();
const crypto = require('crypto');
const { Prisma } = require('@prisma/client');
const prisma = require('../db');
const requireAuth = require('../middleware/requireAuth');
const { wrap, HttpError } = require('../lib/http');
const { nameKey } = require('../lib/names');
const { areFriends } = require('../lib/friends');
const { SIZES, cleanCup, ranking, complete, doneCup, nextDraw, draw, metIn, text } = require('../lib/cup');
const audit = require('../lib/audit');

const RESERVES = 12, ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from(crypto.randomBytes(8), b => ABC[b % 32]).join('');
const IS_CUP = { cup: { not: Prisma.DbNull }, deletedAt: null };
const codeOf = v => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
// Public preview for a sign-up link: the poster and how many places are taken, no names
router.get('/code/:code', wrap(async (req, res) => {
  const code = codeOf(req.params.code), t = code.length === 8 && await prisma.tournament.findFirst({ where: { code, ...IS_CUP } });
  if (!t) throw new HttpError(404, 'Cup code not found');
  res.json({ name: t.name, cup: t.cup, players: t.players.filter(p => !p.out).length, open: !t.sittings.length && t.players.length < t.cup.size + RESERVES });
}));
router.use(requireAuth, requireAuth.humanOnly);

const sits = (t, id) => t.players.some(p => p.userId === id);
const log = (tx, req, t, action, summary, changes) => audit(tx, req, { action: 'cup.' + action, resourceType: 'tournament', resourceId: t.id, ownerId: t.ownerId, summary, changes });
function view(t, me) {
  const near = new Set((t.sittings.at(-1) || []).filter(c => c.seats.some(i => t.players[i].userId === me)).flatMap(c => c.seats));   // people at my table
  const owner = t.ownerId === me, done = doneCup(t), n = nextDraw(t);
  return {
    id: t.id, name: t.name, owner, code: t.code, cup: t.cup, done, createdAt: t.createdAt,
    players: t.players.map((p, i) => ({ name: p.name, userId: owner || near.has(i) ? p.userId : null, me: p.userId === me, out: !!p.out, ...(owner ? { paid: !!p.paid } : {}) })),
    sittings: t.sittings.map((s, i) => ({ tables: s, complete: complete(t, i), ranking: ranking(t, i).map(r => ({ p: r.p, chips: t.cup.start + r.change, played: r.played, out: r.out })) })),
    next: n.error ? { error: n.error, missing: n.missing } : { stage: n.stage, players: n.who.length },
    podium: done ? ranking(t, t.sittings.length - 1).slice(0, 3).map(r => r.p) : null,
  };
}
// Every change locks the row, so two phones can never overwrite each other
const change = (req, res, fn, onlyOwner = true) => prisma.$transaction(async tx => {
  await tx.$queryRaw`SELECT id FROM "Tournament" WHERE id = ${req.params.id} FOR UPDATE`;
  const t = await tx.tournament.findFirst({ where: { id: req.params.id, ...IS_CUP } });
  if (!t || (t.ownerId !== req.user.id && !sits(t, req.user.id))) throw new HttpError(404, 'Not found');
  if (onlyOwner && t.ownerId !== req.user.id) throw new HttpError(403, 'Only the organiser can do this');
  await fn(t, tx);
  return tx.tournament.update({ where: { id: t.id }, data: { name: t.name, players: t.players, sittings: t.sittings, cup: t.cup } });
}).then(row => res.json({ cup: view(row, req.user.id) }));
const nameOf = v => { const n = text(v, 40); if (!n) throw new HttpError(400, 'Invalid name'); return n; };
function addPlayer(t, name, userId = null) {
  if (t.players.length >= t.cup.size + RESERVES) throw new HttpError(409, 'The cup is full');
  if (t.players.some(p => nameKey(p.name) === nameKey(name))) throw new HttpError(409, 'This name is already in the cup');
  t.players.push({ name, userId, paid: false, out: false });
}

router.get('/', wrap(async (req, res) => {
  const rows = await prisma.tournament.findMany({ where: { ...IS_CUP, OR: [{ ownerId: req.user.id }, { players: { array_contains: [{ userId: req.user.id }] } }] }, orderBy: { createdAt: 'desc' }, take: 30 });
  res.json({ cups: rows.map(t => { const done = doneCup(t); return { id: t.id, name: t.name, code: t.code, date: t.cup.date, players: t.players.filter(p => !p.out).length, size: t.cup.size, stage: t.sittings.length, done, winner: done ? t.players[ranking(t, t.sittings.length - 1)[0].p].name : null }; }) });
}));
router.post('/', wrap(async (req, res) => {
  const name = nameOf(req.body.name).slice(0, 30), cup = cleanCup(req.body.cup);
  if (!SIZES[req.body.cup?.size]) throw new HttpError(400, 'Invalid number of players');
  if (await prisma.tournament.count({ where: { ownerId: req.user.id, ...IS_CUP } }) >= 30) throw new HttpError(409, 'Too many cups');
  const t = await prisma.$transaction(async tx => {
    const row = await tx.tournament.create({ data: { ownerId: req.user.id, name, players: [], sittings: [], cup, code: newCode() } });
    await log(tx, req, row, 'create', 'Created a cup');
    return row;
  });
  res.json({ cup: view(t, req.user.id) });
}));
router.post('/join', wrap(async (req, res) => {
  const code = codeOf(req.body.code);
  const found = code.length === 8 && await prisma.tournament.findFirst({ where: { code, ...IS_CUP }, select: { id: true } });
  if (!found) throw new HttpError(404, 'Cup code not found');
  const t = await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "Tournament" WHERE id = ${found.id} FOR UPDATE`;
    const row = await tx.tournament.findUnique({ where: { id: found.id } });
    if (sits(row, req.user.id)) return row;
    if (row.sittings.length) throw new HttpError(409, 'The draw is done, sign-up is closed');
    const me = await tx.user.findUnique({ where: { id: req.user.id }, select: { name: true } });
    let name = text(req.body.name || me.name, 40) || 'Player';
    for (let i = 2, base = name; row.players.some(p => nameKey(p.name) === nameKey(name)); i++) name = `${base} ${i}`;
    addPlayer(row, name, req.user.id);
    await log(tx, req, row, 'join', 'Joined a cup');
    return tx.tournament.update({ where: { id: row.id }, data: { players: row.players } });
  });
  res.json({ cup: view(t, req.user.id) });
}));
router.get('/:id', wrap(async (req, res) => {
  const t = await prisma.tournament.findFirst({ where: { id: req.params.id, ...IS_CUP } });
  if (!t || (t.ownerId !== req.user.id && !sits(t, req.user.id))) throw new HttpError(404, 'Not found');
  res.json({ cup: view(t, req.user.id) });
}));
// Dates, prizes and notes can always change. Everything that decides results is fixed once the first draw is done.
router.patch('/:id', wrap((req, res) => change(req, res, async (t, tx) => {
  const c = cleanCup({ ...t.cup, ...req.body.cup });
  if (req.body.name !== undefined) t.name = nameOf(req.body.name).slice(0, 30);
  t.cup = t.sittings.length ? { ...t.cup, date: c.date, place: c.place, fee: c.fee, prizes: c.prizes, notes: c.notes } : c;
  await log(tx, req, t, 'update', 'Changed a cup');
})));
// Names (one or a pasted list), or a friend
router.post('/:id/players', wrap((req, res) => change(req, res, async (t, tx) => {
  const { userId } = req.body, names = Array.isArray(req.body.names) ? req.body.names.slice(0, 90) : [];
  if (userId) {
    if (sits(t, userId)) throw new HttpError(409, 'This name is already in the cup');
    if (userId !== req.user.id && !await areFriends(tx, req.user.id, userId)) throw new HttpError(403, 'Only friends can be added');
    const name = nameOf(req.body.name), typed = t.players.find(p => !p.userId && nameKey(p.name) === nameKey(name));   // already on the pasted list: link it
    if (typed) typed.userId = userId; else addPlayer(t, name, userId);
  } else { if (!names.length) throw new HttpError(400, 'Invalid name'); names.forEach(n => addPlayer(t, nameOf(n))); }
  await log(tx, req, t, 'player', 'Added players to a cup', { count: userId ? 1 : names.length });
})));
// paid, out (withdrawn or late), or sub: this player takes the seat at a table that has no result yet
router.patch('/:id/players/:n', wrap((req, res) => change(req, res, async (t, tx) => {
  const n = Number(req.params.n), p = t.players[n], { paid, out, sub } = req.body;
  if (!p) throw new HttpError(404, 'Not found');
  if (typeof paid === 'boolean') p.paid = paid;
  if (typeof out === 'boolean') {
    if (!out && t.sittings.length && !t.sittings.at(-1).some(c => c.seats.includes(n) && !c.scores)) throw new HttpError(409, 'This player can no longer come back');
    p.out = out;
  }
  if (sub !== undefined) {
    const now = t.sittings.at(-1) || [], cell = now.find(c => c.seats.includes(n) && !c.scores), q = t.players[sub];
    if (!cell || !q || !Number.isInteger(sub) || q.out || now.some(c => c.seats.includes(sub))) throw new HttpError(409, 'This substitute cannot play here');
    cell.seats[cell.seats.indexOf(n)] = sub; p.out = true;
  }
  await log(tx, req, t, 'player', 'Changed a player in a cup', { player: p.name, paid, out, sub: sub === undefined ? undefined : t.players[sub].name });
})));
// Taking someone off the list is only possible before the draw: later the seats refer to them
router.delete('/:id/players/:n', wrap((req, res) => change(req, res, async (t, tx) => {
  const n = Number(req.params.n);
  if (!t.players[n]) throw new HttpError(404, 'Not found');
  if (t.sittings.length) throw new HttpError(409, 'The draw is already done');
  t.players.splice(n, 1);
  await log(tx, req, t, 'player', 'Removed a player from a cup');
})));
router.post('/:id/draw', wrap((req, res) => change(req, res, async (t, tx) => {
  if (req.body.stage !== t.sittings.length) throw new HttpError(409, 'The draw is already done');   // a double tap must not draw twice
  const n = nextDraw(t);
  if (n.error) throw new HttpError(409, n.error);
  // byHand: seats in list order, for the organiser to arrange
  if (req.body.byHand) { t.sittings.push(Array.from({ length: n.who.length / 3 }, (_, i) => ({ seats: n.who.slice(i * 3, i * 3 + 3), scores: null }))); t.cup.manual = [...(t.cup.manual || []), n.stage]; }
  else t.sittings.push(draw(n.who, metIn(t.sittings.at(-1)), () => crypto.randomInt(2 ** 32) / 2 ** 32));
  await log(tx, req, t, 'draw', req.body.byHand ? 'Seated a cup by hand' : 'Drew the seats of a cup', { stage: n.stage, players: n.who.length });
})));
// Undo the latest draw while none of its tables has a result
router.delete('/:id/draw', wrap((req, res) => change(req, res, async (t, tx) => {
  if (!t.sittings.length || t.sittings.at(-1).some(c => c.scores)) throw new HttpError(409, 'This round already has results');
  t.sittings.pop(); t.cup.manual = (t.cup.manual || []).filter(s => s < t.sittings.length);
  await log(tx, req, t, 'draw', 'Cancelled a cup draw');
})));
// Two players trade places. Everyone sees that the organiser arranged this round.
router.put('/:id/seats', wrap((req, res) => change(req, res, async (t, tx) => {
  const { stage, a, b } = req.body, now = t.sittings.at(-1) || [], cell = p => now.find(c => c.seats.includes(p));
  if (stage !== t.sittings.length - 1) throw new HttpError(409, 'The next round is already drawn');
  const x = cell(a), y = cell(b);
  if (!x || !y || a === b) throw new HttpError(400, 'Pick two players');
  if (x.scores || y.scores) throw new HttpError(409, 'This table already has a result');
  const i = x.seats.indexOf(a), j = y.seats.indexOf(b);
  x.seats[i] = b; y.seats[j] = a;
  t.cup.manual = [...new Set([...(t.cup.manual || []), stage])];
  await log(tx, req, t, 'seats', 'Moved players in a cup', { stage, players: [t.players[a].name, t.players[b].name] });
})));
// scores: change from the starting points, together zero. The organiser or a player at the table; only for the latest round.
router.put('/:id/result', wrap((req, res) => change(req, res, async (t, tx) => {
  const { stage, table, scores } = req.body, cell = t.sittings[stage]?.[table];
  if (!cell) throw new HttpError(404, 'Not found');
  const owner = t.ownerId === req.user.id;
  if (!owner && !cell.seats.some(i => t.players[i].userId === req.user.id)) throw new HttpError(403, 'Only players at this table can enter its result');
  if (stage !== t.sittings.length - 1) throw new HttpError(409, 'The next round is already drawn');
  if (!owner && cell.scores) throw new HttpError(409, 'Only the organiser can change a saved result');
  if (scores !== null && (!Array.isArray(scores) || scores.length !== 3 || scores.some(v => !Number.isInteger(v) || Math.abs(v) > 999999) || scores.reduce((a, b) => a + b, 0) !== 0)) throw new HttpError(400, 'The points of a table must add up');
  const before = cell.scores; cell.scores = scores;
  await log(tx, req, t, 'result', 'Entered a cup result', { stage, table, before, after: scores });
}, false)));
router.delete('/:id', wrap(async (req, res) => {
  const t = await prisma.tournament.findFirst({ where: { id: req.params.id, ownerId: req.user.id, ...IS_CUP } });
  if (!t) throw new HttpError(404, 'Not found');
  await prisma.$transaction(async tx => { await tx.tournament.update({ where: { id: t.id }, data: { deletedAt: new Date() } }); await log(tx, req, t, 'delete', 'Deleted a cup'); });
  res.json({ ok: true });
}));
module.exports = router;
