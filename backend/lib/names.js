// "kx", "Kx" and "k x" are one person: compare names without case or spaces.
const nameKey = name => String(name ?? '').normalize('NFKC').replace(/\s+/g, '').toLowerCase();
module.exports = { nameKey };
