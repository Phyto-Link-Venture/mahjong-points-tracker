const { HttpError } = require('./http');
// ?from=&to= as ISO dates. The app sends the start and end of a year in the player's own time zone.
module.exports = function period({ from, to }) {
  const date = v => { if (!v) return undefined; const d = new Date(v); if (Number.isNaN(d.getTime())) throw new HttpError(400, 'Invalid date'); return d; };
  const gte = date(from), lt = date(to);
  return gte || lt ? { startedAt: { ...(gte ? { gte } : {}), ...(lt ? { lt } : {}) } } : {};
};
