// Score progression chart — SVG line chart
function ScoreChart({ players, rounds, settings, playerColors }) {
  if (rounds.length < 2) return null;
  const N = settings.mode;
  const colors = playerColors || MJ.PLAYER_COLORS.slice(0, N);

  // Build running totals per round
  const series = players.map(() => [0]);
  const acc = new Array(N).fill(0);
  rounds.forEach((r, idx) => {
    const d = MJ.computeDeltas(r, settings, MJ.computeDealerIdx(rounds, settings, idx));
    for (let i = 0; i < N; i++) acc[i] += d[i];
    players.forEach((_, i) => series[i].push(acc[i]));
  });

  const MAX_NAME = 9;
  const units = name => [...name].slice(0, MAX_NAME).reduce((n, c) => n + (c.charCodeAt(0) > 0x2e80 ? 1.8 : 1), 0);
  const W = 340, H = 160, PAD_L = 32, PAD_R = 14 + 6.2 * Math.max(...players.map(units)), PAD_T = 12, PAD_B = 20;
  const plotW = W - PAD_L - PAD_R;
  const plotH = H - PAD_T - PAD_B;

  const allVals = series.flat();
  const rawMin = Math.min(...allVals);
  const rawMax = Math.max(...allVals);
  const span = rawMax - rawMin || 1;
  const yMin = rawMin - span * 0.08;
  const yMax = rawMax + span * 0.08;
  const zeroFrac = Math.max(0, Math.min(1, (0 - yMin) / (yMax - yMin)));

  function px(xi) { return PAD_L + (xi / (series[0].length - 1)) * plotW; }
  function py(v)  { return PAD_T + (1 - (v - yMin) / (yMax - yMin)) * plotH; }

  const zeroY = PAD_T + (1 - zeroFrac) * plotH;

  // Round-number ticks that always include zero
  const rough = span / 4, mag = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(v => v >= rough && Number.isInteger(v)) || 1;
  const ticks = [];
  for (let v = Math.ceil(yMin / step) * step; v <= yMax; v += step) ticks.push(v);

  const short = name => ([...name].length > MAX_NAME ? [...name].slice(0, MAX_NAME - 1).join('') + '…' : name);
  // Spread the end labels so close scores do not print on top of each other
  const GAP = 12;
  const order = series.map((pts, i) => ({ i, y: py(pts[pts.length - 1]) })).sort((p, q) => p.y - q.y);
  order.forEach((l, k) => { if (k) l.y = Math.max(l.y, order[k - 1].y + GAP); });
  const overflow = order[order.length - 1].y - (PAD_T + plotH);
  if (overflow > 0) {
    order[order.length - 1].y -= overflow;
    for (let k = order.length - 2; k >= 0; k--) order[k].y = Math.min(order[k].y, order[k + 1].y - GAP);
  }
  const labelY = Object.fromEntries(order.map(l => [l.i, l.y]));

  return (
    <div className="chart-wrap">
      <svg width="100%" viewBox={`0 0 ${W} ${H}`} style={{ display: 'block', overflow: 'visible' }}>
        {/* Zero line */}
        <line x1={PAD_L} y1={zeroY} x2={PAD_L + plotW} y2={zeroY}
          stroke="rgb(var(--lift) / 0.15)" strokeWidth={1} strokeDasharray="4 3" />

        {/* Y axis ticks */}
        {ticks.map((v, i) => {
          const y = py(v);
          return (
            <g key={i}>
              <text x={PAD_L - 4} y={y + 4} textAnchor="end" fontSize={10}
                fill="var(--muted)" fontFamily="monospace">
                {v > 0 ? '+' : ''}{v}
              </text>
            </g>
          );
        })}

        {/* Player lines */}
        {series.map((pts, pi) => {
          const points = pts.map((v, xi) => `${px(xi)},${py(v)}`).join(' ');
          const lastX = px(pts.length - 1);
          const lastY = py(pts[pts.length - 1]);
          return (
            <g key={pi}>
              <polyline points={points} fill="none" stroke={colors[pi]}
                strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" opacity={0.9} />
              {/* End dot */}
              <circle cx={lastX} cy={lastY} r={3} fill={colors[pi]} />
              {/* Name + value label */}
              <text x={lastX + 5} y={labelY[pi] + 3.5} fontSize={10} fill={colors[pi]} style={{ fill: `color-mix(in srgb, ${colors[pi]} var(--name-mix), black)` }}
                fontFamily="monospace" fontWeight="700">
                {short(players[pi])}
              </text>
            </g>
          );
        })}

        {/* X axis round numbers — just first and last */}
        <text x={PAD_L} y={H - 4} textAnchor="middle" fontSize={10} fill="var(--muted)">0</text>
        <text x={PAD_L + plotW} y={H - 4} textAnchor="middle" fontSize={10} fill="var(--muted)">
          {rounds.length}
        </text>
      </svg>
    </div>
  );
}

window.ScoreChart = ScoreChart;
