// How a player appears in the scenes. Season levels unlock golden versions; the best season ever counts.
const LEVEL = { lion: 1, boat: 2, mask: 3 };
const tierOf = level => ({ lion: level >= LEVEL.lion, boat: level >= LEVEL.boat, mask: level >= LEVEL.mask });
const SOUNDS = ['none', 'gong', 'drum', 'coins', 'cheer', 'firecracker', 'horn', 'own'];
function cleanLook(v = {}) {
  const short = (s, n) => [...String(s ?? '').replace(/[\p{C}\s]+/gu, ' ').trim()].slice(0, n).join('');
  return { color: /^#[0-9a-f]{6}$/i.test(v.color || '') ? v.color.toLowerCase() : null, flag: short(v.flag, 1), name: short(v.name, 8), gold: v.gold !== false, sound: SOUNDS.includes(v.sound) ? v.sound : 'none' };
}
module.exports = { LEVEL, tierOf, cleanLook, SOUNDS };
