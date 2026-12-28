// Where my matches were played. Only for the player: admins and API keys cannot read this.
const router = require('express').Router();
const { Prisma } = require('@prisma/client');
const prisma = require('../db');
const requireAuth = require('../middleware/requireAuth');
const { wrap, HttpError } = require('../lib/http');
const { placeKey } = require('../lib/places');
const audit = require('../lib/audit');

router.use(requireAuth, (req, res, next) => next(req.adminId || req.apiKey ? new HttpError(403, 'Not available to admins') : undefined));

router.get('/', wrap(async (req, res) => {
  const rows = await prisma.gameSession.findMany({ where: { userId: req.user.id, deletedAt: null, place: { not: Prisma.DbNull } }, orderBy: { startedAt: 'desc' }, take: 300, select: { place: true } });
  const byKey = new Map();
  for (const { place } of rows) {
    const old = byKey.get(placeKey(place.name));
    if (!old) byKey.set(placeKey(place.name), { ...place });
    else if (old.lat === undefined && place.lat !== undefined) Object.assign(old, { lat: place.lat, lng: place.lng });
  }
  res.json({ places: [...byKey.values()].slice(0, 30) });
}));

// Forget every place, also in deleted matches
router.delete('/', wrap(async (req, res) => {
  const count = await prisma.$transaction(async tx => {
    const r = await tx.gameSession.updateMany({ where: { userId: req.user.id, place: { not: Prisma.DbNull } }, data: { place: Prisma.DbNull } });
    await audit(tx, req, { action: 'session.place', resourceType: 'session', summary: 'Removed the location from all games' });
    return r.count;
  });
  res.json({ removed: count });
}));
module.exports = router;
