// 大赛: a knockout cup with sign-up, electronic draw, timed rounds and fixed points for limit hands
const { useState: useStateCU, useEffect: useEffectCU, useRef: useRefCU } = React;
// Same values as backend/lib/cup.js SIZES
const CUP_SIZES = { 9: [9, 3], 18: [18, 9, 3], 27: [27, 9, 3], 36: [36, 18, 9, 3], 54: [54, 18, 9, 3], 72: [72, 36, 18, 9, 3] };
const CUP_HANDS = [
  ['bigWindsFlies', '大四喜四飞', 'Big four winds with 4 flies', 128], ['fourFlies', '起手四飞 / 中途摸四飞吃胡', '4 flies, dealt or drawn, then win', 88], ['bigWinds', '大四喜', 'Big four winds', 80],
  ['smallWinds', '小四喜', 'Small four winds', 40], ['threeWinds', '大东南西', 'Big east, south, west', 40], ['bigDragons', '大三元', 'Big three dragons', 40], ['lata', '邋遢牌', 'Lata hand (邋遢)', 40],
  ['fourKongs', '十八罗汉大金刚', 'Four kongs', 40], ['threeKongs', '三杠吃出，爆', 'Win with three kongs', 40], ['nineGates', '九莲宝灯', 'Nine gates', 40], ['sevenPairs', '七对子', 'Seven pairs', 40],
  ['kongKong', '杠杠爆', 'Kong on kong', 40], ['robKong', '杠杠抢杠爆', 'Robbing a kong on kong', 40], ['lastTile', '海底捞月', 'Last tile', 40], ['sevenWild', '七只野花（吃出爆）', '7 wild flowers, then win', 40],
  ['eightWild', '八只野花（不用吃胡，直接爆）', '8 wild flowers, no win needed', 40], ['heavenly', '天胡', 'Heavenly hand', 40], ['earthly', '地胡', 'Earthly hand', 40], ['dragonPairs', '豪龙七对子', 'Dragon seven pairs', 50], ['allHonors', '全字牌型', 'All honours', 40],
];
const zhNow = () => (mjLocale() || '').startsWith('zh');
const cupHandName = h => { const d = CUP_HANDS.find(x => x[0] === h.key); return d && [d[1], d[2]].includes(h.name) ? d[zhNow() ? 1 : 2] : h.name; };
function stageName(t, stages, i) {
  if (i === stages.length - 1) return t.cuS_final;
  if (i === 0) return t.cuS_first;
  if (i === stages.length - 2) return t.cuS_semi;
  return t.cuS_mid + (stages.length > 4 ? ` ${i}` : '');
}
const chipsOf = v => <b className={'cup-chips' + (v < 0 ? ' low' : '')}>{v}</b>;
const cupDate = d => new Date(d + 'T12:00:00').toLocaleDateString(mjLocale(), { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' });
const long = m => (m % 60 === 0 ? { n: m / 60, k: 'cuHour' } : { n: m, k: 'cuMin' });
const lasts = (t, m) => { const x = long(m); return putText(t[x.k], { n: x.n }); };

function Cups({ t, authToken, friends, onOpen }) {
  const [rows, setRows] = useStateCU(null), [code, setCode] = useStateCU(''), [error, setError] = useStateCU(''), [busy, setBusy] = useStateCU(false);
  const load = () => mjApi('/cups', { token: authToken }).then(r => { setRows(r.cups); setError(''); }).catch(e => setError(e.message));
  useEffectCU(() => { load(); }, []);
  async function join(e) {
    e.preventDefault(); setBusy(true); setError('');
    try { onOpen((await mjApi('/cups/join', { token: authToken, method: 'POST', body: { code } })).cup.id); } catch (x) { setError(x.message); } finally { setBusy(false); }
  }
  return (
    <div>
      <p className="pv-hint">{t.cuHow}</p>
      <button className="btn btn-primary btn-block btn-lg" onClick={() => onOpen('new')}>{t.cuNew}</button>
      <form className="place-row" style={{ margin: '14px 0' }} onSubmit={join}><input type="text" aria-label={t.cuCode} placeholder={t.cuCode} maxLength={12} autoCapitalize="characters" value={code} onChange={e => setCode(e.target.value.toUpperCase())} /><button className="btn btn-secondary" disabled={busy || code.replace(/[^A-Z0-9]/g, '').length < 8}>{t.cuJoin}</button></form>
      <Alert>{error}</Alert>
      {!rows && !error && <Skeleton rows={2} />}
      {rows?.map(r => <button key={r.id} className="pv-row club-row" onClick={() => onOpen(r.id)}><span aria-hidden="true">{r.done ? '🏆' : '🐲'}</span><div style={{ flex: 1, minWidth: 0 }}><div className="pv-name">{r.name}</div><div className="pv-sub">{r.date ? cupDate(r.date) + ' · ' : ''}{r.players}/{r.size}{r.winner ? ` · ${putText(t.toChampion, { name: r.winner })}` : ''}</div></div>›</button>)}
    </div>
  );
}

const blankCup = size => ({
  size, start: 500, rank: 'points', late: 15, date: '', place: '', fee: 0, prizes: ['', '', ''], notes: '',
  stages: CUP_SIZES[size].map((n, i, all) => ({ minutes: size === 36 && i === 1 ? 30 : 60, groups: size === 36 && i < 2 ? 2 : 1, starts: size === 36 ? [['11:00', '13:00'], ['15:00', '16:00'], ['17:00'], ['18:00']][i] : all.map(() => '') })),
  hands: CUP_HANDS.map(([key, zh, en, points]) => ({ key, name: zhNow() ? zh : en, points })),
  rules: { minFan: 5, maxFan: 10, basePoint: 1, discardShare: 'shooter_solo', pairwiseLoser: false, dealerHold: false, flowerPts: 1, flyPts: 1, kongOpenPts: 1, kongClosedPts: 2 },
});
function CupForm({ t, authToken, cup, onBack, onDone }) {
  const [name, setName] = useStateCU(cup?.name || ''), [c, setC] = useStateCU(() => cup?.cup || blankCup(36)), [error, setError] = useStateCU(''), [busy, setBusy] = useStateCU(false);
  const locked = cup?.sittings.length > 0;   // after the first draw only the texts can change
  const set = patch => setC({ ...c, ...patch }), rule = patch => set({ rules: { ...c.rules, ...patch } });
  const stage = (i, patch) => set({ stages: c.stages.map((s, k) => (k === i ? { ...s, ...patch } : s)) });
  const num = (label, value, onChange, extra) => <label className="cup-num"><span>{label}</span><input type="number" inputMode="numeric" className="num-input" value={value} onChange={e => onChange(e.target.value)} {...extra} /></label>;
  async function save() {
    setBusy(true); setError('');
    try { onDone((await mjApi(cup ? '/cups/' + cup.id : '/cups', { token: authToken, method: cup ? 'PATCH' : 'POST', body: { name: name.trim() || t.cuNamePh, cup: c } })).cup); } catch (e) { setError(e.message); setBusy(false); }
  }
  return (
    <div className="cup-form">
      <button className="pv-link" style={{ paddingLeft: 0 }} onClick={onBack}>← {t.back}</button>
      <div className="section-title">{t.toName}</div>
      <input type="text" className="pv-select" aria-label={t.toName} placeholder={t.cuNamePh} maxLength={30} value={name} onChange={e => setName(e.target.value)} />
      {!locked && <>
        <div className="section-title">{t.cuSize}</div>
        <div className="chips">{Object.keys(CUP_SIZES).map(Number).map(n => <button key={n} className={n === c.size ? 'active' : ''} aria-pressed={n === c.size} onClick={() => set({ size: n, stages: blankCup(n).stages })}>{n}</button>)}</div>
        <p className="pv-hint">{CUP_SIZES[c.size].join(' → ')}</p>
      </>}
      <div className="cup-two"><label><span>{t.cuDate}</span><input type="date" className="pv-select" value={c.date} onChange={e => set({ date: e.target.value })} /></label><label><span>{t.cuPlace}</span><input type="text" className="pv-select" maxLength={60} value={c.place} onChange={e => set({ place: e.target.value })} /></label></div>

      <details><summary>{t.cuPrizes}</summary>
        {num(t.cuFee, c.fee, v => set({ fee: v }), { min: 0 })}
        {[0, 1, 2].map(i => <label key={i} className="cup-num"><span>{['🥇', '🥈', '🥉'][i]}</span><input type="text" aria-label={putText(t.cuPrize, { n: i + 1 })} placeholder={['RM 1288', 'RM 888', 'RM 688'][i]} maxLength={40} value={c.prizes[i]} onChange={e => set({ prizes: c.prizes.map((p, k) => (k === i ? e.target.value : p)) })} /></label>)}
        <p className="pv-hint">{t.cuMoney}</p>
      </details>
      {!locked && <>
        <details><summary>{t.cuTimes}</summary>
          {c.stages.map((s, i) => { const tables = CUP_SIZES[c.size][i] / 3; return <div key={i} className="pv-card">
            <b>{stageName(t, c.stages, i)} · {putText(t.cuPeople, { n: tables * 3 })}</b>
            {num(t.cuMinutes, s.minutes, v => stage(i, { minutes: v }), { min: 5, max: 240 })}
            {tables > 1 && <div className="cup-num"><span>{t.cuGroups}</span><div className="chips" style={{ margin: 0 }}>{[1, 2, 3, 4].filter(g => tables % g === 0).map(g => <button key={g} className={g === s.groups ? 'active' : ''} aria-pressed={g === s.groups} onClick={() => stage(i, { groups: g, starts: Array.from({ length: g }, (_, k) => s.starts[k] || '') })}>{g}</button>)}</div></div>}
            {Array.from({ length: s.groups }, (_, g) => <label key={g} className="cup-num"><span>{s.groups > 1 ? putText(t.cuGroupStart, { n: g + 1 }) : t.cuStart}</span><input type="time" value={s.starts[g] || ''} onChange={e => stage(i, { starts: Array.from({ length: s.groups }, (_, k) => (k === g ? e.target.value : s.starts[k] || '')) })} /></label>)}
          </div>; })}
        </details>
        <details><summary>{t.cuHands} ({c.hands.length})</summary>
          <p className="pv-hint">{t.cuHandsHow}</p>
          {c.hands.map((h, i) => <div key={h.key} className="cup-hand-row"><input type="text" aria-label={t.cuHandName} maxLength={40} value={cupHandName(h)} onChange={e => set({ hands: c.hands.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)) })} /><input type="number" inputMode="numeric" className="num-input" aria-label={`${cupHandName(h)} ${t.pointsLabel}`} value={h.points} onChange={e => set({ hands: c.hands.map((x, k) => (k === i ? { ...x, points: e.target.value } : x)) })} /><button className="close-btn" aria-label={`${t.delete} ${cupHandName(h)}`} onClick={() => set({ hands: c.hands.filter((_, k) => k !== i) })}>×</button></div>)}
          {c.hands.length < 40 && <button className="pv-link" onClick={() => set({ hands: [...c.hands, { key: 'x' + Date.now().toString(36), name: '', points: 40 }] })}>+ {t.cuAddHand}</button>}
        </details>
        <details><summary>{t.cuRules}</summary>
          {num(t.cuStartPts, c.start, v => set({ start: v }), { min: 0 })}
          <div className="cup-num"><span>{t.cuRank}</span><div className="chips" style={{ margin: 0 }}>{['points', 'table'].map(k => <button key={k} className={c.rank === k ? 'active' : ''} aria-pressed={c.rank === k} onClick={() => set({ rank: k })}>{t['cuRank_' + k]}</button>)}</div></div>
          {num(t.minFan, c.rules.minFan, v => rule({ minFan: v }))}{num(t.maxFan, c.rules.maxFan, v => rule({ maxFan: v }))}{num(t.basePoint, c.rules.basePoint, v => rule({ basePoint: v }))}
          {num(t.cuLate, c.late, v => set({ late: v }), { min: 0, max: 120 })}
        </details>
      </>}
      <div className="section-title" style={{ marginTop: 16 }}>{t.cuNotes}</div>
      <textarea className="pv-select" rows={3} maxLength={400} aria-label={t.cuNotes} placeholder={t.cuNotesPh} value={c.notes} onChange={e => set({ notes: e.target.value })} />
      <Alert>{error}</Alert>
      <button className="btn btn-primary btn-block btn-lg" style={{ marginTop: 14 }} disabled={busy} onClick={save}>{cup ? t.toSave : t.cuCreate}</button>
    </div>
  );
}

function CupPoster({ t, x }) {
  const c = x.cup, rules = [c.late ? putText(t.cuLateRule, { n: c.late }) : '', ...c.notes.split('\n')].map(s => s.trim()).filter(Boolean);
  const Prize = ({ i }) => (c.prizes[i] ? <div className={'cup-prize p' + (i + 1)}><span aria-hidden="true">🏆</span><small>{putText(t.cuPrize, { n: zhNow() ? '一二三'[i] : i + 1 })}</small><b>{c.prizes[i]}</b></div> : null);
  return (
    <div className="cup-poster">
      <h3>{x.name}</h3>
      <p className="cup-kind">{t.cuKind}</p>
      {c.prizes.some(Boolean) && <div className="cup-prizes"><Prize i={1} /><Prize i={0} /><Prize i={2} /></div>}
      <div className="cup-facts">
        {c.fee > 0 && <div><small>{t.cuFee}</small><b>RM {c.fee}</b></div>}
        <div><small>{t.cuDrawBy}</small><b>{t.cuLot}</b></div>
        <div><small>{t.cuStartPts}</small><b>{c.start}</b></div>
      </div>
      {(c.date || c.place) && <p className="cup-date">{c.date && cupDate(c.date)}{c.date && c.place && <br />}{c.place && `📍 ${c.place}`}</p>}
      {c.stages.map((s, i) => <div key={i} className="cup-stage"><b>{stageName(t, c.stages, i)} <em>{putText(t.cuPeople, { n: s.size })}</em> <small>{lasts(t, s.minutes)}</small></b>
        {s.starts.map((at, g) => <span key={g}>{at ? `🕐 ${at}` : s.groups > 1 ? putText(t.cuGroup, { n: g + 1 }) : ''}<i>{putText(t.cuTables, { n: s.size / 3 / s.groups })}</i></span>)}</div>)}
      {c.hands.length > 0 && <div className="cup-list"><h4>{t.cuHands}</h4>{c.hands.map(h => <div key={h.key} className={h.points > 40 ? 'big' : ''}><span>{cupHandName(h)}</span><b>{h.points}</b></div>)}</div>}
      {rules.length > 0 && <div className="cup-list"><h4>{t.cuNotes}</h4><ul>{rules.map((r, i) => <li key={i}>{r}</li>)}</ul></div>}
    </div>
  );
}

function CupPeople({ t, x, friends, act, busy }) {
  const [text, setText] = useStateCU(''), [open, setOpen] = useStateCU(null), [copied, setCopied] = useStateCU(false);
  const started = x.sittings.length > 0, now = x.sittings.at(-1)?.tables || [], seated = new Set(now.flatMap(c => c.seats));
  const waiting = x.players.map((p, i) => ({ ...p, i })).filter(p => !p.out && !seated.has(p.i));
  const names = [...new Set(text.split(/[\n,，、;；]+/).map(s => s.trim()).filter(Boolean))];
  const linked = new Set(x.players.map(p => p.userId).filter(Boolean));
  const people = friends ? [{ userId: friends.me.userId, name: friends.me.seatName }, ...friends.friends.map(f => ({ userId: f.userId, name: f.seatName }))].filter(p => !linked.has(p.userId)) : [];
  const link = `${location.origin}/#cup/${x.code}`;
  async function copy() { try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch {} }
  async function share() {
    const msg = putText(t.cuShareMsg, { name: x.name, code: x.code, url: link });
    if (navigator.share) { try { await navigator.share({ text: msg }); } catch {} return; }
    copy();
  }
  return (
    <div>
      {!started && <div className="pv-card" style={{ textAlign: 'center' }}><b>{t.cuInvite}</b><div className="cup-qr"><QR url={link} /></div><div className="club-code">{x.code}</div><p className="pv-hint">{t.cuCodeHow}</p><button className="btn btn-primary btn-block" onClick={share}>🔗 {t.cuShare}</button><button className="btn btn-secondary btn-block" style={{ marginTop: 8 }} onClick={copy}>{copied ? `✓ ${t.cuCopied}` : t.cuCopy}</button></div>}
      {x.owner && <form onSubmit={async e => { e.preventDefault(); if (await act('POST', '/players', { names })) setText(''); }}>
        <div className="section-title">{started ? t.cuAddReserve : t.cuAdd}</div>
        {people.length > 0 && <div className="chips">{people.map(p => <button type="button" key={p.userId} disabled={busy} onClick={() => act('POST', '/players', { userId: p.userId, name: p.name })}>+ {p.name}</button>)}</div>}
        <textarea className="pv-select" rows={2} aria-label={t.cuAddPh} placeholder={t.cuAddPh} value={text} onChange={e => setText(e.target.value)} />
        <button className="btn btn-secondary btn-block" style={{ margin: '8px 0 16px' }} disabled={busy || !names.length}>{names.length > 1 ? putText(t.cuAddN, { n: names.length }) : t.toAdd}</button>
      </form>}
      <div className="section-title">{putText(t.cuSigned, { n: x.players.filter(p => !p.out).length, size: x.cup.size })}{x.owner && x.cup.fee > 0 ? ` · ${putText(t.cuPaidN, { n: x.players.filter(p => p.paid).length })}` : ''}</div>
      {x.players.map((p, i) => {
        const cell = now.find(c => c.seats.includes(i) && !c.scores), tag = p.out ? t.cuOut : !started ? (i >= x.cup.size ? t.cuReserve : '') : !seated.has(i) && x.sittings.length === 1 ? t.cuReserve : '';
        return <div key={i} className={'pv-row cup-person' + (p.out ? ' out' : '')}>
          <span className="pv-sub">{i + 1}</span><div className="pv-name" style={{ flex: 1, minWidth: 0 }}>{p.name}{p.me ? ` (${t.cuYou})` : ''}{tag && <em className="worn">{tag}</em>}</div>
          {x.owner && x.cup.fee > 0 && <button className={'cup-paid' + (p.paid ? ' on' : '')} aria-pressed={p.paid} disabled={busy} onClick={() => act('PATCH', '/players/' + i, { paid: !p.paid })}>{p.paid ? `✓ ${t.cuPaid}` : t.cuUnpaid}</button>}
          {x.owner && <button className="close-btn" aria-label={`${t.cuMore} ${p.name}`} aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>⋯</button>}
          {open === i && <div className="pv-actions" style={{ width: '100%' }}>
            {!started && <button className="btn btn-secondary" disabled={busy} onClick={async () => { if (await act('DELETE', '/players/' + i)) setOpen(null); }}>{t.cuRemove}</button>}
            {(!p.out || !started || cell) && <button className="btn btn-secondary" disabled={busy} onClick={async () => { if (await act('PATCH', '/players/' + i, { out: !p.out })) setOpen(null); }}>{p.out ? t.cuBack : t.cuWithdraw}</button>}
            {cell && <><span className="pv-sub" style={{ width: '100%' }}>{waiting.length ? t.cuSubHow : t.cuSubNone}</span>{waiting.map(w => <button key={w.i} className="btn btn-secondary" disabled={busy} onClick={async () => { if (await act('PATCH', '/players/' + i, { sub: w.i })) setOpen(null); }}>{w.name}</button>)}</>}
          </div>}
        </div>;
      })}
    </div>
  );
}

function CupTables({ t, x, act, busy, fresh, moving, setMoving }) {
  const [shown, setShown] = useStateCU(x.sittings.length - 1), [edit, setEdit] = useStateCU(null), [pick, setPick] = useStateCU(null);
  useEffectCU(() => { setPick(null); }, [moving, shown]);
  useEffectCU(() => { setShown(x.sittings.length - 1); setEdit(null); }, [x.sittings.length]);
  const i = Math.min(shown, x.sittings.length - 1), s = x.sittings[i];
  if (!s) return <p className="pv-hint">{t.cuNoDraw}</p>;
  const c = x.cup, st = c.stages[i], last = i === x.sittings.length - 1, per = Math.ceil(s.tables.length / st.groups), next = x.sittings[i + 1];
  const through = next ? new Set(next.tables.flatMap(k => k.seats)) : null;
  const canMove = x.owner && last && s.tables.filter(k => !k.scores).length > 0, move = moving && canMove;
  const tap = p => { if (pick === null) return setPick(p); const a = pick; setPick(null); if (a !== p) act('PUT', '/seats', { stage: i, a, b: p }); };
  const left = edit ? c.start * 3 - edit.v.reduce((a, v) => a + (Math.round(Number(v)) || 0), 0) : 0;
  return (
    <div>
      {x.sittings.length > 1 && <div className="chips">{x.sittings.map((_, k) => <button key={k} className={k === i ? 'active' : ''} aria-pressed={k === i} onClick={() => { setShown(k); setEdit(null); }}>{stageName(t, c.stages, k)}</button>)}</div>}
      <p className="pv-hint">{putText(t.cuEach, { n: c.start })} · {lasts(t, st.minutes)}{c.manual?.includes(i) ? ` · ${t.cuByHand}` : ''}</p>
      {canMove && <button className={'btn btn-block ' + (move ? 'btn-primary' : 'btn-secondary')} style={{ marginBottom: 12 }} onClick={() => { setEdit(null); setMoving(!moving); }}>{move ? `✓ ${t.cuMoveDone}` : `✋ ${t.cuMove}`}</button>}
      {move && <p className="cup-move-hint" role="status">{pick === null ? t.cuMoveHow : putText(t.cuMoveTo, { name: x.players[pick].name })}</p>}
      {s.tables.map((cell, k) => {
        const mine = cell.seats.some(p => x.players[p].me), g = Math.floor(k / per), editing = edit?.k === k;
        return <React.Fragment key={k}>
          {st.groups > 1 && k % per === 0 && <div className="section-title">{putText(t.cuGroup, { n: g + 1 })}{st.starts[g] ? ` · ${st.starts[g]}` : ''}</div>}
          <div className={'pv-card cup-table' + (mine ? ' mine' : '') + (fresh && last ? ' dealt' : '')} style={{ '--d': `${Math.min(k, 23) * 0.12}s` }}>
            <div className="pv-sub">{putText(t.toTable, { n: k + 1 })}{mine ? ` · ${t.cuMine}` : ''}{st.groups === 1 && st.starts[0] ? ` · ${st.starts[0]}` : ''}</div>
            {move && !cell.scores ? cell.seats.map((p, n) => <button key={p} className={'cup-move' + (pick === p ? ' on' : '')} aria-pressed={pick === p} disabled={busy} onClick={() => tap(p)}><span className="seat-mini">{[t.east, t.south, t.west][n]}</span>{x.players[p].name}<span aria-hidden="true">⇄</span></button>) : cell.seats.map((p, n) => <div key={p} className="pv-line"><span className="seat-mini">{[t.east, t.south, t.west][n]}</span><span className="pv-name" style={{ flex: 1, minWidth: 0 }}>{x.players[p].name}{x.players[p].out && <em className="worn">{t.cuOut}</em>}</span>{editing ? <input type="number" className="num-input" aria-label={x.players[p].name} value={edit.v[n]} onChange={e => setEdit({ k, v: edit.v.map((v, j) => (j === n ? e.target.value : v)) })} /> : cell.scores && chipsOf(c.start + cell.scores[n])}</div>)}
            {editing && <p className="pv-hint" role="status" style={left ? { color: 'var(--red)' } : {}}>{left ? putText(left > 0 ? t.cuShort : t.cuOver, { n: Math.abs(left) }) : `✓ ${t.cuAdds}`}</p>}
            {!move && last && (x.owner || (mine && !cell.scores)) && <div className="pv-actions">{editing
              ? <><button className="btn btn-primary" disabled={busy || left !== 0} onClick={async () => { if (await act('PUT', '/result', { stage: i, table: k, scores: edit.v.map(v => Math.round(Number(v)) - c.start) })) setEdit(null); }}>{t.toSave}</button><button className="btn btn-secondary" onClick={() => setEdit(null)}>{t.cancel}</button></>
              : <>{!cell.scores && <button className="btn btn-primary" onClick={() => startWith({ mode: 3, names: cell.seats.map(p => x.players[p].name), ids: cell.seats.map(p => x.players[p].userId || null), rules: c.rules, tournament: { cup: true, id: x.id, name: x.name, stage: i, stages: c.stages.length, table: k, start: c.start, minutes: st.minutes, hands: c.hands } })}>{t.toPlay}</button>}<button className="btn btn-secondary" onClick={() => setEdit({ k, v: cell.scores ? cell.scores.map(v => c.start + v) : ['', '', ''] })}>{cell.scores ? t.toFix : t.toEnter}</button></>}</div>}
          </div>
        </React.Fragment>;
      })}
      {s.ranking.some(r => r.played) && <>
        <div className="section-title" style={{ marginTop: 16 }}>{t.cuRanking}</div>
        {s.ranking.filter(r => r.played).map((r, n) => { const ok = through ? through.has(r.p) : s.complete && c.stages[i + 1] && !r.out && n < c.stages[i + 1].size; return <div key={r.p} className={'pv-line cup-rank' + (ok ? ' ok' : '')}><span className="pv-sub">{n + 1}</span><span className="pv-name" style={{ flex: 1, minWidth: 0 }}>{x.players[r.p].name}</span>{ok && <em className="worn">{t.cuThrough}</em>}{chipsOf(r.chips)}</div>; })}
        <p className="pv-hint" style={{ marginTop: 8 }}>{t['cuTie_' + c.rank]}</p>
      </>}
    </div>
  );
}

function Cup({ t, authToken, friends, id, onBack }) {
  const [x, setX] = useStateCU(null), [tab, setTab] = useStateCU(''), [error, setError] = useStateCU(''), [busy, setBusy] = useStateCU(false), [ask, setAsk] = useStateCU(null), [edit, setEdit] = useStateCU(false), [fresh, setFresh] = useStateCU(false);
  const [moving, setMoving] = useStateCU(false), working = useRefCU(false);
  const load = quiet => mjApi('/cups/' + id, { token: authToken }).then(r => { if (!working.current) { setX(r.cup); setError(''); } }).catch(e => { if (!quiet) setError(e.message); });
  useEffectCU(() => { load(); }, [id]);
  // Other tables send their results from their own phones
  useEffectCU(() => { if (!x || x.done || edit) return; const iv = setInterval(() => { if (!document.hidden && !working.current) load(true); }, 15000); return () => clearInterval(iv); }, [x?.done, !x, edit]);
  async function act(method, path, body) {
    working.current = true; setBusy(true); setError('');
    try { setX((await mjApi(`/cups/${id}${path}`, { token: authToken, method, body })).cup); return true; } catch (e) { setError(e.message); return false; } finally { working.current = false; setBusy(false); }
  }
  if (!x) return error ? <LoadError t={t} message={error} onRetry={load} /> : <Skeleton rows={5} />;
  if (edit) return <CupForm t={t} authToken={authToken} cup={x} onBack={() => setEdit(false)} onDone={c => { setX(c); setEdit(false); }} />;
  const at = tab || (x.sittings.length ? 'play' : x.owner ? 'people' : 'info'), stages = x.cup.stages, now = x.sittings.at(-1), n = x.next;
  const drawNow = async byHand => { setAsk(null); if (await act('POST', '/draw', { stage: x.sittings.length, byHand })) { setTab('play'); setMoving(byHand); setFresh(true); setTimeout(() => setFresh(false), 5000); } };
  return (
    <div>
      <button className="pv-link" style={{ paddingLeft: 0 }} onClick={onBack}>← {t.back}</button>
      <h3 className="club-name">🏆 {x.name}</h3>
      {x.podium && <div className="season cup-podium">{x.podium.map((p, i) => <div key={p}><span aria-hidden="true">{['🥇', '🥈', '🥉'][i]}</span><b>{x.players[p].name}</b><small>{x.cup.prizes[i]}</small></div>)}</div>}
      {!x.done && <div className="season">
        <b>{now ? stageName(t, stages, x.sittings.length - 1) : t.cuSignup}</b>
        <div className="pv-sub">{now ? putText(t.cuProgress, { n: now.tables.filter(c => c.scores).length, all: now.tables.length }) : putText(t.cuSigned, { n: x.players.filter(p => !p.out).length, size: x.cup.size })}</div>
        {x.owner && (!now || now.complete) && <>
          <button className="btn btn-primary btn-block btn-lg" style={{ marginTop: 10 }} disabled={busy || !!n.error} onClick={() => setAsk('draw')}>🎲 {putText(t.cuDraw, { name: stageName(t, stages, x.sittings.length) })}</button>
          <button className="btn btn-secondary btn-block" style={{ marginTop: 8 }} disabled={busy || !!n.error} onClick={() => setAsk('hand')}>✋ {t.cuHand}</button>
          {n.error && <p className="pv-hint" style={{ margin: '8px 0 0' }}>{n.missing ? putText(t.cuMissing, { n: n.missing }) : mjError(n.error)}</p>}
        </>}
        {x.owner && now && now.tables.every(c => !c.scores) && <button className="pv-link" disabled={busy} onClick={() => setAsk('undo')}>{t.cuUndo}</button>}
      </div>}
      <Alert>{error}</Alert>
      <div className="chips" style={{ marginTop: 14 }}>{['info', 'people', 'play'].map(k => <button key={k} className={at === k ? 'active' : ''} aria-pressed={at === k} onClick={() => setTab(k)}>{t['cuT_' + k]}</button>)}</div>
      {at === 'info' && <><CupPoster t={t} x={x} />{x.owner && <div className="pv-actions"><button className="btn btn-secondary" onClick={() => setEdit(true)}>{t.cuEdit}</button><button className="btn btn-danger" onClick={() => setAsk('delete')}>{t.delete}</button></div>}</>}
      {at === 'people' && <CupPeople t={t} x={x} friends={friends} act={act} busy={busy} />}
      {at === 'play' && <CupTables t={t} x={x} act={act} busy={busy} fresh={fresh} moving={moving} setMoving={setMoving} />}
      {ask === 'draw' && <ConfirmBox t={t} msg={putText(x.sittings.length ? t.cuDrawAsk : t.cuFirstAsk, { n: n.players, name: stageName(t, stages, x.sittings.length) })} yes={t.cuDrawYes} onYes={() => drawNow(false)} onClose={() => setAsk(null)} />}
      {ask === 'hand' && <ConfirmBox t={t} msg={putText(t.cuHandAsk, { n: n.players })} yes={t.cuHandYes} onYes={() => drawNow(true)} onClose={() => setAsk(null)} />}
      {ask === 'undo' && <ConfirmBox t={t} danger msg={t.cuUndoAsk} yes={t.cuUndo} onYes={() => { setAsk(null); act('DELETE', '/draw'); }} onClose={() => setAsk(null)} />}
      {ask === 'delete' && <ConfirmBox t={t} danger msg={t.cuDeleteAsk} yes={t.delete} onYes={() => mjApi('/cups/' + id, { token: authToken, method: 'DELETE' }).then(onBack).catch(e => { setAsk(null); setError(e.message); })} onClose={() => setAsk(null)} />}
    </div>
  );
}

// Opened from a sign-up link: #cup/CODE
function CupLink({ t, code, authUser, authToken, friends, onSignIn, onClose }) {
  const [x, setX] = useStateCU(null), [error, setError] = useStateCU(''), [id, setId] = useStateCU(null), [busy, setBusy] = useStateCU(false);
  const load = () => { setError(''); mjApi('/cups/code/' + code).then(setX).catch(e => setError(e.message)); };
  useEffectCU(load, [code]);
  const enter = async () => { setBusy(true); setError(''); try { setId((await mjApi('/cups/join', { token: authToken, method: 'POST', body: { code } })).cup.id); } catch (e) { setError(e.message); } finally { setBusy(false); } };
  // Already signed up, or the organiser: go straight in
  useEffectCU(() => { if (authToken && authUser) mjApi('/cups', { token: authToken }).then(r => { const mine = r.cups.find(c => c.code === code.toUpperCase()); if (mine) setId(mine.id); }).catch(() => {}); }, [authUser?.id]);
  return (
    <div className="sheet-backdrop" style={{ zIndex: 300 }}>
      <div className="sheet"><div className="sheet-header"><h2>{t.cuK_cupShort}</h2><button className="close-btn" aria-label={t.close} onClick={onClose}>×</button></div>
        <div className="sheet-body">
          {id && authToken ? <Cup t={t} authToken={authToken} friends={friends} id={id} onBack={onClose} /> : <>
            {!x && !error && <Skeleton rows={5} />}
            {!x && error && <LoadError t={t} message={error} onRetry={load} />}
            {x && <>
              <div className="season" style={{ textAlign: 'center', marginBottom: 14 }}>
                <b>{t.cuInvited}</b><div className="pv-sub">{putText(t.cuSigned, { n: x.players, size: x.cup.size })}</div>
                {!x.open ? <p className="pv-hint">{t.cuClosed}</p>
                  : authUser ? <><button className="btn btn-primary btn-block btn-lg" style={{ marginTop: 10 }} disabled={busy} onClick={enter}>{x.players >= x.cup.size ? t.cuJoinReserve : t.cuJoinNow}</button><div className="pv-sub" style={{ marginTop: 8 }}>{t.claimAs} {authUser.name}</div></>
                  : <button className="btn btn-primary btn-block btn-lg" style={{ marginTop: 10 }} onClick={onSignIn}>{t.cuSignIn}</button>}
              </div>
              <Alert>{error}</Alert>
              <CupPoster t={t} x={x} />
            </>}
          </>}
        </div>
      </div>
    </div>
  );
}

// ---------- During a cup match ----------
function CupBar({ t, settings, players, rounds }) {
  const x = settings.tournament, end = settings.startedAt + x.minutes * 60000, [now, setNow] = useStateCU(Date.now());
  useEffectCU(() => { const iv = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(iv); }, []);
  const left = Math.max(0, Math.ceil((end - now) / 1000)), totals = MJ.computeTotals(rounds, settings), two = n => String(n).padStart(2, '0');
  return (
    <div className={'cup-bar' + (left === 0 ? ' over' : left <= 300 ? ' soon' : '')}>
      <div><span>🏆 {stageName(t, Array(x.stages).fill(0), x.stage)} · {putText(t.toTable, { n: x.table + 1 })}</span><em>{left ? `${two(Math.floor(left / 60))}:${two(left % 60)}` : t.cuTimeUp}</em></div>
      {left === 0 && <p role="status">{t.cuTimeUpHow}</p>}
      <div className="cup-bar-chips">{players.map((p, i) => <span key={i}><small>{p}</small>{chipsOf(x.start + totals[i])}</span>)}</div>
    </div>
  );
}
function CupHandPicker({ t, hands, value, onPick }) {
  return <div style={{ marginBottom: 18 }}><div className="section-title">{t.cuWhich}</div><div className="chips" style={{ marginBottom: 6 }}>{hands.map(h => <button type="button" key={h.key} className={value === h.key ? 'active' : ''} aria-pressed={value === h.key} onClick={() => onPick(value === h.key ? null : h)}>{cupHandName(h)} <b>{h.points}</b></button>)}</div><p className="pv-hint" style={{ margin: 0 }}>{t.cuWhichHow}</p></div>;
}
Object.assign(window, { CupLink, Cups, Cup, CupForm, CupBar, CupHandPicker, cupStageName: stageName });
