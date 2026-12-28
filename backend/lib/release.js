const release = require('../release/changelog.json');

function compare(a, b) {
  const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
  return 0;
}
function statusOf(version) {
  if (!/^\d+\.\d+\.\d+$/.test(version || '')) return 'forced';
  if (compare(version, release.minimumSupported) < 0) return 'forced';
  return compare(version, release.latest) < 0 ? 'optional' : 'current';
}
module.exports = { ...release, compare, statusOf };
