// The score screen, drawn as different scenes. Every scene gets the same data and fills a 390 x 500 drawing.
// Fixed artwork is an HTML string (only numbers and checked colours go in). Names and scores are React text.
const { useState: useStateSC, useEffect: useEffectSC } = React;

const SCENES = ['classic', 'people', 'dragon', 'lion', 'lantern', 'mountain', 'masks', 'packets', 'table', 'tiles', 'chips', 'race'];
const GOOD = '#14663c', BAD = '#b3261e', GOLD = '#ffd766', IVORY = '#fff6e2', INK = '#1d1a14';
const safeColor = (c, i) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : MJ.PLAYER_COLORS[i]);
const mix = (hex, to, f) => '#' + [1, 3, 5].map(k => Math.round(parseInt(hex.slice(k, k + 2), 16) * (1 - f) + parseInt(to.slice(k, k + 2), 16) * f).toString(16).padStart(2, '0')).join('');
const pts = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v);
const each = (n, f) => Array.from({ length: n }, (_, k) => f(k)).join('');

const Art = ({ html }) => <g dangerouslySetInnerHTML={{ __html: html }} />;
const Move = ({ x = 0, y = 0, s = 1, children }) => <g className="scene-move" style={{ transform: `translate(${x}px, ${y}px) scale(${s})` }}>{children}</g>;
function Txt({ x = 0, y = 0, size = 15, fill, mono, serif, bold = true, anchor = 'middle', children }) {
  return <text x={x} y={y} fontSize={size} fill={fill} textAnchor={anchor} fontWeight={bold ? 700 : 400} fontFamily={`var(--${mono ? 'mono' : serif ? 'serif' : 'sans'})`}>{children}</text>;
}
// Shorten a name to a width counted in letters (a Chinese character counts as about two)
function fit(name, max) {
  const size = s => [...s].reduce((n, ch) => n + (ch.charCodeAt(0) > 0x2e80 ? 1.8 : 1), 0);
  if (size(name) <= max) return name;
  const out = [...name];
  while (out.length > 1 && size(out.join('')) > max - 1.5) out.pop();
  return out.join('').trim() + '…';
}
const scoreSize = (v, size) => size * Math.min(1, 3.4 / pts(v).length);

// A player's own flag, name and golden version. Only checked values are used: the flag and name are React text.
const lookOf = (d, i, kind) => { const l = d.looks?.[i]; return l ? { flag: l.flag, name: l.name, gold: l.gold && l.tier?.[kind] } : {}; };
const Flag = ({ x, y, text, color }) => (text ? <g transform={`translate(${x} ${y})`}><path d="M0 0V-46" stroke="#5a3a1a" strokeWidth={3} /><path d="M1 -46H31L25 -33L31 -20H1Z" fill={color} stroke={GOLD} strokeWidth={2} /><Txt x={14} y={-27} size={17} serif fill="#fff">{[...text][0]}</Txt></g> : null);
const SPARK = pts2 => pts2.map(([x, y, r]) => `<path class="scene-spark" d="M${x} ${y - r}L${x + r * 0.25} ${y - r * 0.25}L${x + r} ${y}L${x + r * 0.25} ${y + r * 0.25}L${x} ${y + r}L${x - r * 0.25} ${y + r * 0.25}L${x - r} ${y}L${x - r * 0.25} ${y - r * 0.25}Z" fill="#fff3b8"/>`).join('');
const GOLD_BOAT = `<path d="M4 6H150C158 4 160 -8 158 -18C158 -30 168 -38 180 -34L172 -8C172 22 160 38 138 38H40C20 38 8 24 4 6Z" fill="none" stroke="#ffc93c" stroke-width="5"/>${SPARK([[30, 30, 8], [120, 26, 9], [205, -56, 9], [-16, -36, 7]])}`;
const GOLD_LION = `<path d="M-46 0C-52 -44 -26 -62 0 -62C26 -62 52 -44 46 0C44 16 -44 16 -46 0Z" fill="none" stroke="#ffc93c" stroke-width="6"/>${SPARK([[-48, -50, 9], [50, -54, 10], [36, 44, 8], [-34, 40, 7]])}`;
const GOLD_MASK = `<path d="M-54 -34C-56 -78 56 -78 54 -34C56 20 36 72 0 78C-36 72 -56 20 -54 -34Z" fill="none" stroke="#ffc93c" stroke-width="5"/><path d="M-34 -78L-40 -104L-18 -90L0 -114L18 -90L40 -104L34 -78Z" fill="#ffc93c" stroke="#a8720f" stroke-width="2"/>${SPARK([[-50, 30, 8], [52, 24, 9], [0, -96, 7]])}`;
function Seat({ d, i, children }) {
  if (!d.onPick) return <g>{children}</g>;
  return (
    <g role="button" tabIndex={0} className="scene-seat" aria-label={`${d.winds[i]} ${d.names[i]} ${pts(d.totals[i])}. ${d.t.scTap}`} onClick={() => d.onPick(i)}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); d.onPick(i); } }}>{children}</g>
  );
}
// Wind, name and score on a small card; x, y is the middle of its top edge
function Plate({ d, i, x = 0, y = 0, w = 104, size = 28, bg = '#fff6e2', fg = INK, accent = BAD, good = GOOD, bad = BAD, line, name = true }) {
  const v = d.totals[i], h = size + 36;
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect x={-w / 2} y={3} width={w} height={h} rx={14} fill="#000" opacity={0.25} />
      <rect x={-w / 2} width={w} height={h} rx={14} fill={bg} stroke={i === d.dealer ? accent : line || 'none'} strokeWidth={i === d.dealer ? 2 : 1} />
      {name && <text y={20} textAnchor="middle" fontSize={14} fontWeight={600} fill={fg} fontFamily="var(--sans)"><tspan fontFamily="var(--serif)" fill={accent}>{d.winds[i]}</tspan> {fit(d.names[i], (w - 28 - (i === d.dealer ? 18 : 0)) / 7)}{i === d.dealer && <tspan fill={accent}> {d.t.scDealer}</tspan>}</text>}
      <Txt y={24 + size * 0.86} size={scoreSize(v, size)} mono fill={v > 0 ? good : v < 0 ? bad : fg}>{pts(v)}</Txt>
    </g>
  );
}
const TILE_BACK = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="#2f9a6e"/><rect x="${x}" y="${y + h * 0.7}" width="${w}" height="${h * 0.3}" fill="#f4ead4"/>`;
const wallRow = (cx, y, n) => each(n, k => TILE_BACK(cx - n * 7.5 + k * 15, y, 14, 18));
const DARK = { bg: '#0b2113', fg: '#f7f1e3', accent: '#e9b850', good: '#7fdc80', bad: '#ff8d7f', line: '#3f5f48' };

// ---------- 龙舟: the further ahead, the more points ----------
const boat = (k, dk) => `<ellipse cx="88" cy="40" rx="104" ry="7" fill="#fff" opacity="0.45"/><path d="M12 12C2 6 -8 -8 -4 -24C-12 -18 -20 -20 -22 -28C-14 -44 6 -34 8 -18C10 -6 16 2 26 6Z" fill="${dk}"/>${each(5, j => `<g transform="translate(${44 + j * 19} -8)"><path d="M-8 14C-8 2 8 2 8 14Z" fill="${j % 2 ? '#ffe3b0' : '#fffaf0'}"/><circle cx="2" cy="-3" r="6" fill="#e9b98c"/><path d="M-4 -5C-4 -12 8 -12 8 -5Z" fill="${dk}"/><g class="scene-row"><path d="M4 4L-7 34" stroke="#6b3f1d" stroke-width="3" stroke-linecap="round"/><path d="M-6 30L-12 42" stroke="#a5652e" stroke-width="7" stroke-linecap="round"/></g></g>`)}
<path d="M4 6H150C158 4 160 -8 158 -18C158 -30 168 -38 180 -34L172 -8C172 22 160 38 138 38H40C20 38 8 24 4 6Z" fill="${k}"/><path d="M8 20C14 32 24 38 40 38H138C154 38 164 28 169 14C140 26 60 28 8 20Z" fill="${dk}" opacity="0.55"/>${each(9, j => `<path d="M${24 + j * 13} 18a6.5 6.5 0 0 0 13 0" fill="none" stroke="${GOLD}" stroke-width="1.8"/>`)}
<path d="M160 -26C150 -34 148 -46 152 -54C156 -46 162 -42 168 -42C168 -52 174 -60 184 -62C180 -54 182 -48 186 -44C200 -44 214 -36 218 -26C212 -24 204 -24 198 -24L210 -14C200 -8 184 -10 176 -18Z" fill="${k}"/><path d="M198 -24L216 -25L210 -14Z" fill="#7d1510"/><path d="M160 -26C156 -18 156 -8 160 2L168 -4L170 6L176 -6C172 -12 172 -18 176 -18Z" fill="${GOLD}"/><circle cx="190" cy="-35" r="5" fill="#fff"/><circle cx="191.5" cy="-35" r="2.5" fill="${INK}"/><path d="M214 -30C224 -34 228 -26 224 -20" fill="none" stroke="${GOLD}" stroke-width="2.5" stroke-linecap="round"/>`;
function Dragon({ d }) {
  const lane = 420 / d.N, s = d.N === 3 ? 1 : 0.74, right = 372 - 228 * s;
  const waves = each(Math.ceil(420 / 38), k => `<path d="M-20 ${104 + k * 38}${'q12 -9 24 0t24 0'.repeat(9)}" fill="none" stroke="#fff" stroke-width="3" opacity="0.3"/>`);
  return <>
    <Art html={`<rect width="390" height="500" fill="#fde9c4"/><circle cx="318" cy="32" r="19" fill="${GOLD}"/><path d="M0 60C40 20 80 28 116 52C150 8 200 4 244 46C284 18 340 20 390 58V90H0Z" fill="#7fc4b2"/><path d="M0 72C60 48 120 52 170 72C230 48 320 50 390 74V90H0Z" fill="#4aa08d"/><rect y="80" width="390" height="420" fill="#1f8582"/><rect y="290" width="390" height="210" fill="#0e6a70" opacity="0.5"/>${waves}${each(d.N - 1, k => `<path d="M0 ${80 + lane * (k + 1)}H390" stroke="#fff" stroke-width="3" stroke-dasharray="4 14" stroke-linecap="round" opacity="0.8"/>`)}<path d="M377 80V500" stroke="#fffaf0" stroke-width="4"/>${each(24, j => `<path d="M379 ${80 + j * 18}H390V${98 + j * 18}H379Z" fill="${j % 2 ? '#fffaf0' : BAD}"/>`)}`} />
    {d.names.map((n, i) => {
      const top = 80 + lane * i, v = d.totals[i];
      return <Seat key={i} d={d} i={i}>
        <rect y={top} width={370} height={lane} fill="transparent" />
        <Move x={26 + d.at(v) * (right - 26)} y={top + lane - 50 * s} s={s}>{(() => { const l = lookOf(d, i, 'boat'); return <><Flag x={22} y={2} text={l.flag} color={mix(d.colors[i], '#200c08', 0.45)} /><Art html={boat(d.colors[i], mix(d.colors[i], '#200c08', 0.38)) + (l.gold ? GOLD_BOAT : '')} />{l.name && <text x={86} y={24} textAnchor="middle" fontSize={13} fontWeight={700} fontFamily="var(--serif)" fill="#fff" stroke="#200c08" strokeWidth={3} paintOrder="stroke">{l.name}</text>}</>; })()}</Move>
        <g transform={`translate(10 ${top + 6})`}>
          <rect width={i === d.dealer ? 176 : 160} height={30} rx={15} fill="#fffaf0" />
          <Txt x={18} y={21} size={16} serif fill={BAD}>{d.winds[i]}</Txt>
          <Txt x={32} y={20} size={14} anchor="start" fill="#10312f">{fit(n, 8)}</Txt>
          {i === d.dealer && <Txt x={100} y={20} size={13} serif fill={BAD}>{d.t.scDealer}</Txt>}
          <Txt x={i === d.dealer ? 166 : 150} y={22} size={scoreSize(v, 20)} mono anchor="end" fill={v > 0 ? GOOD : v < 0 ? BAD : INK}>{pts(v)}</Txt>
        </g>
      </Seat>;
    })}
  </>;
}

// ---------- 醒狮: the higher the pole, the more points ----------
const fur = (points, r) => points.map(([a, b]) => `<circle cx="${a}" cy="${b}" r="${r}" fill="${IVORY}"/>`).join('');
function lion(k, dk) {
  const legs = [-20, 22].map(a => `<path d="M${a} 40V72" stroke="${k}" stroke-width="14"/><path d="M${a - 9} 60H${a + 9}" stroke="${IVORY}" stroke-width="7" stroke-linecap="round"/><path d="M${a - 9} 74H${a + 8}" stroke="${INK}" stroke-width="8" stroke-linecap="round"/>`).join('');
  const half = f => `<g transform="scale(${f} 1)"><path d="M30 -34C44 -52 58 -44 54 -28C50 -18 40 -20 34 -24Z" fill="${dk}"/>${fur([[52, -40], [57, -32], [54, -23]], 5)}<path d="M8 -26C16 -36 34 -34 38 -20C30 -26 18 -26 8 -20Z" fill="#fffaf0"/><circle cx="22" cy="-12" r="12" fill="#fff" stroke="${INK}" stroke-width="2"/><circle cx="20" cy="-11" r="5.5" fill="${INK}"/><circle cx="22" cy="-13" r="1.8" fill="#fff"/><path d="M30 4C40 0 46 -8 46 -16" fill="none" stroke="${GOLD}" stroke-width="3" stroke-linecap="round"/></g>`;
  return `${legs}<path d="M-34 0C-44 30 -34 54 -26 56H28C38 54 46 30 34 0Z" fill="${dk}"/>${fur([[-28, 55], [-17, 57], [-6, 58], [5, 58], [16, 57], [27, 55]], 6)}<path d="M-46 0C-52 -44 -26 -62 0 -62C26 -62 52 -44 46 0C44 16 -44 16 -46 0Z" fill="${k}"/><path d="M-8 -60C-12 -76 -4 -86 4 -90C2 -80 10 -72 8 -60Z" fill="${GOLD}"/>${fur([[-30, -54], [-20, -60], [20, -60], [30, -54]], 5)}<circle cx="0" cy="-42" r="9" fill="#e6f4ff" stroke="${GOLD}" stroke-width="3"/>${half(1)}${half(-1)}<path d="M-34 10C-30 40 30 40 34 10Z" fill="#7d1510"/><path d="M-22 12H22V18H-22Z" fill="#fff"/><path d="M-10 28C-6 22 6 22 10 28C6 34 -6 34 -10 28Z" fill="#ff8f80"/>${fur([[-40, 8], [-31, 10], [-21, 11], [-11, 11], [0, 11], [11, 11], [21, 11], [31, 10], [40, 8]], 6)}${fur([[-28, 31], [-18, 37], [-6, 40], [6, 40], [18, 37], [28, 31]], 6)}<ellipse cx="0" cy="-1" rx="12" ry="8" fill="${GOLD}" stroke="${dk}" stroke-width="2"/><circle cx="-4" cy="0" r="2" fill="${dk}"/><circle cx="4" cy="0" r="2" fill="${dk}"/>`;
}
const smallLantern = (x, y) => `<path d="M${x} 0V${y}" stroke="${GOLD}" stroke-width="2"/><ellipse cx="${x}" cy="${y + 14}" rx="16" ry="14" fill="#d9322a"/><ellipse cx="${x}" cy="${y + 14}" rx="7" ry="14" fill="none" stroke="${GOLD}" stroke-width="1.5"/><path d="M${x - 7} ${y}H${x + 7}M${x - 7} ${y + 28}H${x + 7}" stroke="${GOLD}" stroke-width="4"/><path d="M${x} ${y + 30}V${y + 44}" stroke="${GOLD}" stroke-width="3"/>`;
const POLE = `<rect x="-30" y="4" width="60" height="420" fill="#a8322a"/><rect x="10" y="4" width="20" height="420" fill="#000" opacity="0.22"/>${each(5, k => `<rect x="-30" y="${106 + k * 60}" width="60" height="8" fill="${GOLD}"/>`)}<ellipse cy="4" rx="40" ry="10" fill="${GOLD}"/><ellipse cy="1" rx="40" ry="10" fill="${BAD}"/>`;
const GREENS = `<path d="M0 -300V-14" stroke="${GOLD}" stroke-width="3"/><path d="M0 14C-24 11 -27 -8 -16 -14C-11 -22 11 -22 16 -14C27 -8 24 11 0 14Z" fill="#4fa64a"/><path d="M0 14C-11 6 -11 -10 0 -18C11 -10 11 6 0 14Z" fill="#a8d86c"/><rect x="-7" y="11" width="14" height="20" rx="2" fill="#f2463a" stroke="${GOLD}" stroke-width="2"/>`;
function Lion({ d }) {
  const col = 390 / d.N, s = d.N === 3 ? 0.95 : 0.7, high = 62 + 164 * s, low = 408;
  const top = i => low - d.at(d.totals[i]) * (low - high), x = i => col * (i + 0.5);
  return <>
    <Art html={`<rect width="390" height="500" fill="#5e1217"/><rect width="390" height="230" fill="#8a1c1f" opacity="0.6"/><g fill="#7a1a20"><path d="M-10 196C40 188 60 166 72 146H318C330 166 350 188 400 196V212H-10Z"/><rect x="40" y="212" width="18" height="260"/><rect x="332" y="212" width="18" height="260"/><path d="M60 66C90 60 104 46 110 32H280C286 46 300 60 330 66V78H60Z"/><rect x="96" y="78" width="198" height="70"/></g>${smallLantern(26, 22)}${smallLantern(364, 22)}`} />
    {d.leader >= 0 && <Move x={x(d.leader)} y={top(d.leader) - 164 * s - 26}><Art html={GREENS} /></Move>}
    {d.names.map((_, i) => <Seat key={i} d={d} i={i}>
      <Move x={x(i)} y={top(i)}>
        <Art html={POLE} />
        <g transform={`translate(0 ${-76 * s}) scale(${s})`}><g className={i === d.leader ? 'scene-hop' : ''}><Flag x={34} y={-6} text={lookOf(d, i, 'lion').flag} color={mix(d.colors[i], '#3a0508', 0.5)} /><Art html={lion(d.colors[i], mix(d.colors[i], '#3a0508', 0.35)) + (lookOf(d, i, 'lion').gold ? GOLD_LION : '')} /></g></g>
        {lookOf(d, i, 'lion').name && <Txt y={101} size={Math.min(13, 54 / [...lookOf(d, i, 'lion').name].length)} serif fill={GOLD}>{lookOf(d, i, 'lion').name}</Txt>}
        <Plate d={d} i={i} y={18} w={Math.min(118, col - 6)} size={d.N === 3 ? 30 : 24} />
      </Move>
    </Seat>)}
    <rect y={486} width={390} height={14} fill="#2a070b" />
  </>;
}

// ---------- 花灯: higher and brighter means winning ----------
function Lanterns({ d }) {
  const col = 390 / d.N, r = d.N === 3 ? 60 : 45, h = r * 0.86;
  return <>
    <Art html={`<defs><linearGradient id="sc-dusk" x2="0" y2="1"><stop stop-color="#141a44"/><stop offset="1" stop-color="#43306a"/></linearGradient><radialGradient id="sc-glow"><stop stop-color="#ffb84d" stop-opacity="0.8"/><stop offset="1" stop-color="#ffb84d" stop-opacity="0"/></radialGradient></defs><rect width="390" height="500" fill="url(#sc-dusk)"/>${each(34, j => `<circle cx="${(j * 83) % 390}" cy="${(j * 47) % 330 + 30}" r="${1 + (j % 2) * 0.7}" fill="#fff3d6" opacity="0.7"/>`)}<path d="M0 500V430C20 426 34 414 40 400H128C134 414 146 424 164 430V456C180 452 192 440 198 430H300C306 440 318 448 334 452V416C350 412 360 402 366 392H390V500Z" fill="#0a0f24"/>${[[58, 440], [84, 440], [110, 440], [222, 462], [250, 462], [278, 462], [366, 430]].map(([x, y]) => `<rect x="${x}" y="${y}" width="11" height="15" fill="#ffb35c"/>`).join('')}<rect x="-5" y="8" width="400" height="9" rx="4" fill="#7a5a2a"/>`} />
    {d.names.map((n, i) => {
      const v = d.totals[i], a = d.at(v);
      return <Seat key={i} d={d} i={i}>
        <Move x={col * (i + 0.5)} y={372 - a * (372 - 42 - h)}>
          <circle r={r * 1.9} fill="url(#sc-glow)" opacity={0.2 + a * 0.8} />
          <Art html={`<path d="M0 -440V${-h - 12}" stroke="#d9a72f" stroke-width="2"/><rect x="${-r * 0.42}" y="${-h - 12}" width="${r * 0.84}" height="14" rx="4" fill="#d9a72f"/><ellipse rx="${r}" ry="${h}" fill="${mix('#74181a', '#d92d23', a)}"/><ellipse rx="${r * 0.8}" ry="${h}" fill="none" stroke="#ffb35c" stroke-width="1.5" opacity="0.4"/><rect x="${-r * 0.42}" y="${h - 2}" width="${r * 0.84}" height="14" rx="4" fill="#d9a72f"/>${each(5, k => `<path d="M${(k - 2) * r * 0.13} ${h + 12}V${h + 38}" stroke="#ffb35c" stroke-width="2.5"/>`)}<circle cy="${-h - 5}" r="4.5" fill="${d.colors[i]}" stroke="#fff3d6" stroke-width="1.5"/>`} />
          <text y={-12} textAnchor="middle" fontSize={14} fontWeight={600} fill="#fff" fontFamily="var(--sans)"><tspan fill={GOLD} fontFamily="var(--serif)">{d.winds[i]}</tspan> {fit(n, (r - 12) / 6.2)}</text>
          <Txt y={r * 0.38} size={scoreSize(v, r * 0.62)} mono fill={v > 0 ? '#ffe9b0' : '#fff'}>{pts(v)}</Txt>
          {i === d.dealer && <Txt y={r * 0.38 + 18} size={13} serif fill={GOLD}>{d.t.scDealer}</Txt>}
        </Move>
      </Seat>;
    })}
  </>;
}

// ---------- 山水: a peak each, the clouds are 0 ----------
const climber = k => `<path d="M0 2V-56" stroke="#17302c" stroke-width="3"/><path d="M1 -56C14 -62 24 -48 38 -55V-32C24 -25 14 -39 1 -33Z" fill="${k}" stroke="#17302c" stroke-width="1"/><path d="M-24 4C-24 -18 -6 -18 -6 4Z" fill="${k}"/><circle cx="-15" cy="-20" r="8" fill="#e9b98c"/><path d="M-29 -22L-15 -36L-1 -22Z" fill="#c99a4a"/>`;
function Mountains({ d }) {
  const col = 390 / d.N, high = 86, low = 372, y = v => low - d.at(v) * (low - high), zero = Math.min(456, y(0) + 34);
  const cloud = `<path d="M-10 0C60 -22 110 12 180 -6C250 -24 320 10 400 -8V26C320 42 250 16 180 32C110 44 50 16 -10 34Z" fill="#f4f6f0" opacity="0.94"/>`;
  return <>
    <Art html={`<defs><linearGradient id="sc-ink" x2="0" y2="1"><stop stop-color="#1f4a44"/><stop offset="1" stop-color="#9cb9b0"/></linearGradient></defs><rect width="390" height="500" fill="#ece8d8"/><circle cx="48" cy="44" r="24" fill="#d0342c"/><path d="M96 34q8 -8 14 0q6 -8 14 0M122 54q6 -6 11 0q5 -6 11 0" fill="none" stroke="#17302c" stroke-width="2.5" stroke-linecap="round"/><path d="M-10 330C40 200 70 180 96 210C130 130 160 240 190 260C230 160 300 90 400 210V500H-10Z" fill="#c3d3cc"/>`} />
    {d.names.map((_, i) => <Move key={i} x={col * (i + 0.5)} y={y(d.totals[i])}><Art html={`<path d="M0 0C-12 40 -26 80 -40 140C-56 220 -84 320 -96 440H96C82 330 54 210 38 134C26 78 12 44 0 0Z" fill="url(#sc-ink)"/><path d="M0 0C-8 44 -14 90 -28 130C-6 122 -10 170 -22 220C40 190 30 110 0 0Z" fill="#0f2e2a" opacity="0.4"/>`} /></Move>)}
    <Move y={zero}><Art html={cloud} /><Txt x={8} y={20} size={13} anchor="start" fill="#17302c">{d.t.scZero}</Txt></Move>
    {d.names.map((_, i) => <Seat key={i} d={d} i={i}><Move x={col * (i + 0.5)} y={y(d.totals[i])}><Art html={climber(d.colors[i])} /><Plate d={d} i={i} y={12} w={Math.min(118, col - 6)} size={d.N === 3 ? 30 : 24} bg="#fbfcf8" fg="#17302c" /></Move></Seat>)}
  </>;
}

// ---------- 脸谱: big numbers, leader on top ----------
const BROWS = [
  (r, w) => `<path d="M4 -58C22 -66 44 -48 46 -24C34 -40 18 -42 4 -34Z" fill="${INK}"/><path d="M7 -8C16 -26 40 -26 48 -14C42 4 18 8 7 -8Z" fill="${w}"/><path d="M10 -9C20 -20 36 -20 44 -13C36 -2 18 -2 10 -9Z" fill="${INK}"/><path d="M12 22C26 14 44 14 50 0C52 24 38 44 22 42Z" fill="${r}"/>`,
  (r, w) => `<path d="M6 -26C16 -50 40 -58 50 -40C38 -42 22 -32 12 -18Z" fill="${INK}"/><path d="M9 -10C22 -20 38 -18 46 -10C36 -2 20 -2 9 -10Z" fill="${INK}"/><circle cx="28" cy="-10" r="4.5" fill="${w}"/><path d="M10 14C22 10 36 18 40 34C28 28 18 28 8 32Z" fill="${r}"/>`,
  (r, w) => `<path d="M4 -64C24 -62 46 -40 50 -14C38 -30 18 -34 4 -26Z" fill="${w}"/><path d="M8 -12C18 -30 44 -30 50 -8C40 8 16 8 8 -12Z" fill="${INK}"/><path d="M14 -11C24 -19 36 -18 42 -10C34 -3 22 -4 14 -11Z" fill="${w}"/><path d="M46 8C48 30 34 54 14 60C22 44 24 26 46 8Z" fill="${INK}"/>`,
  (r, w) => `<path d="M4 -40C14 -60 40 -62 48 -30C38 -44 20 -40 8 -24Z" fill="${w}"/><path d="M8 -10C20 -28 40 -24 50 -12C40 4 20 6 8 -10Z" fill="${INK}"/><circle cx="28" cy="-11" r="5" fill="${w}"/><path d="M14 16C30 6 46 12 48 4C48 26 30 34 14 28Z" fill="${INK}"/>`,
];
function mask(i, k, happy) {
  const r = mix(k, '#5a0a08', 0.72), half = BROWS[i % 4](r, '#fff');
  return `<path d="M-56 -46C-50 -92 50 -92 56 -46C36 -66 -36 -66 -56 -46Z" fill="#17233f"/>${[[-46, -62, GOLD], [-26, -78, '#ff8fb0'], [0, -84, GOLD], [26, -78, '#ff8fb0'], [46, -62, GOLD]].map(([a, b, q]) => `<circle cx="${a}" cy="${b}" r="7" fill="${q}"/>`).join('')}<path d="M-54 -34C-56 -78 56 -78 54 -34C56 20 36 72 0 78C-36 72 -56 20 -54 -34Z" fill="${k}" stroke="${INK}" stroke-width="1.5"/><path d="M0 -70C8 -50 6 -30 0 -20C-6 -30 -8 -50 0 -70Z" fill="${r}"/>${half}<g transform="scale(-1 1)">${half}</g><path d="M-8 18C-4 -4 4 -4 8 18C4 24 -4 24 -8 18Z" fill="#fff" opacity="0.85"/><path d="${happy ? 'M-16 44C-6 58 6 58 16 44C8 62 -8 62 -16 44Z' : 'M-16 56C-6 44 6 44 16 56C8 62 -8 62 -16 56Z'}" fill="#7d1510"/>`;
}
function Masks({ d }) {
  const first = d.N === 3 ? 200 : 164, rest = (500 - first) / (d.N - 1);
  return <>{d.names.map((n, i) => {
    const place = d.order.indexOf(i), h = place ? rest : first, top = place ? first + rest * (place - 1) : 0;
    const v = d.totals[i], left = place % 2 === 0, s = (h - 14) / 172, size = scoreSize(v, h * 0.4), tx = left ? 148 : 24;
    return <Seat key={i} d={d} i={i}>
      <Move y={top}>
        <rect width={390} height={h} fill={mix(d.colors[i], '#ffffff', 0.45)} /><rect width={390} height={4} y={h - 4} fill="#fffaf0" />
        <g transform={`translate(${left ? 76 : 314} ${h / 2 + 8 * s}) scale(${s})`}><Art html={mask(i, d.colors[i], v >= 0) + (lookOf(d, i, 'mask').gold ? GOLD_MASK : '')} /></g>
        <Txt x={tx} y={h / 2 - size * 0.42} size={place ? 18 : 22} serif anchor="start" fill={INK}>{d.winds[i]} · {fit(n, 12)}{i === d.dealer ? ` · ${d.t.scDealer}` : ''}</Txt>
        <Txt x={tx - 3} y={h / 2 + size * 0.5} size={size} mono anchor="start" fill={INK}>{pts(v)}</Txt>
        <Txt x={tx} y={h / 2 + size * 0.5 + 20} size={13} bold={false} anchor="start" fill={INK}>{d.t.scWon.replace('{n}', d.wins[i].length)}{d.deltas ? ` · ${d.t.scLast} ${pts(d.deltas[i])}` : ''}</Txt>
      </Move>
    </Seat>;
  })}</>;
}

// ---------- 红包: the leader gets the big one and the gold ----------
const coin = (x, y) => `<g transform="translate(${x} ${y})"><circle r="13" cy="3" fill="#a8720f"/><circle r="13" fill="#ffc93c"/><circle r="9.5" fill="none" stroke="#a8720f" stroke-width="1.5"/><rect x="-4" y="-4" width="8" height="8" fill="#a8720f"/></g>`;
const GOLDS = `${coin(-92, 0)}${coin(-68, 10)}${coin(92, 0)}${coin(68, 10)}<g transform="translate(0 6)"><path d="M-40 -10C-36 20 36 20 40 -10C24 2 -24 2 -40 -10Z" fill="#e0a01e"/><ellipse cy="-5" rx="19" ry="14" fill="${GOLD}"/><path d="M-40 -10C-24 2 24 2 40 -10C30 9 -30 9 -40 -10Z" fill="#ffc93c"/></g>`;
const envelope = (w, h, a, b, k) => `<rect x="${-w / 2 + 4}" y="7" width="${w}" height="${h}" rx="12" fill="#5a0a08" opacity="0.35"/><rect x="${-w / 2}" width="${w}" height="${h}" rx="12" fill="${a}"/><path d="M${-w / 2} 14A14 14 0 0 1 ${-w / 2 + 14} 0H${w / 2 - 14}A14 14 0 0 1 ${w / 2} 14V${h * 0.2}C${w / 4} ${h * 0.38} ${-w / 4} ${h * 0.38} ${-w / 2} ${h * 0.2}Z" fill="${b}"/><rect x="${-w / 2 + 6}" y="6" width="${w - 12}" height="${h - 12}" rx="8" fill="none" stroke="#ffc93c" stroke-width="1.5" opacity="0.7"/><circle cy="${h * 0.3}" r="${w * 0.18}" fill="#ffc93c"/><circle cy="${h * 0.3}" r="${w * 0.18 - 4}" fill="none" stroke="#a8720f" stroke-width="1.5"/><rect x="-16" y="${h - 16}" width="32" height="6" rx="3" fill="${k}" stroke="#ffe9b0"/>`;
function Packets({ d }) {
  const blossom = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})">${each(5, a => `<circle cx="${9 * Math.cos(a * 1.2566)}" cy="${9 * Math.sin(a * 1.2566)}" r="7" fill="#ff9db5"/>`)}<circle r="4" fill="${GOLD}"/></g>`;
  const n = d.N - 1, w = n === 2 ? 128 : 114;
  return <>
    <Art html={`<rect width="390" height="500" fill="#ffdf9e"/><circle cx="195" cy="180" r="170" fill="#ffd07a"/><path d="M390 20C350 30 326 50 290 46C316 62 340 60 356 78" fill="none" stroke="#6b3f1d" stroke-width="6" stroke-linecap="round"/>${blossom(298, 46, 1)}${blossom(330, 40, 1.15)}${blossom(356, 74, 1.1)}${blossom(370, 30, 0.9)}`} />
    {d.order.map((i, place) => ({ i, place })).sort((a, b) => a.i - b.i).map(({ i, place }) => {
      const big = place === 0, W = big ? 168 : w, H = big ? 262 : 190, v = d.totals[i];
      return <Seat key={i} d={d} i={i}>
        <Move x={big ? 195 : n === 2 ? 105 + (place - 1) * 180 : 66 + (place - 1) * 129} y={big ? 10 : 298}>
          <Art html={envelope(W, H, big ? '#dc241b' : '#c22d25', big ? '#a81510' : '#8f1813', d.colors[i])} />
          <Txt y={H * 0.3 + W * 0.075} size={W * 0.2} serif fill="#a81510">{d.winds[i]}</Txt>
          <Txt y={H * 0.61} size={big ? 17 : 14} fill="#ffe9b0">{fit(d.names[i], big ? 13 : 11)}{i === d.dealer ? ` · ${d.t.scDealer}` : ''}</Txt>
          <Txt y={H * 0.61 + (big ? 56 : 40)} size={scoreSize(v, big ? 56 : 38)} mono fill="#fff">{pts(v)}</Txt>
        </Move>
      </Seat>;
    })}
    {d.leader >= 0 && <g transform="translate(195 268)"><Art html={GOLDS} /></g>}
  </>;
}

// ---------- 牌桌: people at the table ----------
const HAIR = [
  '<path d="M-23 -4C-27 -32 27 -32 23 -4C16 -16 4 -18 -6 -17C-13 -16 -19 -12 -23 -4Z" fill="#241a16"/>',
  '<path d="M-22 6C-27 -34 27 -34 22 6C21 -6 8 -10 -8 -17C-10 -8 -18 -4 -22 6Z" fill="#3a211a"/>',
  '<path d="M-24 -5C-24 -34 24 -34 24 -5Z" fill="#26466f"/><path d="M-4 -8H34C35 -3 32 -2 28 -2H-4Z" fill="#1b3557"/>',
  '<path d="M-22 -2C-30 -22 -14 -34 0 -30C14 -36 30 -20 22 -2C18 -12 8 -14 0 -13C-8 -14 -18 -12 -22 -2Z" fill="#5a3a22"/>',
];
function person(i, k, v) {
  const skin = ['#f0c49a', '#f6d2b0', '#d9a679', '#eebf95'][i % 4];
  const mouth = v > 0 ? '<path d="M-7 11C-3 18 3 18 7 11Z" fill="#8a2f2a"/>' : `<path d="${v < 0 ? 'M-6 14C-2 10 2 10 6 14' : 'M-6 13H6'}" fill="none" stroke="#7a3b2e" stroke-width="2" stroke-linecap="round"/>`;
  return `<path d="M-46 84C-46 44 -26 32 0 32C26 32 46 44 46 84Z" fill="${k}"/><path d="M10 33C30 37 46 48 46 84H24C26 60 20 44 10 33Z" fill="#000" opacity="0.16"/><path d="M-9 18H9V34C5 42 -5 42 -9 34Z" fill="${skin}"/>${i === 1 ? '<path d="M-24 28C-34 -36 34 -36 24 28Z" fill="#2b1712"/>' : ''}<ellipse cy="2" rx="21" ry="24" fill="${skin}"/>${HAIR[i % 4]}<circle cx="-8" cy="2" r="2.4" fill="#241a16"/><circle cx="8" cy="2" r="2.4" fill="#241a16"/>${i === 0 ? '<g fill="none" stroke="#241a16" stroke-width="2"><circle cx="-9" cy="2" r="6.5"/><circle cx="9" cy="2" r="6.5"/><path d="M-2.5 2H2.5"/></g>' : ''}${mouth}`;
}
function People({ d }) {
  // Turns go anticlockwise. With 3 players the side nearest you is open.
  const at = d.N === 3 ? ['far', 'left', 'right'] : ['near', 'right', 'far', 'left'];
  const pos = { far: [195, 116, 1.05, 212], left: [56, 204, 1.12, 288], right: [334, 204, 1.12, 288], near: [195, 0, 0, 366] };
  const plateX = { far: 195, left: 96, right: 294, near: 195 };
  return <>
    <Art html={`<defs><linearGradient id="sc-felt" x2="0" y2="1"><stop stop-color="#2b7a4e"/><stop offset="1" stop-color="#1b5736"/></linearGradient><radialGradient id="sc-lamp" cy="0.1" r="0.8"><stop stop-color="#ffe7a8" stop-opacity="0.34"/><stop offset="1" stop-color="#ffe7a8" stop-opacity="0"/></radialGradient></defs><rect width="390" height="500" fill="#0b2113"/><path d="M195 0V26" stroke="#3f5f48" stroke-width="3"/><path d="M150 50C152 32 172 24 195 24C218 24 238 32 240 50Z" fill="${BAD}"/><path d="M150 50H240L236 56H154Z" fill="#ffe7a8"/><rect width="390" height="500" fill="url(#sc-lamp)"/>`} />
    {at.map((k, i) => k !== 'near' && <g key={i} transform={`translate(${pos[k][0]} ${pos[k][1]}) scale(${k === 'right' ? -pos[k][2] : pos[k][2]} ${pos[k][2]})`}><Art html={person(i, d.colors[i], d.totals[i])} /></g>)}
    <Art html={`<path d="M92 196H298L372 440H18Z" fill="#7a4e2c"/><path d="M18 440H372V468C372 474 368 476 362 476H28C22 476 18 474 18 468Z" fill="#4b2d18"/><path d="M104 206H286L350 426H40Z" fill="url(#sc-felt)"/>${d.N === 3 ? wallRow(195, 394, 13) : ''}<rect x="156" y="286" width="78" height="66" rx="14" fill="#0b2113" stroke="#3f5f48"/>`} />
    <Txt x={195} y={306} size={13} bold={false} fill="#c9c2b0">{d.t.scRounds}</Txt><Txt x={195} y={338} size={28} mono fill={DARK.accent}>{d.round}</Txt>
    {at.map((k, i) => <Seat key={i} d={d} i={i}><Plate d={d} i={i} x={plateX[k]} y={pos[k][3]} w={106} size={26} {...DARK} /></Seat>)}
  </>;
}

// ---------- 麻将桌: an automatic table with a score display; wins are the tiles in front of you ----------
function Table({ d }) {
  const at = d.N === 3 ? ['bottom', 'right', 'left'] : ['bottom', 'right', 'top', 'left'];
  const G = {
    bottom: { led: [195, 330, 0], name: [195, 446], tile: k => [111 + k * 28, 376] }, top: { led: [195, 170, 180], name: [195, 20], tile: k => [125 + k * 29, 84] },
    right: { led: [272, 250, -90], name: [326, 82], tile: k => [314, 134 + k * 36] }, left: { led: [118, 250, 90], name: [64, 82], tile: k => [48, 134 + k * 36] },
  };
  return <>
    <Art html={`<defs><radialGradient id="sc-felt2" cy="0.42" r="0.6"><stop stop-color="#2b7a4e"/><stop offset="1" stop-color="#1b5736"/></radialGradient></defs><rect width="390" height="500" fill="#5e3a20"/><rect width="390" height="500" fill="none" stroke="#7a4e2c" stroke-width="8"/><rect x="10" y="10" width="370" height="480" rx="24" fill="url(#sc-felt2)"/><rect x="100" y="152" width="190" height="196" rx="24" fill="#0b2113" stroke="#4b2d18" stroke-width="4"/><rect x="163" y="218" width="64" height="64" rx="16" fill="#1b3a26"/>`} />
    <Txt x={195} y={253} size={28} mono fill={DARK.accent}>{d.round}</Txt><Txt x={195} y={272} size={12} bold={false} fill="#c9c2b0">{d.t.scRounds}</Txt>
    {at.map((k, i) => {
      const g = G[k], v = d.totals[i], c = v > 0 ? DARK.good : v < 0 ? DARK.bad : DARK.fg;
      return <Seat key={i} d={d} i={i}>
        <g transform={`translate(${g.led[0]} ${g.led[1]}) rotate(${g.led[2]})`}><Txt size={scoreSize(v, 34)} mono fill={c}>{pts(v)}</Txt></g>
        <g transform={`translate(${g.name[0]} ${g.name[1]})`}>
          <rect x={-54} width={108} height={36} rx={18} fill="#0b2113" stroke={i === d.dealer ? DARK.accent : 'none'} strokeWidth={2} />
          <circle cx={-37} cy={18} r={14} fill={d.colors[i]} /><Txt x={-37} y={23} size={14} serif fill={INK}>{d.winds[i]}</Txt>
          <Txt x={-19} y={23} size={13} anchor="start" fill={DARK.fg}>{fit(d.names[i], i === d.dealer ? 6.5 : 8.8)}{i === d.dealer && <tspan fill={DARK.accent}> {d.t.scDealer}</tspan>}</Txt>
        </g>
        {d.wins[i].slice(k === 'top' ? -5 : -6).map((f, k2) => <g key={k2} transform={`translate(${g.tile(k2).join(' ')})`}><rect y={3} width={26} height={32} rx={5} fill="#2f9a6e" /><rect width={26} height={32} rx={5} fill={IVORY} /><Txt x={13} y={22} size={15} mono fill="#243b30">{f}</Txt></g>)}
      </Seat>;
    })}
  </>;
}

// ---------- 大牌: each player is a tile ----------
function Tiles({ d }) {
  const big = d.N === 3
    ? [[195, 240, 178, 214, 0, 52], [286, 14, 150, 194, 4, 38], [104, 14, 150, 194, -4, 38]]
    : [[102, 254, 158, 204, 0, 42], [288, 254, 158, 204, 0, 42], [288, 14, 158, 204, 0, 42], [102, 14, 158, 204, 0, 42]];
  return <>
    <Art html={`<defs><radialGradient id="sc-felt3" cy="0.4" r="0.7"><stop stop-color="#2b7a4e"/><stop offset="1" stop-color="#14432a"/></radialGradient></defs><rect width="390" height="500" fill="url(#sc-felt3)"/>`} />
    {d.names.map((n, i) => {
      const [x, y, w, h, r, size] = big[i], v = d.totals[i], fs = size * 1.45;
      return <Seat key={i} d={d} i={i}><g transform={`translate(${x} ${y}) rotate(${r} 0 ${h / 2})`}>
        <rect x={-w / 2} y={20} width={w} height={h} rx={18} fill="#000" opacity={0.25} /><rect x={-w / 2} y={16} width={w} height={h} rx={18} fill="#2f9a6e" /><rect x={-w / 2} y={8} width={w} height={h} rx={18} fill="#d9c9a4" /><rect x={-w / 2} width={w} height={h} rx={18} fill="#fbf4e2" stroke={i === d.leader ? DARK.accent : 'none'} strokeWidth={3} />
        <Txt y={h * 0.4} size={fs} serif fill={i === d.dealer ? BAD : '#1d2a23'}>{d.winds[i]}</Txt>
        <circle cy={h * 0.4 + 14} r={5} fill={d.colors[i]} stroke="#1d2a23" />
        <Txt y={h * 0.4 + 38} size={16} fill="#1d2a23">{fit(n, w / 11)}{i === d.dealer ? ` · ${d.t.scDealer}` : ''}</Txt>
        <Txt y={h * 0.4 + 42 + size} size={scoreSize(v, size)} mono fill={v > 0 ? GOOD : v < 0 ? BAD : '#1d2a23'}>{pts(v)}</Txt>
      </g></Seat>;
    })}
  </>;
}

// ---------- 筹码: chips, and who paid whom in the last round ----------
const chip = (x, y, k) => `<g transform="translate(${x} ${y})"><ellipse cy="3" rx="15" ry="7" fill="#000" opacity="0.35"/><ellipse cy="2" rx="15" ry="7" fill="${k}"/><ellipse rx="15" ry="7" fill="${k}" stroke="#fffaf0" stroke-width="2" stroke-dasharray="6 5"/></g>`;
function Chips({ d }) {
  const at = d.N === 3 ? ['bottom', 'right', 'left'] : ['bottom', 'right', 'top', 'left'], sideY = d.N === 3 ? 120 : 190;
  const plate = { bottom: [195, 424], right: [332, sideY], left: [58, sideY], top: [195, 8] };
  const inner = { bottom: [195, 372], right: [286, sideY + 98], left: [104, sideY + 98], top: [195, 112] };
  const max = Math.max(1, ...d.totals), pays = [];
  if (d.deltas) d.deltas.forEach((v, from) => v < 0 && d.deltas.forEach((g, to) => g > 0 && pays.push({ from, to, v: -v })));
  const winners = d.deltas ? d.deltas.filter(v => v > 0).length : 0;
  return <>
    <Art html={`<defs><radialGradient id="sc-felt4" cy="0.42" r="0.6"><stop stop-color="#2b7a4e"/><stop offset="1" stop-color="#1b5736"/></radialGradient><marker id="sc-tip" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="4" markerHeight="4" orient="auto"><path d="M0 0L10 5L0 10Z" fill="${DARK.accent}"/></marker></defs><rect width="390" height="500" fill="#0b2113"/><circle cx="195" cy="254" r="188" fill="#4b2d18"/><circle cx="195" cy="248" r="188" fill="#7a4e2c"/><circle cx="195" cy="248" r="171" fill="url(#sc-felt4)"/>`} />
    {at.map((k, i) => d.totals[i] > 0 && <Art key={i} html={each(Math.ceil(d.totals[i] / max * 10), c => chip(inner[k][0] + (Math.floor(c / 4) - 1) * 34, inner[k][1] + (k === 'top' ? 4 : 28) - (c % 4) * 7, c < 8 ? '#1f8a5b' : '#d9a72f'))} />)}
    {pays.map((p, k) => {
      const a = inner[at[p.from]], b = inner[at[p.to]], p1 = [a[0] * 0.92 + b[0] * 0.08, a[1] * 0.92 + b[1] * 0.08], p2 = [a[0] * 0.24 + b[0] * 0.76, a[1] * 0.24 + b[1] * 0.76];
      const mid = [p1[0] * 0.75 + p2[0] * 0.25, p1[1] * 0.75 + p2[1] * 0.25];
      return <g key={k}><path d={`M${p1}L${p2}`} stroke={DARK.accent} strokeWidth={5} strokeLinecap="round" strokeDasharray="1 11" markerEnd="url(#sc-tip)" className="scene-flow" />{winners === 1 && <g transform={`translate(${mid})`}><rect x={-21} y={-14} width={42} height={28} rx={14} fill={DARK.accent} /><Txt y={6} size={15} mono fill="#0b2113">{p.v}</Txt></g>}</g>;
    })}
    {d.N === 3 && <><rect x={112} y={84} width={166} height={64} rx={16} fill="#0b2113" stroke="#3f5f48" /><Txt x={195} y={108} size={13} bold={false} fill="#c9c2b0">{d.t.scRound.replace('{n}', d.round)}</Txt><Txt x={195} y={133} size={15} serif fill={DARK.accent}>{d.last ? fit(d.last, 21) : d.t.scStart}</Txt></>}
    {at.map((k, i) => <Seat key={i} d={d} i={i}><Plate d={d} i={i} x={plate[k][0]} y={plate[k][1]} w={k === 'bottom' || k === 'top' ? 140 : 106} size={28} {...DARK} /></Seat>)}
  </>;
}

// ---------- 走势: a small table; the score chart sits right below it ----------
function Race({ d }) {
  const at = d.N === 3 ? [[195, 146], [320, 46], [70, 46]] : [[195, 156], [320, 76], [195, 0], [70, 76]];
  return <>
    <Art html={`<rect x="58" y="14" width="274" height="196" rx="30" fill="#7a4e2c"/><rect x="69" y="25" width="252" height="174" rx="21" fill="#236641"/>`} />
    <Txt x={195} y={d.N === 3 ? 72 : 104} size={13} bold={false} fill="#f7f1e3">{d.t.scRounds}</Txt><Txt x={195} y={d.N === 3 ? 106 : 138} size={30} mono fill="#f7f1e3">{d.round}</Txt>
    {d.names.map((_, i) => <Seat key={i} d={d} i={i}><Plate d={d} i={i} x={at[i][0]} y={at[i][1]} w={118} size={32} {...DARK} /></Seat>)}
  </>;
}

const DRAW = { people: People, dragon: Dragon, lion: Lion, lantern: Lanterns, mountain: Mountains, masks: Masks, packets: Packets, table: Table, tiles: Tiles, chips: Chips, race: Race };

function sceneData({ t, names, rounds, settings, onPick }) {
  const N = settings.mode, totals = MJ.computeTotals(rounds, settings), dealer = MJ.computeDealerIdx(rounds, settings, rounds.length);
  const lo = Math.min(0, ...totals), hi = Math.max(0, ...totals), span = Math.max(30, hi - lo), pad = (span - (hi - lo)) / 2;   // early small gaps stay small
  const order = totals.map((_, i) => i).sort((a, b) => totals[b] - totals[a] || MJ.seatWind(a, dealer, N) - MJ.seatWind(b, dealer, N));
  const last = rounds[rounds.length - 1];
  return {
    t, N, names, totals, dealer, order, onPick, round: rounds.length + 1,
    leader: totals[order[0]] > 0 ? order[0] : -1,
    at: v => (v - lo + pad) / span,
    looks: settings.looks,
    winds: names.map((_, i) => [t.scEast, t.scSouth, t.scWest, t.scNorth][MJ.seatWind(i, dealer, N)]),
    colors: names.map((_, i) => safeColor(settings.playerColors?.[i], i)),
    wins: names.map((_, i) => rounds.filter(r => (r.outcome === 'self' || r.outcome === 'discard') && r.winnerIdx === i).map(r => Number(r.fan) || 0)),
    deltas: last ? MJ.computeDeltas(last, settings, MJ.computeDealerIdx(rounds, settings, rounds.length - 1)) : null,
    last: last ? window.summarizeRound(last, names, t) : '',
  };
}
function Scene({ id, preview, ...data }) {
  const d = sceneData(data), Draw = DRAW[id];
  const label = `${data.t.scRound.replace('{n}', d.round)}. ${d.order.map(i => `${d.names[i]} ${pts(d.totals[i])}`).join(', ')}`;
  return <svg className="scene" viewBox={id === 'race' ? '0 0 390 226' : '0 0 390 500'} {...(preview ? { 'aria-hidden': true } : { role: 'group', 'aria-label': label })}><Draw d={d} /></svg>;
}

const currentScene = () => { try { const s = localStorage.getItem('mahjong-scene'); return SCENES.includes(s) ? s : 'classic'; } catch { return 'classic'; } };

// The top of the game screen, also used by people watching a game
function ScoreArea({ t, settings, players, rounds, onPick, elapsed, holding }) {
  const [scene, setScene] = useStateSC(currentScene);
  const [choosing, setChoosing] = useStateSC(false);
  useEffectSC(() => {
    const sync = () => setScene(currentScene());
    window.addEventListener('mj-scene', sync);
    return () => window.removeEventListener('mj-scene', sync);
  }, []);
  const d = sceneData({ t, names: players, rounds, settings });
  const seat = i => [t.east, t.south, t.west, t.north][MJ.seatWind(i, d.dealer, d.N)];
  return (
    <div>
      <div className="scene-bar">
        <span><b>{t.scRound.replace('{n}', d.round)}</b>{elapsed && ` · ${elapsed}`}{holding && ` · ${t.dealerHolds}`}</span>
        <button onClick={() => setChoosing(true)}>{t.scChange}</button>
      </div>
      {scene === 'classic' ? (
        <div className={'scoreboard n' + d.N}>
          {players.map((p, i) => {
            const v = d.totals[i], Tag = onPick ? 'button' : 'div';
            return (
              <Tag key={i} className={'player-tile ' + (i === d.dealer ? 'dealer' : '')} onClick={onPick && (() => onPick(i))}>
                <div className="pcolor-bar" style={{ background: d.colors[i] }} />
                {i === d.dealer && <span className="pdealer-pin">{t.dealer}</span>}
                <div className="seat">{seat(i)}</div>
                <div className="pname">{p}</div>
                <div className={'ptotal ' + (v > 0 ? 'pos' : v < 0 ? 'neg' : '')}>{v > 0 ? '+' : ''}{v}</div>
              </Tag>
            );
          })}
        </div>
      ) : <div className={'scene-box' + (scene === 'race' ? ' plain' : '')}><Scene id={scene} t={t} names={players} rounds={rounds} settings={settings} onPick={onPick} /></div>}
      {onPick && <p className="scene-hint">{t.scHint}</p>}
      {choosing && <LookSheet t={t} onClose={() => setChoosing(false)} />}
    </div>
  );
}

// Example game for the small previews
const SAMPLE = {
  settings: { mode: 3, minFan: 5, maxFan: 10, basePoint: 1, discardShare: 'shooter_solo' },
  rounds: [['self', 0, 7], ['self', 1, 6], ['self', 2, 6], ['discard', 0, 5, 2], ['discard', 0, 8, 1], ['discard', 1, 6, 2], ['self', 0, 7]].map(([outcome, winnerIdx, fan, discarderIdx]) => ({ outcome, winnerIdx, fan, discarderIdx })),
};
function ScenePicker({ t }) {
  const [scene, setScene] = useStateSC(currentScene);
  function pick(id) {
    setScene(id);
    try { localStorage.setItem('mahjong-scene', id); } catch {}
    window.dispatchEvent(new Event('mj-scene'));
  }
  return (
    <div className="scene-grid" role="radiogroup" aria-label={t.scTitle}>
      {SCENES.map(id => (
        <button key={id} type="button" role="radio" aria-checked={scene === id} onClick={() => pick(id)}>
          {id === 'classic' ? <span className="scene-classic" aria-hidden="true"><i>+42</i><i>−12</i><i>−30</i></span>
            : <Scene id={id} preview t={t} names={t.scNames.split(' ')} {...SAMPLE} />}
          <b>{t['sc_' + id]}</b>
        </button>
      ))}
    </div>
  );
}
const ScenePreview = ({ id, t, look }) => <Scene id={id} preview t={t} names={t.scNames.split(' ')} rounds={SAMPLE.rounds} settings={{ ...SAMPLE.settings, looks: [look], playerColors: [look.color || MJ.PLAYER_COLORS[0], MJ.PLAYER_COLORS[2], MJ.PLAYER_COLORS[3]] }} />;
function LookSheet({ t, onClose }) {
  return (
    <div className="sheet-backdrop" style={{ zIndex: 420 }} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sheet">
        <div className="sheet-header"><h2>{t.scLook}</h2><button className="close-btn" aria-label={t.close} onClick={onClose}>×</button></div>
        <div className="sheet-body">
          <div className="section-title" style={{ marginBottom: 10 }}>{t.scTitle}</div>
          <ScenePicker t={t} />
          <div className="section-title" style={{ margin: '24px 0 10px' }}>{t.thTitle}</div>
          <ThemePicker t={t} />
        </div>
      </div>
    </div>
  );
}
Object.assign(window, { ScoreArea, LookSheet, ScenePreview });
