// Needs an empty Postgres: TEST_DATABASE_URL=postgresql://... npm test
const url = process.env.TEST_DATABASE_URL;
const test = require('node:test');
const assert = require('node:assert');
if (!url) { test('api tests', { skip: 'TEST_DATABASE_URL is not set' }, () => {}); return; }

process.env.DATABASE_URL = url;
process.env.JWT_SECRET = 'test-secret';
process.env.GEMINI_API_KEY = 'fake';
const http = require('node:http');
const prisma = require('../db');
const run = Date.now().toString(36);
let base, server, ai, lastPrompt, photo;

async function call(method, path, { token, body } = {}) {
  const r = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) });
  const text = await r.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: r.status, data };
}
const register = async n => (await call('POST', '/auth/register', { body: { email: `${n}-${run}@example.com`, password: 'secret1', name: n } })).data.token;
const settings = { mode: 3, minFan: 5, maxFan: 10, basePoint: 1, discardShare: 'shooter_solo', flowerPts: 1, flyPts: 1, kongOpenPts: 1, kongClosedPts: 2, pointValue: 0.1 };
const self = (w, fan = 5) => ({ id: `r${Math.random()}`, outcome: 'self', winnerIdx: w, fan });
const ron = (w, d, fan = 5) => ({ id: `r${Math.random()}`, outcome: 'discard', winnerIdx: w, discarderIdx: d, fan });
const game = (id, players, rounds, startedAt = 1780000000000) => ({ id: `${id}-${run}`, mode: 3, settings, players, rounds, startedAt });

let zw, yen, kx;
test.before(async () => {
  ai = http.createServer((req, res) => {
    let b = ''; req.on('data', c => b += c).on('end', () => {
      lastPrompt = b;
      const part = text => ({ candidates: [{ content: { parts: [{ text }] } }] });
      if (req.url.includes('stream')) { res.write(`data: ${JSON.stringify(part('Hel'))}\n\n`); res.end(`data: ${JSON.stringify(part('lo'))}\r\n\r\n`); }
      else if (b.includes('image/jpeg')) res.end(JSON.stringify(part(JSON.stringify(photo))));
      else res.end(JSON.stringify(part('{"outcome":"self","winnerIdx":9,"fan":99,"bonuses":[{"playerIdx":0,"flowers":2}]}')));
    });
  }).listen(0);
  process.env.GEMINI_BASE_URL = `http://127.0.0.1:${ai.address().port}`;
  await require('../migrate')(); await require('../migrate')();
  server = require('../server').listen(0);
  base = `http://127.0.0.1:${server.address().port}/api`;
  zw = await register('Zw'); yen = await register('Yen'); kx = await register('Khai');
});
test.after(async () => { server.close(); ai.close(); await prisma.$disconnect(); });

test('profile combines a player across scorekeepers', async () => {
  // zw records "kx": 2 wins of 3, one deal-in. yen records "K x": 0 wins of 1.
  await call('POST', '/sessions', { token: zw, body: game('g1', ['kx', 'yen', 'zw'], [self(0), ron(0, 1), ron(2, 0)]) });
  await call('POST', '/sessions', { token: yen, body: game('g2', ['Zw', 'K x', 'Yen'], [self(0)], 1781000000000) });
  for (const [owner, name] of [[zw, 'kx'], [yen, 'K x']]) {
    const { data } = await call('POST', '/links/invites', { token: owner, body: { name } });
    const preview = await call('GET', `/links/invites/${data.invite.token}`);
    assert.equal(preview.data.invite.state, 'open');
    assert.equal((await call('POST', `/links/invites/${data.invite.token}/claim`, { token: owner })).status, 400);
    assert.equal((await call('POST', `/links/invites/${data.invite.token}/claim`)).status, 401);
    assert.equal((await call('POST', `/links/invites/${data.invite.token}/claim`, { token: kx })).status, 200);
    assert.equal((await call('POST', `/links/invites/${data.invite.token}/claim`, { token: yen === owner ? zw : yen })).status, 410);
  }
  const { profile } = (await call('GET', '/profile', { token: kx })).data;
  assert.equal(profile.gamesPlayed, 2);
  assert.equal(profile.wins, 2);
  assert.equal(profile.decidedRounds, 4);
  assert.equal(profile.winRate, 50);
  assert.equal(profile.dealIns, 1);
  // g1: +20 (self, 10 from each) +15 -15 = 20; g2: -10
  assert.equal(profile.netPoints, 10);
  assert.equal(profile.netCash, 1);
  assert.deepEqual(profile.trend.map(x => x.total), [20, 10]);
  assert.deepEqual(profile.recentForm, ['L', 'W']);
  assert.equal(profile.opponents.length, 2, 'zw and Zw, yen and Yen are grouped');
  assert.deepEqual(profile.links.map(l => l.games), [1, 1]);
});

test('others cannot see or touch what is not theirs', async () => {
  const id = `g1-${run}`;
  for (const [m, p, body] of [['GET', `/sessions/${id}`], ['DELETE', `/sessions/${id}`], ['GET', `/sessions/${id}/versions`], ['POST', `/sessions/${id}/revert`, { version: 1 }], ['PATCH', `/sessions/${id}/share`, { shared: true }]]) {
    assert.equal((await call(m, p, { token: kx, body })).status, 404, `${m} ${p}`);
  }
  assert.equal((await call('POST', '/sessions', { token: kx, body: game('g1', ['a', 'b', 'c'], []) })).status, 409);
  const { profile } = (await call('GET', '/profile', { token: kx })).data;
  assert.equal((await call('DELETE', `/links/${profile.links[0].id}`, { token: yen })).status, 404);
  assert.equal((await call('GET', '/profile')).status, 401);
});

test('one person cannot be two players in the same game', async () => {
  assert.equal((await call('POST', '/links/self', { token: zw, body: { name: 'ZW' } })).status, 200);
  assert.equal((await call('POST', '/links/self', { token: zw, body: { name: 'yen' } })).data.code, 'same_game');
  assert.equal((await call('POST', '/links/self', { token: zw, body: { name: 'kx' } })).data.code, 'already_linked');
  assert.equal((await call('POST', '/players/rename', { token: zw, body: { from: 'yen', to: 'zw' } })).data.code, 'same_game');
});

test('rename keeps the account link', async () => {
  assert.equal((await call('POST', '/players/rename', { token: zw, body: { from: 'KX', to: 'Khai Xen' } })).data.updated, 1);
  const { details } = (await call('GET', '/players', { token: zw })).data;
  assert.equal(details.find(d => d.name === 'Khai Xen').link.user, 'Khai');
  assert.equal((await call('GET', '/profile', { token: kx })).data.profile.gamesPlayed, 2);
});

test('simultaneous first syncs make one game', async () => {
  const body = game('race', ['a', 'b', 'c'], [self(0)]);
  const all = await Promise.all(Array.from({ length: 5 }, () => call('POST', '/sessions', { token: yen, body })));
  assert.deepEqual(all.map(r => r.status), [200, 200, 200, 200, 200]);
  const { sessions } = (await call('GET', '/sessions', { token: yen })).data;
  assert.equal(sessions.filter(s => s.id === body.id).length, 1);
});

test('versions, revert, delete, restore', async () => {
  const id = `v-${run}`, r1 = self(0), r2 = self(1), r3 = self(2);
  const sync = rounds => call('POST', '/sessions', { token: zw, body: { ...game('v', ['a', 'b', 'c'], rounds) } });
  await sync([r1]); await sync([r1, r2]);
  assert.equal((await call('GET', `/sessions/${id}/versions`, { token: zw })).data.versions.length, 0, 'normal play adds no versions');
  await sync([r1]); await sync([r1, r3]);
  let v = (await call('GET', `/sessions/${id}/versions`, { token: zw })).data;
  assert.equal(v.versions.length, 1); assert.deepEqual(v.versions[0].totals, [0, 0, -20].map((_, i) => [10, 10, -20][i]));
  assert.equal((await call('POST', `/sessions/${id}/revert`, { token: zw, body: { version: 1 } })).status, 200);
  v = (await call('GET', `/sessions/${id}/versions`, { token: zw })).data;
  assert.equal(v.versions.length, 2); assert.equal(v.current.rounds, 2); assert.deepEqual(v.current.totals, [10, 10, -20]);
  await call('DELETE', `/sessions/${id}`, { token: zw });
  assert.equal((await sync([r1, r3])).status, 410, 'a deleted game must not come back by itself');
  assert.equal((await call('GET', '/sessions?deleted=1', { token: zw })).data.sessions.length, 1);
  assert.equal((await call('POST', `/sessions/${id}/restore`, { token: zw })).status, 200);
  assert.equal((await sync([r1, r3])).status, 200);
});

test('old app versions can still sync without an id', async () => {
  const { id, ...body } = game('x', ['p', 'q', 'r'], [self(0)]);
  const r = await call('POST', '/sessions', { token: yen, body: { ...body, id: null } });
  assert.equal(r.status, 200); assert.ok(r.data.session.id);
});

test('friends: request, accept, seat in a match', async () => {
  const [a, b, c] = [await register('Amy'), await register('Ben'), await register('Cat')];
  const fr = async token => (await call('GET', '/friends', { token })).data;
  const A = await fr(a), B = await fr(b), C = await fr(c);
  assert.equal((await fr(a)).code, A.code, 'code is stable');
  assert.deepEqual((await call('GET', `/friends/code/${B.code}`)).data, { name: 'Ben' });
  assert.equal((await call('POST', '/friends', { token: a, body: { code: A.code } })).data.code, 'own_code');
  assert.equal((await call('POST', '/friends', { token: a, body: { code: B.code } })).data.status, 'pending');
  const id = (await fr(b)).incoming[0].id;
  assert.equal((await call('POST', `/friends/${id}/accept`, { token: a })).status, 404, 'cannot accept my own request');
  assert.equal((await call('DELETE', `/friends/${id}`, { token: c })).status, 404);

  const play = (gid, ids) => call('POST', '/sessions', { token: a, body: { ...game(gid, ['Amy', 'Ben', 'Cat'], [self(1)]), settings: { ...settings, playerIds: ids } } });
  await play('f1', [A.me.userId, B.me.userId, C.me.userId]);
  assert.equal((await call('GET', '/profile', { token: b })).data.profile.gamesPlayed, 0, 'a pending request is not enough');
  assert.equal((await call('GET', '/profile', { token: a })).data.profile.gamesPlayed, 1);

  assert.equal((await call('POST', `/friends/${id}/accept`, { token: b })).status, 200);
  assert.equal((await play('f2', [A.me.userId, B.me.userId, C.me.userId])).status, 200);
  const ben = (await call('GET', '/profile', { token: b })).data.profile;
  assert.equal(ben.gamesPlayed, 2); assert.equal(ben.winRate, 100);
  assert.equal((await call('GET', '/profile', { token: c })).data.profile.gamesPlayed, 0, 'not a friend');
  assert.ok(!JSON.stringify((await call('GET', `/sessions/f2-${run}`, { token: a })).data).includes('playerIds'));
  assert.equal((await call('POST', '/links/friend', { token: a, body: { name: 'Cat', userId: C.me.userId } })).status, 403);
  await call('POST', '/friends', { token: a, body: { code: C.code } });
  assert.equal((await call('POST', '/friends', { token: c, body: { code: A.code } })).data.status, 'friends', 'asking back accepts');
  assert.equal((await call('POST', '/links/friend', { token: a, body: { name: 'Cat', userId: C.me.userId } })).status, 200);
  assert.equal((await call('GET', '/profile', { token: c })).data.profile.gamesPlayed, 2);
});

test('claiming a profile link also makes friends', async () => {
  const f = (await call('GET', '/friends', { token: kx })).data.friends;
  assert.deepEqual(f.map(x => x.name).sort(), ['Yen', 'Zw']);
  const z = (await call('GET', '/friends', { token: zw })).data.friends.find(x => x.name === 'Khai');
  assert.equal(z.seatName, 'Khai Xen', 'uses the name already in my records');
});

test('activity log: owner sees claims, nobody can alter it', async () => {
  const { entries } = (await call('GET', '/activity?action=player', { token: zw })).data;
  assert.ok(entries.some(e => e.actor === 'Khai' && e.action === 'player.link'));
  assert.ok(!(await call('GET', '/activity', { token: kx })).data.entries.some(e => e.action === 'session.create'));
  await assert.rejects(prisma.activityLog.deleteMany({}), /append-only/);
  await assert.rejects(prisma.activityLog.updateMany({ data: { summary: 'x' } }), /append-only/);
});

test('API keys: scopes, revocation, MCP', async () => {
  const { data } = await call('POST', '/keys', { token: zw, body: { name: 'bot' } });
  const token = data.secret;
  assert.ok(!JSON.stringify(await prisma.apiKey.findMany()).includes(token), 'stored hashed');
  assert.equal((await call('GET', '/v1/sessions', { token })).status, 200);
  assert.equal((await call('POST', '/v1/players/rename', { token, body: { from: 'a', to: 'b' } })).status, 403);
  assert.equal((await call('POST', '/keys', { token, body: { name: 'x' } })).status, 403);
  const rpc = (method, params) => call('POST', '/mcp', { token, body: { jsonrpc: '2.0', id: 1, method, params } });
  assert.equal((await rpc('tools/list')).data.result.tools.length, 4);
  const p = await rpc('tools/call', { name: 'list_player_stats' });
  assert.ok(JSON.parse(p.data.result.content[0].text).length > 0);
  assert.equal((await rpc('tools/call', { name: 'get_session', arguments: { id: `g2-${run}` } })).data.result.isError, true, "someone else's game");
  assert.ok((await rpc('tools/call', { name: 'constructor' })).data.error);
  await call('DELETE', `/keys/${data.key.id}`, { token: zw });
  assert.equal((await call('GET', '/sessions', { token })).status, 401);
});

test('AI output is checked; assistant streams and only gets own data', async () => {
  const r = await call('POST', '/ai/parse-audio', { token: zw, body: { audio: 'AAAA', mimeType: 'audio/webm', players: ['a', 'b', 'c'], mode: 3, minFan: 5, maxFan: 10 } });
  assert.equal(r.data.parsed.winnerIdx, null); assert.equal(r.data.parsed.fan, 10); assert.equal(r.data.parsed.bonuses[0].flowers, 2);
  const chat = await call('POST', '/ai/chat', { token: kx, body: { message: 'hi' } });
  assert.match(chat.data, /"Hel"[\s\S]*"lo"/);
  assert.ok(!lastPrompt.includes('example.com'), 'no email addresses are sent');
  assert.equal((await call('GET', '/ai/chat', { token: kx })).data.messages[1].content, 'Hello');
  assert.equal((await call('GET', '/ai/chat', { token: zw })).data.messages.length, 0);
});

test('watch: sharing, reactions, bad input', async () => {
  const id = `g1-${run}`;
  assert.equal((await call('POST', `/watch/${id}/react`, { body: { emoji: '🔥' } })).status, 404);
  const { watchCode } = (await call('PATCH', `/sessions/${id}/share`, { token: zw, body: { shared: true } })).data;
  assert.equal((await call('GET', `/watch/code/${watchCode}`)).data.session.id, id);
  assert.equal((await call('POST', `/watch/${id}/react`, { body: { emoji: '🔥' } })).status, 200);
  assert.equal((await call('POST', `/watch/${id}/react`, { body: { emoji: 'x'.repeat(50) } })).status, 400);
  assert.equal((await call('POST', '/sessions', { token: zw, body: { mode: 3, players: null } })).status, 400);
});

test('sign-in attempts are limited', async () => {
  let last; for (let i = 0; i < 21; i++) last = await call('POST', '/auth/login', { body: { email: `Zw-${run}@example.com`, password: 'bad' } });
  assert.equal(last.status, 429);
});

test('sign-ins renew while in use and expire when not', async () => {
  const jwt = require('jsonwebtoken');
  const { exp, iat, ...user } = jwt.decode(zw);
  assert.equal(exp - iat, 180 * 86400);
  const now = Math.floor(Date.now() / 1000);
  const get = token => fetch(`${base}/profile`, { headers: { Authorization: `Bearer ${token}` } });
  assert.equal((await get(zw)).headers.get('x-renewed-token'), null);
  const renewed = (await get(jwt.sign({ ...user, iat: now - 20 * 86400, exp: now + 10 * 86400 }, 'test-secret'))).headers.get('x-renewed-token');
  assert.ok(jwt.verify(renewed, 'test-secret').exp > now + 179 * 86400);
  const expired = await get(jwt.sign({ ...user, iat: now - 200 * 86400, exp: now - 1 }, 'test-secret'));
  assert.equal(expired.status, 401);
  assert.equal(expired.headers.get('x-renewed-token'), null);
});

test('admin: only admins get in, opening an account is limited and logged', async () => {
  const jwt = require('jsonwebtoken');
  const id = token => jwt.decode(token).id;
  for (const path of ['/admin/users', '/activity?all=1', `/activity?user=${id(yen)}`]) assert.equal((await call('GET', path, { token: zw })).status, 403, path);
  assert.equal((await call('POST', `/admin/users/${id(yen)}/open`, { token: zw })).status, 403);
  assert.equal((await call('GET', '/admin/users')).status, 401);

  await prisma.user.update({ where: { id: id(zw) }, data: { isAdmin: true } });
  const { data } = await call('GET', '/admin/users', { token: zw });
  assert.ok(data.users.length >= 3);
  assert.ok(!JSON.stringify(data).includes('passwordHash'));
  assert.equal((await call('POST', `/admin/users/${id(zw)}/open`, { token: zw })).status, 403);
  const { token } = (await call('POST', `/admin/users/${id(yen)}/open`, { token: zw })).data;
  assert.ok(jwt.decode(token).exp - Date.now() / 1000 <= 3600);

  assert.deepEqual((await call('GET', '/sessions', { token })).data.sessions.map(s => s.id), (await call('GET', '/sessions', { token: yen })).data.sessions.map(s => s.id));
  assert.equal((await call('POST', '/keys', { token, body: { name: 'x' } })).status, 403);
  assert.equal((await call('POST', '/friends', { token, body: { code: 'ABCDEFGH' } })).status, 403);
  assert.equal((await call('GET', '/admin/users', { token })).status, 403);
  assert.equal((await call('GET', '/activity?all=1', { token })).status, 403);

  await call('POST', '/sessions', { token: yen, body: game('adm', ['Mei', 'Ken', 'Yen'], [self(0)], 1700000000000) });
  assert.equal((await call('POST', '/players/rename', { token, body: { from: 'Mei', to: 'Meimei' } })).status, 200);
  const log = (await call('GET', '/activity', { token: yen })).data.entries;
  assert.ok(log.some(e => e.action === 'admin.open' && e.actor === 'Zw'));
  assert.ok(log.some(e => e.summary.startsWith('Renamed "Mei"') && e.actorType === 'admin' && e.actor === 'Zw'));
  assert.ok((await call('GET', '/activity?all=1', { token: zw })).data.entries.some(e => e.owner === 'Yen'));

  await prisma.user.update({ where: { id: id(zw) }, data: { isAdmin: false } });
  assert.equal((await call('GET', '/sessions', { token })).status, 401);
  assert.equal((await call('GET', '/admin/users', { token: zw })).status, 403);
});

test('fan from a photo: tiles are read by AI, fan is counted by code', async () => {
  const send = (mode, image = 'aGk=') => call('POST', '/ai/fan-photo', { token: zw, body: { image, mode } });
  photo = { tiles: ['1p', '1p', '1p', '2p', '3p', '4p', '5p', '5p', '5p', 'C', 'C', 'C', '9p', '9p', 'junk'], flowers: 3, flies: 2 };
  const { data } = await send(4);
  assert.deepEqual([data.complete, data.flies, [...data.keys].sort()], [true, 0, ['dragonRed', 'mixFlush']]);
  photo = { tiles: ['1p', '5s'], flowers: 'x' };
  assert.deepEqual((await send(4)).data, { complete: false, keys: [], groups: [['1p', '5s']], flies: 0, tileCount: 2 });
  photo = null; assert.equal((await send(3)).data.complete, false);
  assert.equal((await send(4, '<svg>')).status, 400);
  assert.equal((await call('POST', '/ai/fan-photo', { body: { image: 'aGk=', mode: 4 } })).status, 401);
});

test('seasons: a year only counts its own matches, and the ranking stays between friends', async () => {
  const a = await register('Sa'), b = await register('Sb'), stranger = await register('Sc');
  const { code } = (await call('GET', '/friends', { token: a })).data;
  await call('POST', '/friends', { token: b, body: { code } });
  await call('POST', `/friends/${(await call('GET', '/friends', { token: a })).data.incoming[0].id}/accept`, { token: a });
  const fb = (await call('GET', '/friends', { token: a })).data;
  const seats = { ...settings, playerIds: [fb.me.userId, fb.friends[0].userId, null] };
  const at = iso => Date.parse(iso);
  for (const [id, when, winner] of [['y26', '2026-12-31T15:59:00Z', 0], ['y27a', '2026-12-31T16:00:00Z', 1], ['y27b', '2027-06-01T00:00:00Z', 1]]) {
    await call('POST', '/sessions', { token: a, body: { ...game(id, ['Sa', 'Sb', 'x'], [self(winner, 10)], at(when)), settings: seats } });
  }
  const y = n => `from=${n - 1}-12-31T16:00:00.000Z&to=${n}-12-31T16:00:00.000Z`;   // years in Malaysia (UTC+8)
  const games = async (path, q) => (await call('GET', `${path}?${q}`, { token: a })).data;
  assert.equal((await games('/profile', y(2026))).profile.gamesPlayed, 1);
  assert.equal((await games('/profile', y(2027))).profile.gamesPlayed, 2);
  assert.equal((await games('/profile', y(2028))).profile.gamesPlayed, 0);
  assert.equal((await games('/profile', '')).profile.gamesPlayed, 3);
  assert.equal((await games('/stats', y(2027))).sessionCount, 2);
  assert.equal((await games('/sessions', y(2026))).sessions.length, 1);
  assert.equal((await games('/sessions', y(2027) + '&before=2027-01-15T00:00:00Z')).sessions.length, 1);
  assert.equal((await call('GET', '/profile?from=nope', { token: a })).status, 400);
  assert.equal((await games('/profile/first', '')).firstGameAt, '2026-12-31T15:59:00.000Z');
  const rank = await games('/ranking', y(2027));
  assert.deepEqual(rank.players.map(p => [p.name, p.me, p.gamesPlayed, p.bestStreak]), [['Sb', false, 2, 2], ['Sa', true, 2, 0]]);
  assert.deepEqual(rank.titles.map(x => [x.key, ...x.names]), [['champion', 'Sb'], ['selfDraw', 'Sb'], ['limit', 'Sb'], ['streak', 'Sb']]);
  assert.ok(!JSON.stringify(rank).includes('opponents'));
  assert.equal((await call('GET', '/ranking', { token: stranger })).data.players.length, 0);
});

test('location: optional, private, removable; seasons follow the calendar year', async () => {
  const [a, b, c] = [await register('Pia'), await register('Quin'), await register('Rob')];
  const list = async token => (await call('GET', '/friends', { token })).data;
  const A = await list(a), B = await list(b);
  await call('POST', '/friends', { token: b, body: { code: A.code } });
  await call('POST', `/friends/${(await list(a)).incoming[0].id}/accept`, { token: a });
  const place = { name: 'Ming house', lat: 3.139003, lng: 101.686855 };
  const body = game('pl', ['Pia', 'Quin', 'Rob'], [self(0), self(0), self(1)], Date.UTC(2026, 11, 31, 17));   // already 2027 in Malaysia
  body.settings = { ...settings, place, playerIds: [A.me.userId, B.me.userId, null] };
  assert.equal((await call('POST', '/sessions', { token: a, body })).status, 200);

  const stored = await prisma.gameSession.findUnique({ where: { id: body.id } });
  assert.deepEqual(stored.place, { name: 'Ming house', lat: 3.14, lng: 101.69 });
  assert.ok(!JSON.stringify(stored.settings).includes('Ming'));
  await call('PATCH', `/sessions/${body.id}/share`, { token: a, body: { shared: true } });
  assert.ok(!JSON.stringify((await call('GET', `/watch/${body.id}`)).data).includes('Ming'), 'not in watch links');
  assert.equal((await call('GET', '/sessions', { token: a })).data.sessions[0].place, 'Ming house');
  const mine = (await call('GET', '/profile?season=2027&tz=Asia/Kuala_Lumpur', { token: b })).data.profile;
  assert.deepEqual(mine.places, [{ name: 'Ming house', games: 1, winRate: 33.3, points: 0 }].map(p => ({ ...p, points: mine.netPoints })));
  assert.ok(!JSON.stringify(mine).includes('101.'), 'a friend never gets the position');
  assert.deepEqual((await call('GET', '/places', { token: a })).data.places, [{ name: 'Ming house', lat: 3.14, lng: 101.69 }]);
  assert.deepEqual((await call('GET', '/places', { token: b })).data.places, []);
  assert.equal((await call('PATCH', `/sessions/${body.id}/place`, { token: b, body: { place: null } })).status, 404);
  await call('POST', '/ai/chat', { token: a, body: { message: 'hi' } });
  assert.ok(!lastPrompt.includes('Ming house'), 'not sent to the assistant');

  assert.equal(mine.season.year, 2027); assert.equal(mine.season.total, 9);
  const seasons = tz => call('GET', '/profile/seasons?tz=' + tz, { token: a });
  assert.deepEqual((await seasons('Asia/Kuala_Lumpur')).data.seasons.map(s => s.year), [2027]);
  assert.deepEqual((await seasons('UTC')).data.seasons.map(s => s.year), [2026]);
  assert.equal((await seasons('Nowhere')).status, 400);
  assert.equal((await call('GET', '/profile?season=x', { token: a })).status, 400);
  const ranks = (await call('GET', '/ranking?season=2027', { token: a })).data.players;
  assert.ok(ranks.every(p => p.level === 0 && p.total === 9) && !JSON.stringify(ranks).includes('Ming'));

  assert.equal((await call('PATCH', `/sessions/${body.id}/place`, { token: a, body: { place: null } })).status, 200);
  await call('POST', '/sessions', { token: a, body: { ...body, rounds: [...body.rounds, self(2)] } });
  assert.equal((await prisma.gameSession.findUnique({ where: { id: body.id } })).place, null, 'a removed place stays removed');
  await call('POST', '/sessions', { token: a, body: { ...body, id: body.id + 'b' } });
  assert.equal((await call('DELETE', '/places', { token: a })).data.removed, 1);
  const log = await prisma.activityLog.findMany({ where: { resourceId: { startsWith: body.id } } });
  assert.ok(log.length > 2 && !JSON.stringify(log).includes('Ming house'), 'the permanent log never holds the place');
  assert.equal((await call('GET', '/profile', { token: c })).data.profile.gamesPlayed, 0);
});
