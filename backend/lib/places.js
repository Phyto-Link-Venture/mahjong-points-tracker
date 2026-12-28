const { nameKey } = require('./names');
const text = v => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 40) : '');
const near = (v, max) => (typeof v === 'number' && Math.abs(v) <= max ? Math.round(v * 100) / 100 : null);   // two decimals = about 1 km

// What may be stored about where a match was played: a name, and at most a rough position
function cleanPlace(p) {
  const name = text(p?.name);
  if (!name) return null;
  const lat = near(p.lat, 90), lng = near(p.lng, 180);
  return lat === null || lng === null ? { name } : { name, lat, lng };
}
const placeName = p => (p && typeof p === 'object' && text(p.name)) || null;
module.exports = { cleanPlace, placeName, placeKey: nameKey };
