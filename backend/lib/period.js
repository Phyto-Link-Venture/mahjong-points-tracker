const { HttpError } = require('./http');
// ?from=&to= as ISO dates. The app sends the start and end of a year in the player's own time zone.
function period({ from, to }) {
  const date = v => { if (!v) return undefined; const d = new Date(v); if (Number.isNaN(d.getTime())) throw new HttpError(400, 'Invalid date'); return d; };
  const gte = date(from), lt = date(to);
  return gte || lt ? { startedAt: { ...(gte ? { gte } : {}), ...(lt ? { lt } : {}) } } : {};
};

// The player's own time zone decides which month and year a match belongs to
function calendar(tz) {
  let f;
  try { f = new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit' }); } catch { throw new HttpError(400, 'Invalid time zone'); }
  const month = d => { const p = Object.fromEntries(f.formatToParts(new Date(d)).map(x => [x.type, x.value])); return `${p.year}-${p.month}`; };
  const full = new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' });
  const parts = d => Object.fromEntries(full.formatToParts(new Date(d)).map(x => [x.type, x.value]));
  const day = d => { const p = parts(d); return `${p.year}-${p.month}-${p.day}`; };
  return { month, day, hour: d => Number(parts(d).hour), year: d => Number(month(d).slice(0, 4)) };
}
function seasonYear(v) {
  if (v === undefined) return null;
  const y = Number(v);
  if (!Number.isInteger(y) || y < 2000 || y > 2100) throw new HttpError(400, 'Invalid season');
  return y;
}
module.exports = Object.assign(period, { calendar, seasonYear });
