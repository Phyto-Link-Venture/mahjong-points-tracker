// Keep identical to backend/lib/fun.js (checked by backend/test/unit.test.js)
// Fun rules shared by the app and the server. They only read rounds: nothing here ever changes a score.
(function (root, factory) {
  const make = typeof module === 'object' && module.exports;
  const FUN = factory(make ? require('./scoring') : root.MJ);
  if (make) module.exports = FUN; else root.FUN = FUN;
})(typeof window !== 'undefined' ? window : globalThis, function (MJ) {
  const isWin = r => r.outcome === 'self' || r.outcome === 'discard';
  function hash(text) {   // FNV-1a with a final mix: the same text always gives the same number
    let h = 2166136261;
    for (const ch of String(text)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); }
    h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13;
    return h >>> 0;
  }

  // Today's fortune: 0 (rest well) to 5 (great luck)
  function fortune(who, day) {
    const h = k => hash(`${k}|${who}|${day}`);
    return { level: [1, 2, 2, 3, 3, 3, 4, 4, 5, 0][h('level') % 10], wind: h('wind') % 4, tile: h('tile') % 34, tip: h('tip') % 10 };
  }

  const kongs = b => (Number(b?.openKongs) || 0) + (Number(b?.closedKongs) || 0) + Object.values(b?.fedKongFeeders || {}).reduce((a, n) => a + (Number(n) || 0), 0);
  const MIN_ROUNDS = 8;   // a match shorter than this gives no mission or guess reward
  const count = (rounds, f) => rounds.filter(f).length;
  function bestRun(rounds, seat) { let run = 0, best = 0; for (const r of rounds.filter(isWin)) { run = r.winnerIdx === seat ? run + 1 : 0; best = Math.max(best, run); } return best; }
  const MISSIONS = {
    self2: [2, (rs, s) => count(rs, r => r.outcome === 'self' && r.winnerIdx === s)],
    ron3: [3, (rs, s) => count(rs, r => r.outcome === 'discard' && r.winnerIdx === s)],
    clean: [1, (rs, s) => (rs.length >= MIN_ROUNDS && !rs.some(r => r.outcome === 'discard' && r.discarderIdx === s) ? 1 : 0)],
    flowers: [4, (rs, s) => rs.reduce((n, r) => n + (Number(r.bonuses?.[s]?.flowers) || 0), 0)],
    bank2: [2, (rs, s, set) => count(rs, (r) => isWin(r) && r.winnerIdx === s && MJ.computeDealerIdx(rs, set, rs.indexOf(r)) === s)],
    run2: [2, (rs, s) => bestRun(rs, s)],
    big: [1, (rs, s, set) => count(rs, r => isWin(r) && r.winnerIdx === s && Number(r.fan) >= (set.maxFan || 10) - 2)],
    early: [1, (rs, s) => count(rs.slice(0, 3), r => isWin(r) && r.winnerIdx === s)],
    kong: [1, (rs, s) => rs.reduce((n, r) => n + kongs(r.bonuses?.[s]), 0)],
    feast: [1, (rs, s, set) => { const t = MJ.computeTotals(rs, set); return rs.length >= MIN_ROUNDS && t[s] > 0 && count(t, v => v > 0) === 1 ? 1 : 0; }],
  };
  function mission(sessionId, seat, rounds, settings) {
    const keys = Object.keys(MISSIONS), key = keys[(hash(`mission|${sessionId}`) + seat * 3) % keys.length], [goal, f] = MISSIONS[key];
    const value = Math.min(goal, f(rounds, seat, settings));
    return { key, goal, value, done: value >= goal };
  }

  // The god of wealth visits about one round in nine. Whoever wins that round gets extra XP.
  const wealth = (sessionId, index) => index > 0 && hash(`wealth|${sessionId}|${index}`) % 9 === 0;
  const XP = { mission: 20, wealth: 10, guess: 10, cap: 80 };
  function bonusOf(session, seat) {
    const settings = { maxFan: 10, ...session.settings, mode: session.mode }, rounds = session.rounds || [];
    if (!settings.fun) return { mission: 0, wealth: 0, guess: 0, xp: 0 };
    const long = rounds.length >= MIN_ROUNDS, totals = MJ.computeTotals(rounds, settings), top = Math.max(...totals);
    const out = { mission: long && mission(session.id, seat, rounds, settings).done ? XP.mission : 0, wealth: 0, guess: 0 };
    rounds.forEach((r, i) => { if (isWin(r) && r.winnerIdx === seat && wealth(session.id, i)) out.wealth += XP.wealth; });
    const pick = settings.guesses?.[seat];
    if (long && Number.isInteger(pick) && totals[pick] === top && totals.filter(v => v === top).length === 1) out.guess = XP.guess;
    out.xp = Math.min(XP.cap, out.mission + out.wealth + out.guess);
    return out;
  }

  // How many decided rounds in a row the dealer of round i had won before it
  function dealerStreak(rounds, settings, i) {
    const dealer = MJ.computeDealerIdx(rounds, settings, i);
    let n = 0;
    for (let k = i - 1; k >= 0 && isWin(rounds[k]) && rounds[k].winnerIdx === dealer; k--) n++;
    return n;
  }
  const leaderOf = totals => { const top = Math.max(...totals); return top > 0 && totals.filter(v => v === top).length === 1 ? totals.indexOf(top) : -1; };
  // What happened in round i, for effects, commentary, the announcer and the newspaper
  function eventOf(rounds, settings, i, sessionId) {
    const r = rounds[i], before = MJ.computeTotals(rounds.slice(0, i), settings), after = MJ.computeTotals(rounds.slice(0, i + 1), settings);
    const dealer = MJ.computeDealerIdx(rounds, settings, i), streak = dealerStreak(rounds, settings, i), win = isWin(r), was = leaderOf(before), now = leaderOf(after);
    return {
      kind: r.outcome, winner: win ? r.winnerIdx : null, loser: r.outcome === 'discard' ? r.discarderIdx : r.outcome === 'penalty' ? r.penaltyIdx : null, fan: Number(r.fan) || 0,
      limit: win && Number(r.fan) >= settings.maxFan, banker: win && r.winnerIdx === dealer && streak >= 1 ? streak + 1 : 0, breaker: win && r.winnerIdx !== dealer && streak >= 3 ? streak : 0,
      leader: now >= 0 && was >= 0 && now !== was ? now : null, wealth: win && !!settings.fun && wealth(sessionId, i), totals: after,
      deltas: MJ.computeDeltas(r, settings, dealer),
    };
  }
  // The lucky koi and the unlucky one at the table right now
  function moods(rounds, N) {
    const recent = rounds.filter(isWin).slice(-6), seats = Array.from({ length: N }, (_, i) => i);
    const wins = seats.map(s => count(recent, r => r.winnerIdx === s)), fed = seats.map(s => count(rounds.slice(-8), r => r.outcome === 'discard' && r.discarderIdx === s));
    const one = (list, min) => { const top = Math.max(...list); return top >= min && list.filter(v => v === top).length === 1 ? list.indexOf(top) : -1; };
    const koi = one(wins, 3), jinx = one(fed, 3);
    return { koi, jinx: jinx === koi ? -1 : jinx };
  }
  const breaksBy = (rounds, settings, seat) => rounds.reduce((n, r, i) => n + (isWin(r) && r.winnerIdx === seat && MJ.computeDealerIdx(rounds, settings, i) !== seat && dealerStreak(rounds, settings, i) >= 3 ? 1 : 0), 0);

  return { hash, fortune, mission, wealth, bonusOf, eventOf, moods, breaksBy, dealerStreak, MISSIONS, XP, MIN_ROUNDS };
});
