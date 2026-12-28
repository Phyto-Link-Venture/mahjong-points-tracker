// Keep identical to backend/lib/scoring.js (checked by backend/test/unit.test.js)
// Scoring engine for Malaysian Mahjong (3P + 4P)
// Computes per-player point deltas for a round.
//
// A round = {
//   id, ts,
//   outcome: 'self' | 'discard' | 'draw' | 'penalty',
//   winnerIdx: number | null,
//   discarderIdx: number | null,
//   loserFans: { [idx]: number }   // for pairwise rule (detailed mode)
//   fan: number,                    // winner's fan
//   bonuses: [ {
//     flowers, flies,
//     openKongs,            // pong→kong, each other pays kongOpenPts
//     fedKongs,             // exposed kong completed by a feeder's discard
//     fedKongFeeder,        // idx of feeder (pays kongOpenPts*2); others pay kongOpenPts
//     closedKongs,          // concealed kong, each other pays kongClosedPts
//   } ]
//   penaltyIdx, penaltyPoints,
//   simple: { winnerPays?: { [idx]: pts } } // simple mode override
//   notes
// }
//
// Settings = {
//   mode: 3 | 4,
//   minFan, maxFan,
//   basePoint,             // points per fan
//   dealerDouble: bool,
//   pairwiseLoser: bool,
//   kongOpenPts, kongClosedPts,
//   flowerPts, flyPts,
// }

(function (root, factory) {
  const MJ = factory();
  if (typeof module === 'object' && module.exports) module.exports = MJ;
  else root.MJ = MJ;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  function effectiveFan(fan, settings) {
    return Math.min(Math.max(0, fan), settings.maxFan);
  }

  // Hand-points for a given fan count
  function fanToPoints(fan, settings) {
    const f = effectiveFan(fan, settings);
    return f * settings.basePoint;
  }

  // Returns deltas array (length = mode players)
  function computeDeltas(round, settings, dealerIdx) {
    const N = settings.mode;
    const deltas = new Array(N).fill(0);

    if (round.outcome === 'draw') {
      // Bonus tiles still settle on a draw (flies, kongs, flowers — these are
      // in-game value that already happened regardless of who won).
      applyBonuses(deltas, round, settings, N);
      return deltas;
    }

    if (round.outcome === 'penalty') {
      // penaltyIdx pays each other player penaltyPoints
      const pIdx = round.penaltyIdx;
      const pts = round.penaltyPoints || 0;
      if (pIdx == null) return deltas;
      for (let i = 0; i < N; i++) {
        if (i === pIdx) continue;
        deltas[pIdx] -= pts;
        deltas[i] += pts;
      }
      return deltas;
    }

    // Win
    const w = round.winnerIdx;
    if (w == null) return deltas;

    if (round.simpleMode && round.simple) {
      // Simple mode: directly use winnerPays values
      const wp = round.simple.winnerPays || {};
      for (let i = 0; i < N; i++) {
        if (i === w) continue;
        const v = Number(wp[i] || 0);
        deltas[i] -= v;
        deltas[w] += v;
      }
      return deltas;
    }

    // Detailed (fan-based)
    let basePts = fanToPoints(round.fan, settings);
    // Limit hand (winner reached maxFan) → payout doubles
    const isLimit = Number(round.fan) >= settings.maxFan;
    if (isLimit) basePts *= 2;
    // Cup matches: the hand has its own value, paid by each opponent on a 3-player self-draw (a normal limit hand is 40)
    if (isLimit && Number(round.limitPoints) > 0) basePts = Number(round.limitPoints) / 2;

    const share = settings.discardShare || 'standard';

    if (round.outcome === 'self') {
      // 3P self-draw: each loser pays 2× (4× total); 4P: 1× each (3× total)
      const selfMult = N === 3 ? 2 : 1;
      for (let i = 0; i < N; i++) {
        if (i === w) continue;
        deltas[i] -= basePts * selfMult;
        deltas[w] += basePts * selfMult;
      }
    } else if (round.outcome === 'discard') {
      const d = round.discarderIdx;
      // Discard share rules:
      //  - 'standard'    : discarder 2× · others 1× each
      //  - 'shooter_solo': discarder pays 3× alone (6× on limit hand via basePts doubling), others 0
      for (let i = 0; i < N; i++) {
        if (i === w) continue;
        let pay;
        if (share === 'shooter_solo') {
          pay = (i === d) ? 3 * basePts : 0;
        } else {
          pay = (i === d) ? basePts * 2 : basePts;
        }
        deltas[i] -= pay;
        deltas[w] += pay;
      }
    }

    // Pairwise loser fan compare (detailed only)
    // Rules:
    //  - At least ONE of the two losers must meet minFan for the compare to happen
    //    (if both fall short, neither owes the other — both are "non-paying")
    //  - Limit hand (winner at maxFan) skips pairwise — already getting double payout
    const winnerFan = Number(round.fan);
    if (settings.pairwiseLoser && round.loserFans && winnerFan < settings.maxFan) {
      const losers = [];
      for (let i = 0; i < N; i++) if (i !== w) losers.push(i);
      for (let a = 0; a < losers.length; a++) {
        for (let b = a + 1; b < losers.length; b++) {
          const i = losers[a], j = losers[b];
          const rawI = round.loserFans[i] || 0;
          const rawJ = round.loserFans[j] || 0;
          // Need at least one qualifying loser
          if (rawI < settings.minFan && rawJ < settings.minFan) continue;
          const fi = effectiveFan(rawI, settings);
          const fj = effectiveFan(rawJ, settings);
          if (fi === fj) continue;
          const diffPts = Math.abs(fi - fj) * settings.basePoint;
          if (fi > fj) { deltas[j] -= diffPts; deltas[i] += diffPts; }
          else        { deltas[i] -= diffPts; deltas[j] += diffPts; }
        }
      }
    }

    // Bonus payouts
    applyBonuses(deltas, round, settings, N);

    return deltas;
  }

  // Bonus tile payouts (extracted so draws can use them too)
  // flowers + flies + open kongs + closed kongs (flat, paid by every other player)
  // Fed kongs: feeder pays 2× kongOpenPts, every OTHER non-kong-holder pays 1× kongOpenPts.
  function applyBonuses(deltas, round, settings, N) {
    if (!round.bonuses) return;
    for (let i = 0; i < N; i++) {
      const b = round.bonuses[i] || {};
      const flatPts =
        (b.flowers || 0) * settings.flowerPts +
        (b.flies || 0) * settings.flyPts +
        (b.openKongs || 0) * settings.kongOpenPts +
        (b.closedKongs || 0) * settings.kongClosedPts;
      if (flatPts > 0) {
        for (let j = 0; j < N; j++) {
          if (j === i) continue;
          deltas[i] += flatPts;
          deltas[j] -= flatPts;
        }
      }
      // Per-feeder fed kongs (new format)
      if (b.fedKongFeeders && Object.keys(b.fedKongFeeders).length > 0) {
        for (const [feederStr, count] of Object.entries(b.fedKongFeeders)) {
          const feeder = parseInt(feederStr);
          if (count > 0 && feeder !== i) {
            const pay = 2 * settings.kongOpenPts * count;
            deltas[i] += pay;
            deltas[feeder] -= pay;
          }
        }
      } else {
        // Backward compat: old single-feeder format
        const fedCount = b.fedKongs || 0;
        const feeder = b.fedKongFeeder;
        if (fedCount > 0 && feeder != null && feeder !== i) {
          const pay = 2 * settings.kongOpenPts * fedCount;
          deltas[i] += pay;
          deltas[feeder] -= pay;
        }
      }
    }
  }

  // Dealer rotates each round, starting with index 0 = East
  function dealerForRound(roundNumber, mode) {
    return ((roundNumber - 1) % mode + mode) % mode;
  }

  // Dealer for a given round index (0-based), respecting dealer-hold rule.
  // roundIdx === rounds.length means "next round" (current dealer before recording).
  // Malaysian 3-player: the winner deals next. After a draw it is whoever drew the last tile
  // (round.nextDealerIdx, when recorded); otherwise the dealer stays.
  function computeDealerIdx(rounds, settings, roundIdx) {
    if (settings.mode === 3) {
      let dealer = 0;
      for (const r of rounds.slice(0, roundIdx)) {
        const next = r.outcome === 'self' || r.outcome === 'discard' ? r.winnerIdx : r.outcome === 'draw' ? r.nextDealerIdx : null;
        if (next === 0 || next === 1 || next === 2) dealer = next;
      }
      return dealer;
    }
    if (!settings.dealerHold) return dealerForRound(roundIdx + 1, settings.mode);
    let dealer = 0;
    for (let i = 0; i < roundIdx && i < rounds.length; i++) {
      const r = rounds[i];
      const won = (r.outcome === 'self' || r.outcome === 'discard') && r.winnerIdx === dealer;
      if (!won) dealer = (dealer + 1) % settings.mode;
    }
    return dealer;
  }

  function computeTotals(rounds, settings) {
    const N = settings.mode;
    const totals = new Array(N).fill(0);
    rounds.forEach((r, idx) => {
      const d = computeDeltas(r, settings, computeDealerIdx(rounds, settings, idx));
      for (let i = 0; i < N; i++) totals[i] += d[i];
    });
    return totals;
  }

  // Minimum transactions to settle points into cash
  function calcSettlement(totals, pointValue) {
    const pos = totals.map((pts, i) => ({ i, amt: Math.round(pts * pointValue * 100) / 100 }));
    const debtors = pos.filter(p => p.amt < 0).sort((a, b) => a.amt - b.amt).map(p => ({ ...p }));
    const creditors = pos.filter(p => p.amt > 0).sort((a, b) => b.amt - a.amt).map(p => ({ ...p }));
    const txns = [];
    let di = 0, ci = 0;
    while (di < debtors.length && ci < creditors.length) {
      const pay = Math.min(-debtors[di].amt, creditors[ci].amt);
      if (pay >= 0.005) txns.push({ from: debtors[di].i, to: creditors[ci].i, amount: Math.round(pay * 100) / 100 });
      debtors[di].amt += pay;
      creditors[ci].amt -= pay;
      if (Math.abs(debtors[di].amt) < 0.005) di++;
      if (Math.abs(creditors[ci].amt) < 0.005) ci++;
    }
    return txns;
  }

  // Player color palette — 8 distinct colors that read well on dark felt
  const PLAYER_COLORS = ['#f4c430','#e05c5c','#5c9be0','#5ce08a','#b878e0','#e0965c','#5ce0d0','#e05caa'];

  // The dealer is always East (0); the next player in turn is South (1), and so on
  function seatWind(playerIdx, dealerIdx, mode) {
    return (playerIdx - dealerIdx + mode) % mode;
  }

  // What one match offers for the records board. seat null = the whole table's record.
  function matchRecords(rounds, settings) {
    const N = settings.mode, at = new Array(N).fill(0), low = new Array(N).fill(0), run = new Array(N).fill(0), selfs = new Array(N).fill(0);
    const top = {};
    const offer = (key, value, seat) => { if (!top[key] || value > top[key].value) top[key] = { key, value, seat }; };
    rounds.forEach((r, idx) => {
      computeDeltas(r, settings, computeDealerIdx(rounds, settings, idx)).forEach((v, i) => {
        at[i] += v || 0; low[i] = Math.min(low[i], at[i]);
        offer('round', v || 0, i);
      });
      if (r.outcome !== 'self' && r.outcome !== 'discard') return;
      for (let i = 0; i < N; i++) run[i] = i === r.winnerIdx ? run[i] + 1 : 0;
      offer('run', run[r.winnerIdx], r.winnerIdx);
      if (r.outcome === 'self') offer('selfs', ++selfs[r.winnerIdx], r.winnerIdx);
    });
    at.forEach((v, i) => { offer('match', v, i); if (v > 0) offer('comeback', -low[i], i); });
    offer('long', rounds.length, null);
    return Object.values(top);
  }

  return { matchRecords, seatWind, computeDeltas, computeTotals, dealerForRound, computeDealerIdx, calcSettlement, fanToPoints, effectiveFan, PLAYER_COLORS };
});
