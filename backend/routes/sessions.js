const crypto = require('crypto');
const router = require('express').Router();
const prisma = require('../db');
const requireAuth = require('../middleware/requireAuth');
const { wrap, HttpError } = require('../lib/http');
const { same, onlyAppends, snapshot } = require('../lib/versions');
const { totalsOf } = require('../lib/stats');
const { linkSeats } = require('../lib/links');
const audit = require('../lib/audit');
const period = require('../lib/period');
const { Prisma } = require('@prisma/client');
const { cleanPlace, placeName } = require('../lib/places');

const MAX_ROUNDS = 2000;

function validate({ id, mode, settings, players, rounds, startedAt }) {
  if (![3, 4].includes(mode)) throw new HttpError(400, 'mode must be 3 or 4');
  if (!Array.isArray(players) || players.length !== mode || players.some(p => typeof p !== 'string' || !p.trim() || p.length > 100)) {
    throw new HttpError(400, `players must be ${mode} names`);
  }
  if (!Array.isArray(rounds) || rounds.length > MAX_ROUNDS || rounds.some(r => !r || typeof r !== 'object')) throw new HttpError(400, 'Invalid rounds');
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) throw new HttpError(400, 'Invalid settings');
  if (id != null && (typeof id !== 'string' || id.length > 64)) throw new HttpError(400, 'Invalid id');
  const started = startedAt ? new Date(startedAt) : new Date();
  if (Number.isNaN(started.getTime())) throw new HttpError(400, 'Invalid startedAt');
  return started;
}

const gameName = players => players.join(', ');

// Sync (create or update) a session
router.post('/', requireAuth, wrap(async (req, res) => {
  const started = validate(req.body);
  const { id, mode, players, rounds } = req.body;
  // The place has its own column, so it never reaches watch links, versions or the assistant. It is taken only when a
  // match is first saved: a phone that still remembers a removed place must not bring it back.
  // playerIds (seats picked from friends) become account links and are not stored: watch links show settings publicly
  const { playerIds, place, ...settings } = req.body.settings;
  const userId = req.user.id;

  const attempt = () => prisma.$transaction(async tx => {
    // Lock the row so overlapping syncs apply one after the other
    if (id) await tx.$queryRaw`SELECT id FROM "GameSession" WHERE id = ${id} FOR UPDATE`;
    const existing = id ? await tx.gameSession.findUnique({ where: { id } }) : null;
    if (existing && existing.userId !== userId) throw new HttpError(409, 'Session belongs to another account', 'other_account');
    if (existing?.deletedAt) throw new HttpError(410, 'Session was deleted', 'deleted');

    if (!existing) {
      const created = await tx.gameSession.create({ data: { ...(id ? { id } : {}), userId, mode, settings, players, rounds, place: cleanPlace(place) || Prisma.DbNull, startedAt: started } });
      await audit(tx, req, { action: 'session.create', resourceType: 'session', resourceId: created.id, summary: `Started a game with ${gameName(players)}` });
      await linkSeats(tx, req, players, playerIds);
      return created;
    }
    const after = { mode, settings, players, rounds };
    if (same({ mode: existing.mode, settings: existing.settings, players: existing.players, rounds: existing.rounds }, after)) return existing;

    const appended = onlyAppends(existing, after);
    if (!appended) await snapshot(tx, existing, userId, 'Before an edit');
    const saved = await tx.gameSession.update({ where: { id }, data: { ...after, syncedAt: new Date() } });
    await audit(tx, req, { action: 'session.update', resourceType: 'session', resourceId: id,
      summary: appended ? `Game with ${gameName(players)}: ${rounds.length} rounds` : `Edited the game with ${gameName(players)}`,
      changes: { rounds: { from: existing.rounds.length, to: rounds.length } } });
    return saved;
  });

  let session;
  try { session = await attempt(); }
  catch (e) {
    if (e.code !== 'P2002') throw e;   // two first syncs at once: the row exists now
    session = await attempt();
  }
  res.json({ session: { id: session.id, syncedAt: session.syncedAt } });
}));

const LIST_FIELDS = { id: true, mode: true, players: true, rounds: true, settings: true, place: true, startedAt: true, syncedAt: true, deletedAt: true };
// The rough position stays on the server; admins and API keys do not see the place at all
const withPlace = (req, s) => ({ ...s, place: req.adminId || req.apiKey ? null : placeName(s.place) });

// List sessions, newest first. ?before=<ISO date>&limit=  ?deleted=1 for the bin
router.get('/', requireAuth, wrap(async (req, res) => {
  const limit = Math.min(Math.max(parseInt(req.query.limit) || 100, 1), 100);
  const before = req.query.before ? new Date(req.query.before) : null;
  if (before && Number.isNaN(before.getTime())) throw new HttpError(400, 'Invalid before');
  const sessions = await prisma.gameSession.findMany({
    where: { userId: req.user.id, deletedAt: req.query.deleted === '1' ? { not: null } : null, AND: [period(req.query), before ? { startedAt: { lt: before } } : {}] },
    orderBy: { startedAt: 'desc' }, take: limit, select: LIST_FIELDS,
  });
  res.json({ sessions: sessions.map(s => withPlace(req, s)), hasMore: sessions.length === limit });
}));

async function own(tx, req, { deleted = false } = {}) {
  const session = await tx.gameSession.findFirst({ where: { id: req.params.id, userId: req.user.id, deletedAt: deleted ? { not: null } : null } });
  if (!session) throw new HttpError(404, 'Not found');
  return session;
}

router.get('/:id', requireAuth, wrap(async (req, res) => {
  res.json({ session: withPlace(req, await own(prisma, req)) });
}));

// Name or remove the place of one match. The activity log never contains the place itself.
router.patch('/:id/place', requireAuth, wrap(async (req, res) => {
  if (req.adminId || req.apiKey) throw new HttpError(403, 'Not available to admins');
  const place = cleanPlace(req.body.place);
  await prisma.$transaction(async tx => {
    const s = await own(tx, req);
    await tx.gameSession.update({ where: { id: s.id }, data: { place: place || Prisma.DbNull } });
    await audit(tx, req, { action: 'session.place', resourceType: 'session', resourceId: s.id, summary: `${place ? 'Changed' : 'Removed'} the location of the game with ${gameName(s.players)}` });
  });
  res.json({ ok: true, place: placeName(place) });
}));

// Delete = move to the bin
router.delete('/:id', requireAuth, wrap(async (req, res) => {
  await prisma.$transaction(async tx => {
    const s = await own(tx, req);
    await tx.gameSession.update({ where: { id: s.id }, data: { deletedAt: new Date() } });
    await audit(tx, req, { action: 'session.delete', resourceType: 'session', resourceId: s.id, summary: `Deleted the game with ${gameName(s.players)}` });
  });
  res.json({ ok: true });
}));

router.post('/:id/restore', requireAuth, wrap(async (req, res) => {
  await prisma.$transaction(async tx => {
    const s = await own(tx, req, { deleted: true });
    await tx.gameSession.update({ where: { id: s.id }, data: { deletedAt: null } });
    await audit(tx, req, { action: 'session.restore', resourceType: 'session', resourceId: s.id, summary: `Restored the game with ${gameName(s.players)}` });
  });
  res.json({ ok: true });
}));

// Version history: saved versions plus the current state, each with totals so they can be compared
router.get('/:id/versions', requireAuth, wrap(async (req, res) => {
  const s = await own(prisma, req);
  const versions = await prisma.sessionVersion.findMany({ where: { sessionId: s.id }, orderBy: { versionNumber: 'desc' }, take: 50 });
  const view = snap => ({ players: snap.players, rounds: snap.rounds.length, totals: totalsOf(snap) });
  res.json({
    current: { ...view(s), changedAt: s.updatedAt },
    versions: versions.map(v => ({ version: v.versionNumber, changedAt: v.changedAt, note: v.changeNote, ...view(v.snapshot) })),
  });
}));

// Reverting saves the current state as a new version first, so nothing is lost
router.post('/:id/revert', requireAuth, wrap(async (req, res) => {
  const versionNumber = Number(req.body.version);
  if (!Number.isInteger(versionNumber)) throw new HttpError(400, 'version is required');
  await prisma.$transaction(async tx => {
    const s = await own(tx, req);
    const target = await tx.sessionVersion.findUnique({ where: { sessionId_versionNumber: { sessionId: s.id, versionNumber } } });
    if (!target) throw new HttpError(404, 'Version not found');
    await snapshot(tx, s, req.user.id, `Before going back to version ${versionNumber}`);
    const { players, rounds, mode, settings } = target.snapshot;
    // Sharing is a live switch, not history: going back must not re-open a stopped share
    const { shared, watchCode } = s.settings || {};
    await tx.gameSession.update({ where: { id: s.id }, data: { players, rounds, mode, settings: { ...settings, shared: !!shared, watchCode } } });
    await audit(tx, req, { action: 'session.revert', resourceType: 'session', resourceId: s.id, summary: `Went back to version ${versionNumber} of the game with ${gameName(players)}` });
  });
  res.json({ ok: true });
}));

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I, O to avoid confusion
const generateWatchCode = () => Array.from({ length: 6 }, () => CODE_CHARS[crypto.randomInt(CODE_CHARS.length)]).join('');

// Toggle sharing on a session
router.patch('/:id/share', requireAuth, wrap(async (req, res) => {
  const shared = !!req.body.shared;
  const watchCode = await prisma.$transaction(async tx => {
    const s = await own(tx, req);
    const existing = s.settings || {};
    const code = existing.watchCode || (shared ? generateWatchCode() : null);
    await tx.gameSession.update({ where: { id: s.id }, data: { settings: { ...existing, shared, ...(code ? { watchCode: code } : {}) } } });
    await audit(tx, req, { action: 'session.share', resourceType: 'session', resourceId: s.id, summary: `${shared ? 'Started' : 'Stopped'} sharing the game with ${gameName(s.players)}` });
    return code;
  });
  res.json({ ok: true, shared, watchCode });
}));

module.exports = router;
