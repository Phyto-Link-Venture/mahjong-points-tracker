// Postgres jsonb reorders object keys, so compare content, not text.
function stable(v) {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`;
  }
  return JSON.stringify(v ?? null);
}
const same = (a, b) => stable(a) === stable(b);

// True when the only change is new rounds at the end: normal play, not worth a version.
function onlyAppends(before, after) {
  return same(before.players, after.players)
    && after.rounds.length >= before.rounds.length
    && before.rounds.every((r, i) => same(r, after.rounds[i]));
}

// Save the state a session has now, before it is changed.
async function snapshot(tx, session, userId, note) {
  const last = await tx.sessionVersion.findFirst({ where: { sessionId: session.id }, orderBy: { versionNumber: 'desc' }, select: { versionNumber: true } });
  const { mode, settings, players, rounds } = session;
  return tx.sessionVersion.create({
    data: { sessionId: session.id, versionNumber: (last?.versionNumber || 0) + 1, snapshot: { mode, settings, players, rounds }, changedById: userId, changeNote: note },
  });
}
module.exports = { same, onlyAppends, snapshot };
