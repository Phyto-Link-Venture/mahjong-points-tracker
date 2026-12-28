// Stats and memories: yearly review, rivals, friendship, player cards, hand collection, photo wall, records and analysis
const { useState: useStateMM, useEffect: useEffectMM, useRef: useRefMM } = React;

const plus = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v);
const day = d => new Date(d).toLocaleDateString(mjLocale(), { year: 'numeric', month: 'short', day: 'numeric' });
const fill = (text, values) => text.replace(/\{(\w+)\}/g, (all, k) => values[k] ?? all);
const tone = v => (v > 0 ? 'var(--green-pos)' : v < 0 ? 'var(--red)' : 'var(--muted)');
const Problem = ({ children }) => <p role="alert" style={{ color: 'var(--red)', fontSize: 13 }}>{children}</p>;

function Sheet({ t, title, onClose, children }) {
  return (
    <div className="sheet-backdrop" style={{ zIndex: 450 }} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sheet"><div className="sheet-header"><h2>{title}</h2><button className="close-btn" aria-label={t.close} onClick={onClose}>×</button></div><div className="sheet-body">{children}</div></div>
    </div>
  );
}

// ---------- Tiles on the profile ----------
const TOOLS = [['review', '🎁'], ['rivals', '⚔️'], ['pair', '🤝'], ['cards', '🃏'], ['hands', '📖'], ['photos', '📸'], ['records', '🏅'], ['analysis', '🔍']];
function Memories({ t, authToken, tz, viewing }) {
  const [data, setData] = useStateMM(null);
  const [error, setError] = useStateMM('');
  const [open, setOpen] = useStateMM(null);
  async function load() { setError(''); try { setData(await mjApi('/insights?tz=' + tz, { token: authToken })); } catch (e) { setError(e.message); } }
  useEffectMM(() => { load(); }, [authToken]);
  if (error) return <LoadError t={t} message={error} onRetry={load} />;
  if (!data) return <Skeleton rows={2} />;
  if (!data.years.length) return null;
  const View = { review: ReviewView, rivals: RivalsView, pair: PairView, cards: CardsView, hands: HandsView, photos: PhotosView, records: RecordsView, analysis: AnalysisView }[open];
  return (
    <div>
      {data.onThisDay.map(m => (
        <div key={m.id} className="memory-day">
          <span aria-hidden="true">📅</span>
          <span><b>{fill(m.months % 12 === 0 ? t.mmYearsAgo : t.mmMonthsAgo, { n: m.months % 12 === 0 ? m.months / 12 : m.months })}</b><br />{[...m.players].sort((a, b) => b.points - a.points).map(p => `${p.name} ${plus(p.points)}`).join(' · ')}</span>
        </div>
      ))}
      <div className="memory-grid">
        {TOOLS.filter(([k]) => !(viewing && k === 'photos')).map(([k, icon]) => <button key={k} onClick={() => setOpen(k)}><span aria-hidden="true">{icon}</span>{t['mm_' + k]}</button>)}
      </div>
      {open && <Sheet t={t} title={t['mm_' + open]} onClose={() => setOpen(null)}><View t={t} authToken={authToken} tz={tz} data={data} /></Sheet>}
    </div>
  );
}

// ---------- 年度回顾: the picture people see is the picture they share ----------
const CARD = { w: 1080, h: 1620 };
async function drawReview(canvas, r, t) {
  const x = canvas.getContext('2d'), { w, h } = CARD, SERIF = '"Noto Serif SC", serif', SANS = '"Noto Sans SC", sans-serif', MONO = '"JetBrains Mono", "Noto Sans SC", monospace';
  canvas.width = w; canvas.height = h;
  const words = Object.values(r.lines).join('') + r.name + r.year + r.title + r.label + '0123456789+−%';
  await Promise.all([`700 60px ${SERIF}`, `400 30px ${SANS}`, `700 60px "JetBrains Mono"`].map(f => document.fonts.load(f, words).catch(() => {})));
  const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#a8181c'); g.addColorStop(0.55, '#7d1015'); g.addColorStop(1, '#4a080c');
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  x.fillStyle = 'rgba(255,215,102,0.10)'; x.beginPath(); x.arc(w / 2, 330, 420, 0, 7); x.fill(); x.beginPath(); x.arc(w / 2, 330, 300, 0, 7); x.fill();
  x.strokeStyle = '#ffd766'; x.lineWidth = 5; x.strokeRect(28, 28, w - 56, h - 56); x.lineWidth = 2; x.strokeRect(42, 42, w - 84, h - 84);
  const text = (s, cx, y, font, color, align = 'center', max = w - 160) => {
    x.textAlign = align; x.fillStyle = color; x.font = font;
    const size = Number(font.match(/(\d+)px/)[1]), wide = x.measureText(s).width;
    if (wide > max) x.font = font.replace(/\d+px/, Math.floor(size * max / wide) + 'px');
    x.fillText(s, cx, y);
  };
  text(r.icon, w / 2, 215, `130px ${SANS}`, '#fff');
  text(`${r.year} ${r.title}`, w / 2, 310, `700 68px ${SERIF}`, '#ffd766');
  text(r.name, w / 2, 400, `700 60px ${SERIF}`, '#fff6e2');
  text(r.label, w / 2, 455, `400 32px ${SANS}`, '#ffdca8');
  text(plus(r.points), w / 2, 610, `700 150px ${MONO}`, '#fff');
  text(r.lines.net, w / 2, 660, `400 30px ${SANS}`, '#ffdca8');
  r.cells.forEach(([label, value], i) => {
    const cx = 215 + (i % 3) * 325, y = 700 + Math.floor(i / 3) * 170;
    x.fillStyle = 'rgba(0,0,0,0.24)'; x.beginPath(); x.roundRect(cx - 150, y, 300, 150, 22); x.fill();
    text(String(value), cx, y + 78, `700 58px ${MONO}`, '#ffd766', 'center', 270);
    text(label, cx, y + 124, `400 28px ${SANS}`, '#ffe9c9', 'center', 270);
  });
  r.facts.forEach(([icon, label, value], i) => {
    const y = 1110 + i * 74;
    text(icon, 92, y, `42px ${SANS}`, '#fff', 'left');
    text(label, 160, y, `400 32px ${SANS}`, '#ffdca8', 'left', 330);
    text(value, w - 90, y, `700 36px ${SANS}`, '#fff', 'right', 500);
  });
  text(r.lines.footer, w / 2, h - 72, `400 26px ${SANS}`, '#e8b98a');
}
function ReviewView({ t, authToken, tz, data }) {
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useStateMM(data.years.includes(thisYear) ? thisYear : data.years[0]);
  const [who, setWho] = useStateMM(data.me);
  const [error, setError] = useStateMM('');
  const [alt, setAlt] = useStateMM('');
  const canvas = useRefMM(null);
  useEffectMM(() => {
    let live = true;
    setError(''); setAlt('');
    mjApi(`/insights/review?tz=${tz}&season=${year}&player=${who}`, { token: authToken }).then(async ({ review: r }) => {
      if (!live) return;
      const person = p => (p ? `${p.name} ${plus(p.net)}` : '—');
      const facts = [
        ['🤝', t.rvPartner, r.partner ? `${r.partner.name} · ${r.partner.games} ${t.statsGamesSuffix}` : '—'], ['⚔️', t.mmNemesis, person(r.nemesis)], ['🏧', t.mmAtm, person(r.atm)],
        ['🚀', t.rvBest, `${plus(r.best.points)} · ${new Date(r.best.at).toLocaleDateString(mjLocale(), { month: 'short', day: 'numeric' })}`],
        ['🍀', t.rvMonth, r.bestMonth ? new Date(2000, r.bestMonth - 1).toLocaleDateString(mjLocale(), { month: 'long' }) : '—'], ['🃏', t.rvStyle, r.style ? t['st_' + r.style.type] : '—'],
      ];
      const cells = [[t.meGames, r.games], [t.statsWinRate, r.winRate + '%'], [t.meFirst, r.firsts], [t.meSelfDraw, r.selfs], [t.meBestFan, r.bestFan || '—'], r.hours ? [t.rvHours, r.hours] : [t.statsLimit, r.limits]];
      const shown = canvas.current;
      const animal = (year - 4) % 12;
      await drawReview(shown, { ...r, icon: '🐭🐮🐯🐰🐲🐍🐴🐑🐵🐔🐶🐷'.match(/./gu)[animal], title: t.mm_review, label: `${t.seLevels.split(' ')[r.level]} · ${t.baTitle} ${r.done}/${r.total}${r.streak > 1 ? ` · ${fill(t.rvStreak, { n: r.streak })}` : ''}`, cells, facts, lines: { net: t.meNet, footer: `${t.appName} · mahjong.phytolink-venture.com`, all: [...cells, ...facts].flat().join('') } }, t);
      if (live) setAlt(`${r.name}, ${year}: ${plus(r.points)}. ${cells.map(c => c.join(' ')).join(', ')}. ${facts.map(f => f.slice(1).join(' ')).join(', ')}`);
    }).catch(e => { if (live) setError(e.status === 404 ? t.rvNone : e.message); });
    return () => { live = false; };
  }, [year, who, t]);
  async function share() {
    const blob = await new Promise(ok => canvas.current.toBlob(ok, 'image/jpeg', 0.92));
    const file = new File([blob], `mahjong-${year}.jpg`, { type: 'image/jpeg' });
    if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    const url = URL.createObjectURL(blob), a = Object.assign(document.createElement('a'), { href: url, download: file.name });
    a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
  return (
    <div>
      <div className="chips">{data.years.map(y => <button key={y} className={y === year ? 'active' : ''} aria-pressed={y === year} onClick={() => setYear(y)}>{y}</button>)}</div>
      <select className="pv-select" aria-label={t.rvWho} value={who} onChange={e => setWho(e.target.value)}>{data.people.map(p => <option key={p.key} value={p.key}>{p.name}{p.me ? ` (${t.suYou})` : ''}</option>)}</select>
      {who !== data.me && <p className="pv-hint">{t.rvOthers}</p>}
      {error && <Problem>{error}</Problem>}
      <canvas ref={canvas} role="img" aria-label={alt} className="review-card" hidden={!alt} />
      {!alt && !error && <Skeleton rows={5} />}
      {alt && <button className="btn btn-primary btn-block btn-lg" onClick={share}>{t.rvShare}</button>}
    </div>
  );
}

// ---------- 死对头 and 提款机 ----------
function RivalsView({ t, data }) {
  const Big = ({ icon, title, p, empty, line }) => (
    <div className="rival">
      <span aria-hidden="true">{icon}</span><div className="section-title">{title}</div>
      {p ? <><b>{p.name}</b><em style={{ color: tone(p.net) }}>{plus(p.net)}</em><small>{line(p)}</small></> : <small>{empty}</small>}
    </div>
  );
  const foe = data.nemesis, mine = data.people.find(p => p.me);
  return (
    <div>
      <div className="rival-pair">
        <Big icon="⚔️" title={t.mmNemesis} p={data.nemesis} empty={t.riNoNemesis} line={p => fill(t.riNemesis, { n: p.fedThem, g: p.games })} />
        <Big icon="🏧" title={t.mmAtm} p={data.atm} empty={t.riNoAtm} line={p => fill(t.riAtm, { n: p.fedMe, g: p.games })} />
      </div>
      {foe && <button className="btn btn-primary btn-block btn-lg" style={{ marginTop: 14 }} onClick={() => startWith({ mode: 3, names: [mine.name, foe.name, ''], ids: [], revenge: { from: 0, to: 1 } })}>⚔️ {t.rvgStart}</button>}
      <p className="pv-hint" style={{ marginTop: 12 }}>{t.riHow}</p>
    </div>
  );
}

// ---------- Two players ----------
function PairView({ t, authToken, tz, data }) {
  const [a, setA] = useStateMM(data.me), [b, setB] = useStateMM(data.people.find(p => p.key !== data.me)?.key);
  const [pair, setPair] = useStateMM(null);
  const [error, setError] = useStateMM('');
  useEffectMM(() => {
    let live = true; setPair(null); setError('');
    if (!b) return;
    if (a === b) { setError(t.paSame); return; }
    mjApi(`/insights/pair?tz=${tz}&a=${a}&b=${b}`, { token: authToken }).then(r => live && setPair(r.pair)).catch(e => live && setError(e.status === 404 ? t.paNone : e.message));
    return () => { live = false; };
  }, [a, b]);
  const pick = (v, set, label) => <select className="pv-select" aria-label={label} value={v} onChange={e => set(e.target.value)}>{data.people.map(p => <option key={p.key} value={p.key}>{p.name}</option>)}</select>;
  const p = pair, days = p && Math.max(1, Math.round((Date.now() - new Date(p.since)) / 864e5));
  const rank = p && (p.games >= 50 ? 4 : p.games >= 25 ? 3 : p.games >= 10 ? 2 : p.games >= 4 ? 1 : 0);
  return (
    <div>
      <div className="pair-pick">{pick(a, setA, t.paFirst)}<span aria-hidden="true">×</span>{pick(b, setB, t.paSecond)}</div>
      {error && <p className="pv-hint">{error}</p>}
      {!p && !error && <Skeleton rows={4} />}
      {p && <>
        <div className="season" style={{ textAlign: 'center' }}>
          <div className="pv-sub">{fill(t.paDays, { n: days })}</div>
          <b style={{ display: 'block', margin: '6px 0', color: 'var(--gold)', font: '700 26px var(--serif)' }}>{t.paRanks.split('|')[rank]}</b>
          <div className="pv-sub">{fill(t.paTogether, { g: p.games, r: p.rounds })}</div>
        </div>
        <div className="pv-card versus">
          {[[t.paAbove, p.a.above, p.b.above], [t.statsWins, p.a.wins, p.b.wins], [t.paFed, p.a.fed, p.b.fed], [t.meNet, p.a.points, p.b.points]].map(([label, x, y], i) => (
            <div key={label}><b>{i === 3 ? plus(x) : x}</b><span>{label}</span><b>{i === 3 ? plus(y) : y}</b>
              {i < 2 && <i aria-hidden="true"><u style={{ width: `${x + y ? x / (x + y) * 100 : 50}%` }} /></i>}</div>
          ))}
        </div>
        <p style={{ textAlign: 'center', fontWeight: 600 }}>{p.net === 0 ? t.paEven : fill(t.paOwes, p.net > 0 ? { from: p.b.name, to: p.a.name, n: p.net } : { from: p.a.name, to: p.b.name, n: -p.net })}</p>
        <div className="pv-card">
          <div className="section-title">{t.paRecent}</div>
          <div className="streaks">{p.recent.map((v, i) => <span key={i} className={v > 0 ? 'a' : v < 0 ? 'b' : ''}>{v > 0 ? p.a.name.slice(0, 2) : v < 0 ? p.b.name.slice(0, 2) : '='}</span>)}</div>
          <p className="pv-hint" style={{ margin: '10px 0 0' }}>{fill(t.paClosest, { d: day(p.closest.at) })} {p.bothUp > 0 && fill(t.paBothUp, { n: p.bothUp })}</p>
        </div>
      </>}
    </div>
  );
}

// ---------- Player style cards ----------
const STYLE_ICON = { attack: '🐅', defence: '🐢', big: '🐉', self: '🦅', steady: '🐂', zen: '🐼' };
function StyleCard({ t, p }) {
  const s = p.style;
  return (
    <div className={'style-card ' + (s?.type || '')}>
      <div className="style-top"><span aria-hidden="true">{s ? STYLE_ICON[s.type] : '❔'}</span><div><b>{p.name}{p.breaks > 0 ? ` · 🗡 ${t.fx_breaker} ×${p.breaks}` : ''}</b><em>{s ? t['st_' + s.type] : t.stUnknown}</em></div></div>
      <p>{s ? t['sd_' + s.type] : t.stNeed}</p>
      {s && Object.entries(s.bars).map(([k, v]) => <div key={k} className="bar"><span>{t['sb_' + k]}</span><i><u style={{ width: v + '%' }} /></i><b>{v}</b></div>)}
    </div>
  );
}
function CardsView({ t, data }) {
  return <div className="style-cards">{data.people.map(p => <StyleCard key={p.key} t={t} p={p} />)}<p className="pv-hint">{t.stHow}</p></div>;
}

// ---------- 麻将图鉴 ----------
const HAND_ART = {
  allSeq: ['1m2m3m4p5p6p7s8s9s2p3p4p5s5s', 1], allTrip: ['2m2m2m5p5p5p8s8s8sEEE9m9m', 1], sevenPairs: ['1m1m4m4m2p2p7p7p3s3s8s8sCC', 2], mixFlush: ['1p2p3p5p5p5p7p8p9pEEEFF', 1], pureFlush: ['1s2s3s3s4s5s6s6s6s7s8s9s2s2s', 3],
  winByKong: ['🌸', 2], robbingKong: ['🥷', 3], lastTile: ['🌙', 2], smallDragons: ['CCCFFFPP2m3m4m6p6p6p', 3], bigDragons: ['CCCFFFPPP2m3m4m6p6p', 4], smallWinds: ['EEESSSWWWNN1s2s3s', 4], bigWinds: ['EEESSSWWWNNN5m5m', 5],
  allHonors: ['EEESSSCCCFFFPP', 5], fourKongs: ['3m3m3m3m7p7p7p7p9s9s9s9sEEEEPP', 5], thirteenOrphans: ['1m9m1p9p1s9sESWNCFPP', 5], nineGates: ['1m1m1m2m3m4m5m6m7m8m9m9m9m5m', 5], heavenly: ['⚡', 5], earthly: ['🌏', 5], noFlowers: ['🍃', 4], fourFlies: ['🧚', 4],
};
const TILE_TEXT = { m: ['#b3261e', '萬'], p: ['#1a5fa8', '筒'], s: ['#14663c', '条'] }, HONOR = { E: '东', S: '南', W: '西', N: '北', C: '中', F: '發', P: '' };
function HandArt({ art }) {
  const tiles = art.match(/\d[mps]|[ESWNCFP]/g);
  if (!tiles) return <span className="hand-emoji" aria-hidden="true">{art}</span>;
  return <span className="hand-tiles" aria-hidden="true">{tiles.map((x, i) => (x[1]
    ? <i key={i} style={{ color: TILE_TEXT[x[1]][0] }}>{x[0]}<small>{TILE_TEXT[x[1]][1]}</small></i>
    : <i key={i} style={{ color: x === 'C' ? '#b3261e' : x === 'F' ? '#14663c' : '#1d2a23' }}>{x === 'P' ? <u /> : HONOR[x]}</i>))}</span>;
}
const handName = (t, key) => getFanCategories(3, t).flatMap(c => c.items).find(i => i.key === key)?.label || key;
function HandsView({ t, data }) {
  const got = data.hands.filter(h => h.mine > 0).length;
  return (
    <div>
      <div className="season-note" style={{ fontSize: 14 }}><b>{fill(t.haGot, { n: got, all: data.hands.length })}</b></div>
      <div className="season-bar" style={{ marginTop: 8 }}><i style={{ width: `${got / data.hands.length * 100}%` }} /></div>
      <p className="pv-hint">{t.haHow}</p>
      <div className="hand-list">
        {data.hands.map(h => (
          <div key={h.key} className={'hand' + (h.mine ? ' done' : '')}>
            <div><b>{handName(t, h.key)}</b><small aria-label={`${HAND_ART[h.key][1]}/5`}>{'★'.repeat(HAND_ART[h.key][1])}</small></div>
            <HandArt art={HAND_ART[h.key][0]} />
            <small>{h.mine ? fill(t.haMine, { n: h.mine, d: day(h.first) }) : h.all ? fill(t.haOthers, { name: h.firstBy }) : t.haNobody}</small>
          </div>
        ))}
      </div>
    </div>
  );
}
// Optional tags when a win is recorded
function HandPicker({ t, mode, hand, setHand }) {
  const [open, setOpen] = useStateMM(hand.length > 0);
  const keys = Object.keys(HAND_ART).filter(k => mode === 3 || !['noFlowers', 'fourFlies'].includes(k));
  return (
    <div style={{ marginBottom: 18 }}>
      <button type="button" className="pv-link" style={{ paddingLeft: 0 }} aria-expanded={open} onClick={() => setOpen(!open)}>📖 {t.haAdd}{hand.length ? ` (${hand.length})` : ''} {open ? '▴' : '▾'}</button>
      {open && <div className="chips" style={{ marginBottom: 0 }}>{keys.map(k => <button type="button" key={k} className={hand.includes(k) ? 'active' : ''} aria-pressed={hand.includes(k)} onClick={() => setHand(hand.includes(k) ? hand.filter(x => x !== k) : [...hand, k])}>{handName(t, k)}</button>)}</div>}
    </div>
  );
}

// ---------- 名场面 ----------
function PhotosView({ t, authToken }) {
  const [photos, setPhotos] = useStateMM(null);
  const [more, setMore] = useStateMM(false);
  const [error, setError] = useStateMM('');
  const [open, setOpen] = useStateMM(null);
  const [full, setFull] = useStateMM('');
  const [ask, setAsk] = useStateMM(false);
  const shown = useRefMM(null);
  async function load(before) {
    setError('');
    try { const r = await mjApi('/photos' + (before ? `?before=${encodeURIComponent(before)}` : ''), { token: authToken }); setPhotos(p => [...(before ? p : []), ...r.photos]); setMore(r.hasMore); } catch (e) { setError(e.message); }
  }
  useEffectMM(() => { load(); }, []);
  async function show(p) {
    shown.current = p.id; setOpen(p); setFull(p.thumb);
    try { const r = await mjApi('/photos/' + p.id, { token: authToken }); if (shown.current === p.id) setFull(r.image); } catch (e) { setError(e.message); }
  }
  async function remove() {
    setAsk(false);
    try { await mjApi('/photos/' + open.id, { token: authToken, method: 'DELETE' }); setPhotos(ps => ps.filter(p => p.id !== open.id)); setOpen(null); } catch (e) { setError(e.message); setOpen(null); }
  }
  const title = p => [p.winner, p.fan != null && `${p.fan}${t.fanShort}`].filter(Boolean).join(' · ');
  return (
    <div>
      {error && <Problem>{error}</Problem>}
      {!photos && !error && <Skeleton rows={4} />}
      {photos?.length === 0 && <p className="pv-hint" style={{ textAlign: 'center', padding: '24px 0' }}>{t.phEmpty}</p>}
      <div className="photo-wall">{photos?.map(p => <button key={p.id} onClick={() => show(p)}><img src={p.thumb} alt={`${title(p)} ${p.caption || ''}`} /><b>{title(p)}</b><small>{day(p.startedAt)}</small></button>)}</div>
      {more && <button className="btn btn-secondary btn-block" onClick={() => load(photos.at(-1).createdAt)}>{t.phMore}</button>}
      <p className="pv-hint">{t.phPrivacy}</p>
      {open && (
        <div className="photo-full" role="dialog" aria-label={title(open)}>
          <img src={full} alt={title(open)} />
          <div><b>{title(open)}</b>{open.caption && <p>{open.caption}</p>}<small>{day(open.startedAt)}{open.round ? ` · ${fill(t.scRound, { n: open.round })}` : ''}</small></div>
          <div className="photo-actions">{open.canDelete && <button className="btn btn-danger" onClick={() => setAsk(true)}>{t.delete}</button>}<button className="btn btn-secondary" onClick={() => { shown.current = null; setOpen(null); }}>{t.close}</button></div>
          {ask && <ConfirmBox t={t} msg={t.phDelete} yes={t.delete} danger onYes={remove} onClose={() => setAsk(false)} />}
        </div>
      )}
    </div>
  );
}
// The camera button on a recorded round
function PhotoAdd({ t, upload, roundId }) {
  const [state, setState] = useStateMM('');
  const input = useRefMM(null);
  if (!upload) return null;
  async function add(e) {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    setState('busy');
    try { await upload(roundId, await photoToJpeg(file, 1280, 0.78), await photoToJpeg(file, 320, 0.7)); setState('done'); } catch (err) { setState(err.status ? err.message : t.phFailed); }
  }
  return (
    <span className="photo-add">
      <input ref={input} type="file" accept="image/*" hidden onChange={add} />
      <button type="button" disabled={state === 'busy'} onClick={() => input.current.click()}>📸 {state === 'busy' ? '…' : state === 'done' ? t.phSaved : t.phAdd}</button>
      {state && !['busy', 'done'].includes(state) && <small role="alert">{state}</small>}
    </span>
  );
}

// ---------- Records ----------
const RECORD_ICON = { match: '👑', round: '💥', run: '⚡', selfs: '✋', comeback: '🎢', long: '🌙' };
function RecordsView({ t, data }) {
  if (!data.records.length) return <p className="pv-hint">{t.reNone}</p>;
  return (
    <div>
      {Object.keys(RECORD_ICON).map(k => data.records.find(r => r.key === k)).filter(Boolean).map(r => (
        <div key={r.key} className="pv-row"><span className="rank-medal" aria-hidden="true">{RECORD_ICON[r.key]}</span><div style={{ flex: 1, minWidth: 0 }}><div className="pv-name">{t['rc_' + r.key]}</div><div className="pv-sub">{r.name ? `${r.name} · ` : ''}{day(r.at)}</div></div>
          <b style={{ font: '700 22px var(--mono)', color: 'var(--gold)' }}>{r.value}<small style={{ fontSize: 12 }}> {t['ru_' + r.key]}</small></b></div>
      ))}
      <p className="pv-hint">{t.reHow}</p>
    </div>
  );
}
// Watches the match being played and says so when it beats a record. Needs three earlier matches to compare with.
function RecordAlert({ t, authToken, sessionId, settings, players, rounds }) {
  const [known, setKnown] = useStateMM(null);
  const [news, setNews] = useStateMM(null);
  const said = useRefMM({});
  useEffectMM(() => {
    said.current = null; setKnown(null); setNews(null);
    if (authToken && sessionId) mjApi('/insights/records?not=' + encodeURIComponent(sessionId), { token: authToken }).then(r => { if (r.matches >= 3) setKnown(Object.fromEntries(r.records.map(x => [x.key, x.value]))); }).catch(() => {});
  }, [authToken, sessionId]);
  useEffectMM(() => {
    if (!known) return;
    const now = MJ.matchRecords(rounds, settings).filter(r => known[r.key] > 0 && r.value > known[r.key]);
    const first = said.current === null;   // records already broken when the app was reopened are old news
    const fresh = now.filter(r => !said.current?.[r.key]);
    said.current = Object.fromEntries(now.map(r => [r.key, true]));
    if (first || !fresh.length) return;
    setNews(['match', 'comeback', 'round', 'run', 'selfs', 'long'].map(k => fresh.find(r => r.key === k)).find(Boolean));
    const timer = setTimeout(() => setNews(null), 6000);
    return () => clearTimeout(timer);
  }, [rounds, known]);
  if (!news) return null;
  return <button className="record-toast" role="status" onClick={() => setNews(null)}><span aria-hidden="true">{RECORD_ICON[news.key]}</span><span><b>{t.reNew}</b>{news.seat !== null ? `${players[news.seat]} · ` : ''}{t['rc_' + news.key]} {news.value}</span></button>;
}

// ---------- Luck, seat, time, tired ----------
function Split({ t, title, prefix, data, bestText }) {
  return (
    <div className="pv-card">
      <div className="section-title">{title}</div>
      {data.rows.map(r => (
        <div key={r.key} className={'bar' + (data.best === r.key ? ' best' : '')}><span>{t[prefix + r.key]}</span><i><u style={{ width: Math.min(100, r.winRate * 1.5) + '%' }} /></i><b>{r.winRate}%</b><small style={{ color: tone(r.points) }}>{plus(r.points)}</small></div>
      ))}
      {bestText !== undefined && <p className="pv-hint" style={{ margin: '8px 0 0' }}>{bestText || t.anMore}</p>}
    </div>
  );
}
function AnalysisView({ t, data }) {
  const a = data.analysis, s = a.style;
  return (
    <div>
      <div className="pv-card">
        <div className="section-title">{t.anLuck}</div>
        {s ? <>
          <div className="gauge"><div><span aria-hidden="true">🍀</span><b>{s.luck}</b><small>{t.anLuckName}</small></div><div><span aria-hidden="true">🧠</span><b>{s.skill}</b><small>{t.anSkillName}</small></div></div>
          <p style={{ textAlign: 'center', fontWeight: 600, margin: '10px 0 4px' }}>{t[Math.abs(s.luck - s.skill) < 6 ? 'anBoth' : s.luck > s.skill ? 'anLucky' : 'anSkilled']}</p>
          <p className="pv-hint" style={{ margin: 0 }}>{t.anLuckHow}</p>
        </> : <p className="pv-hint">{t.stNeed}</p>}
      </div>
      <Split t={t} title={t.anSeat} prefix="an_" data={a.seats} bestText={a.seats.best ? fill(t.anBestSeat, { x: t['an_' + a.seats.best] }) : ''} />
      <Split t={t} title={t.anTime} prefix="an_" data={a.times} bestText={a.times.best ? fill(t.anBestTime, { x: t['an_' + a.times.best] }) : ''} />
      <Split t={t} title={t.anTired} prefix="an_" data={a.tired} bestText={a.tired.verdict ? t['anV_' + a.tired.verdict] : ''} />
    </div>
  );
}
Object.assign(window, { Sheet, HandArt, HAND_ART, Memories, HandPicker, PhotoAdd, RecordAlert });
