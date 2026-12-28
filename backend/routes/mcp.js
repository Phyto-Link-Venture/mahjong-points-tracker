// Read-only MCP server (streamable HTTP, stateless JSON responses). Uses the same API keys.
const router = require('express').Router();
const prisma = require('../db');
const requireAuth = require('../middleware/requireAuth');
const { wrap } = require('../lib/http');
const { ownerStats, profileFor, totalsOf } = require('../lib/stats');
const release = require('../lib/release');

const summary = s => ({ id: s.id, startedAt: s.startedAt, mode: s.mode, players: s.players, rounds: s.rounds.length, totals: totalsOf(s) });

const TOOLS = {
  get_my_profile: {
    description: 'Your own mahjong stats (win rate, deal-in rate, net points, opponents, recent games) across every scorekeeper who linked you.',
    inputSchema: { type: 'object', properties: {} },
    run: user => profileFor(user.id),
  },
  list_player_stats: {
    description: 'Win rate and other stats for every player in the games you recorded.',
    inputSchema: { type: 'object', properties: {} },
    run: async user => ownerStats(await prisma.gameSession.findMany({ where: { userId: user.id, deletedAt: null } })),
  },
  list_sessions: {
    description: 'Games you recorded, newest first, with final points. Optional player-name search.',
    inputSchema: { type: 'object', properties: { player: { type: 'string' }, limit: { type: 'integer', minimum: 1, maximum: 100 } } },
    run: async (user, { player, limit }) => {
      const all = await prisma.gameSession.findMany({ where: { userId: user.id, deletedAt: null }, orderBy: { startedAt: 'desc' }, take: 500 });
      const q = String(player || '').toLowerCase();
      return all.filter(s => !q || s.players.some(p => p.toLowerCase().includes(q))).slice(0, Math.min(Number(limit) || 20, 100)).map(summary);
    },
  },
  get_session: {
    description: 'One game you recorded, with every round.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
    run: async (user, { id }) => {
      const s = await prisma.gameSession.findFirst({ where: { id: String(id), userId: user.id, deletedAt: null } });
      if (!s) throw new Error('Session not found');
      return { ...summary(s), rounds: s.rounds };
    },
  },
};

router.post('/', requireAuth, wrap(async (req, res) => {
  const { jsonrpc, id, method, params } = req.body || {};
  const fail = (code, message) => res.json({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });
  const ok = result => res.json({ jsonrpc: '2.0', id, result });
  if (jsonrpc !== '2.0' || typeof method !== 'string') return fail(-32600, 'Invalid request');
  if (id === undefined) return res.status(202).end();   // notification

  if (method === 'initialize') {
    return ok({ protocolVersion: params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'mahjong-points', version: release.latest } });
  }
  if (method === 'ping') return ok({});
  if (method === 'tools/list') {
    return ok({ tools: Object.entries(TOOLS).map(([name, t]) => ({ name, description: t.description, inputSchema: t.inputSchema, annotations: { readOnlyHint: true } })) });
  }
  if (method === 'tools/call') {
    const tool = Object.hasOwn(TOOLS, params?.name) ? TOOLS[params.name] : null;
    if (!tool) return fail(-32602, 'Unknown tool');
    try {
      return ok({ content: [{ type: 'text', text: JSON.stringify(await tool.run(req.user, params.arguments || {})) }] });
    } catch (e) {
      return ok({ content: [{ type: 'text', text: e.message === 'Session not found' ? e.message : 'Tool failed' }], isError: true });
    }
  }
  fail(-32601, 'Method not found');
}));
router.get('/', (_, res) => res.status(405).set('Allow', 'POST').end());

module.exports = router;
