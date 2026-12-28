// Fun during a match: effects, sounds, commentary, fortune, missions, guesses, replay, newspaper, festivals, treats, TV and the fan guide.
// Everything here reads the rounds. Scores are never changed.
const { useState: useStateFU, useEffect: useEffectFU, useRef: useRefFU, useMemo: useMemoFU } = React;

// ---------- Choices kept on this phone ----------
const FX_KEY = 'mahjong-fx';
const FX_DEFAULT = { fx: true, sound: true, volume: 0.7, festival: true, talk: true, voice: true, lang: 'cmn', who: 'host', names: true };
const mjFx = {
  get: () => { try { return { ...FX_DEFAULT, ...JSON.parse(localStorage.getItem(FX_KEY)) }; } catch { return { ...FX_DEFAULT }; } },
  set(change) { try { localStorage.setItem(FX_KEY, JSON.stringify({ ...mjFx.get(), ...change })); } catch {} window.dispatchEvent(new Event('mj-fx')); },
};
function useFx() {
  const [fx, setFx] = useStateFU(mjFx.get);
  useEffectFU(() => { const sync = () => setFx(mjFx.get()); window.addEventListener('mj-fx', sync); return () => window.removeEventListener('mj-fx', sync); }, []);
  return fx;
}

// ---------- Sounds: made on the phone, nothing to download. Silent until the first tap ----------
let audio = null;
const wake = () => {
  if (!audio) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return; audio = new A(); }
  if (audio.state === 'suspended') audio.resume().catch(() => {});
};
['pointerdown', 'keydown'].forEach(e => window.addEventListener(e, wake, { passive: true }));
function tone(out, at, freq, length, { type = 'sine', gain = 0.3, to } = {}) {
  const o = audio.createOscillator(), g = audio.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, at); if (to) o.frequency.exponentialRampToValueAtTime(to, at + length);
  g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(gain, at + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, at + length);
  o.connect(g).connect(out); o.start(at); o.stop(at + length + 0.05);
}
let noiseBuffer = null;
function noise(out, at, length, { freq = 1200, q = 0.8, gain = 0.3, type = 'bandpass' } = {}) {
  if (!noiseBuffer) { noiseBuffer = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate); const d = noiseBuffer.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const s = audio.createBufferSource(), f = audio.createBiquadFilter(), g = audio.createGain();
  s.buffer = noiseBuffer; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q;
  g.gain.setValueAtTime(gain, at); g.gain.exponentialRampToValueAtTime(0.0001, at + length);
  s.connect(f).connect(g).connect(out); s.start(at, Math.random()); s.stop(at + length + 0.05);
}
const SOUNDS = {
  gong: (o, t) => { [110, 163, 221, 297, 412].forEach((f, i) => tone(o, t, f, 2.2 - i * 0.3, { gain: 0.24 / (i + 1), to: f * 0.985 })); noise(o, t, 0.25, { freq: 900, gain: 0.12 }); },
  drum: (o, t) => [0, 0.22, 0.44, 0.55, 0.66].forEach(d => { tone(o, t + d, 150, 0.28, { gain: 0.6, to: 48 }); noise(o, t + d, 0.05, { freq: 500, gain: 0.16 }); }),
  coins: (o, t) => [0, 0.07, 0.15, 0.21, 0.32, 0.4].forEach((d, i) => { tone(o, t + d, 2100 + (i * 397) % 1300, 0.25, { type: 'triangle', gain: 0.13 }); tone(o, t + d, 3300 + (i * 211) % 900, 0.16, { gain: 0.07 }); }),
  cheer: (o, t) => { [700, 1100, 1600].forEach((f, i) => noise(o, t + i * 0.05, 1.1, { freq: f, q: 2, gain: 0.2 })); [523, 659, 784].forEach((f, i) => tone(o, t + i * 0.09, f, 0.5, { type: 'triangle', gain: 0.12 })); },
  firecracker: (o, t) => { for (let i = 0; i < 16; i++) noise(o, t + i * 0.055 + (i % 3) * 0.012, 0.07, { freq: 1500 + (i % 4) * 700, gain: 0.45, q: 0.5 }); },
  horn: (o, t) => [392, 523, 659, 784].forEach((f, i) => { tone(o, t + i * 0.13, f, i === 3 ? 0.7 : 0.2, { type: 'sawtooth', gain: 0.09 }); tone(o, t + i * 0.13, f * 1.003, i === 3 ? 0.7 : 0.2, { type: 'square', gain: 0.04 }); }),
  boom: (o, t) => { tone(o, t, 120, 0.8, { gain: 0.8, to: 32 }); noise(o, t, 0.6, { freq: 300, type: 'lowpass', gain: 0.6 }); },
  oops: (o, t) => [330, 294, 247, 196].forEach((f, i) => tone(o, t + i * 0.16, f, 0.22, { type: 'triangle', gain: 0.2, to: f * 0.94 })),
  tick: (o, t) => tone(o, t, 900, 0.05, { type: 'square', gain: 0.05 }),
};
function playSound(name, delay = 0) {
  const fx = mjFx.get();
  if (!fx.sound || !audio || audio.state !== 'running' || !SOUNDS[name]) return false;
  const out = audio.createGain(); out.gain.value = fx.volume; out.connect(audio.destination);
  SOUNDS[name](out, audio.currentTime + 0.01 + delay); setTimeout(() => out.disconnect(), (delay + 3.5) * 1000);
  return true;
}
const WIN_SOUNDS = ['none', 'gong', 'drum', 'coins', 'cheer', 'firecracker', 'horn'];
function WinSoundField({ t, value, onChange, authToken }) {
  return (
    <div>
      <div className="section-title" style={{ marginTop: 6 }}>{t.wsTitle}</div>
      <div className="chips">{WIN_SOUNDS.map(s => <button key={s} className={value === s ? 'active' : ''} aria-pressed={value === s} onClick={() => { onChange(s); wake(); setTimeout(() => playSound(s), 60); }}>{t['ws_' + s]}</button>)}</div>
      {window.ShoutField && <ShoutField t={t} authToken={authToken} value={value} onChange={onChange} />}
    </div>
  );
}

// ---------- Commentary ----------
const pickLine = (t, key, seed) => { const lines = t[key].split('|'); return lines[FUN.hash(seed) % lines.length]; };
function commentOf(t, e, players, seed) {
  const values = { w: players[e.winner], l: players[e.loser], f: e.fan, n: e.breaker || e.banker, x: players[e.leader] };
  const key = e.kind === 'penalty' ? 'co_penalty' : e.kind === 'draw' ? 'co_draw' : e.breaker ? 'co_breaker' : e.limit ? 'co_limit' : e.banker >= 3 ? 'co_banker' : e.leader !== null ? 'co_leader' : e.kind === 'self' ? 'co_self' : 'co_ron';
  return putText(pickLine(t, key, seed), values);
}

// ---------- The big moment after a round ----------
function EffectLayer({ t, settings, players, rounds, sessionId, authToken }) {
  const fx = useFx(), seen = useRefFU(null), [show, setShow] = useStateFU(null);
  const last = rounds[rounds.length - 1];
  useEffectFU(() => {
    const ids = rounds.map(r => r.id), before = seen.current;
    seen.current = { sessionId, ids };
    if (!before || before.sessionId !== sessionId || !last || ids.length !== before.ids.length + 1 || !before.ids.every((id, i) => id === ids[i])) return;   // only a round just added
    const e = FUN.eventOf(rounds, settings, rounds.length - 1, sessionId);
    if (fx.fx) { setShow({ e, id: last.id }); }
    const own = e.winner !== null ? settings.looks?.[e.winner]?.sound : null;
    if (e.limit) playSound('boom'); else if (e.kind === 'discard') playSound('firecracker'); else if (e.kind === 'self') playSound('gong'); else playSound('oops');
    if (own === 'own') { if (authToken && settings.playerIds?.[e.winner]) window.mjShout?.(settings.playerIds[e.winner], authToken); } else if (own && own !== 'none') playSound(own, 0.5);
    if (e.wealth) playSound('coins', 0.9);
    window.mjAnnounce?.({ e, players, next: settings.fun && FUN.wealth(sessionId, rounds.length) });
    const timer = setTimeout(() => setShow(null), 2300);
    return () => clearTimeout(timer);
  }, [rounds, sessionId]);
  if (!show) return null;
  const { e } = show, big = e.limit ? 'limit' : e.kind;
  const tags = [e.breaker && `🗡 ${t.fx_breaker}`, e.banker >= 2 && putText(t.fx_banker, { n: e.banker }), e.wealth && `🧧 ${t.fx_wealth}`, e.leader !== null && putText(t.fx_leader, { x: players[e.leader] })].filter(Boolean);
  const bits = { limit: '🔥', self: '🪙', discard: '🧨', draw: '🍃', penalty: '⚠️' }[big];
  return (
    <button className={'fx fx-' + big} onClick={() => setShow(null)} aria-label={t.close}>
      {Array.from({ length: big === 'draw' || big === 'penalty' ? 6 : 16 }, (_, i) => <i key={i} aria-hidden="true" style={{ left: `${(i * 61) % 97}%`, animationDelay: `${(i % 7) * 0.08}s`, fontSize: 18 + (i * 7) % 16 }}>{bits}</i>)}
      <span className="fx-card" role="status">
        <b>{t['fx_' + big]}</b>
        {e.winner !== null && <em>{players[e.winner]} +{e.deltas[e.winner]}</em>}
        {e.kind === 'discard' && <small>{putText(t.fx_from, { l: players[e.loser] })}</small>}
        {tags.map(x => <strong key={x}>{x}</strong>)}
      </span>
    </button>
  );
}

// ---------- Under the score: commentary, god of wealth, koi, missions and guesses ----------
function MatchFun({ t, settings, players, rounds, sessionId, onSettings, authToken }) {
  const fx = useFx(), [open, setOpen] = useStateFU(null), n = rounds.length;
  const line = useMemoFU(() => (n && fx.talk ? commentOf(t, FUN.eventOf(rounds, settings, n - 1, sessionId), players, rounds[n - 1].id) : ''), [rounds, t, fx.talk]);
  const { koi, jinx } = FUN.moods(rounds, settings.mode);
  return (
    <div>
      {settings.fun && FUN.wealth(sessionId, n) && <div className="wealth-bar">🧧 <b>{t.weTitle}</b> {putText(t.weHow, { n: FUN.XP.wealth })}</div>}
      {line && <p className="comment" role="status">🎙 {line}</p>}
      {(koi >= 0 || jinx >= 0) && <div className="moods">{koi >= 0 && <span>🎏 {t.moKoi} {players[koi]}</span>}{jinx >= 0 && <span>🌧 {t.moJinx} {players[jinx]}</span>}</div>}
      {settings.fun && onSettings && <div className="fun-row"><button onClick={() => { setOpen('missions'); window.mjSpeak?.('mission'); }}>🤫 {t.miTitle}</button><button onClick={() => setOpen('guess')}>🔮 {t.guTitle}</button></div>}
      {open === 'missions' && <Sheet t={t} title={t.miTitle} onClose={() => setOpen(null)}><Missions t={t} settings={settings} players={players} rounds={rounds} sessionId={sessionId} /></Sheet>}
      {open === 'guess' && <Sheet t={t} title={t.guTitle} onClose={() => setOpen(null)}><Guesses t={t} settings={settings} players={players} rounds={rounds} onSettings={onSettings} /></Sheet>}
    </div>
  );
}
const missionText = (t, m) => putText(t['mi_' + m.key], { n: m.goal });
function Missions({ t, settings, players, rounds, sessionId, reveal }) {
  const [shown, setShown] = useStateFU(-1);
  return (
    <div>
      {!reveal && <p className="pv-hint">{putText(t.miHow, { n: FUN.XP.mission, m: FUN.MIN_ROUNDS })}</p>}
      {players.map((p, i) => {
        const m = FUN.mission(sessionId, i, rounds, settings), open = reveal || shown === i;
        return <div key={i} className={'pv-row mission' + (reveal && m.done ? ' done' : '')}><div style={{ flex: 1, minWidth: 0 }}><div className="pv-name">{p}</div><div className="pv-sub">{open ? `${missionText(t, m)} · ${m.done ? `✓ ${t.miDone}` : `${m.value}/${m.goal}`}` : '••••••'}</div></div>
          {!reveal && <button className="btn btn-secondary hold" onPointerDown={() => setShown(i)} onPointerUp={() => setShown(-1)} onPointerLeave={() => setShown(-1)} onPointerCancel={() => setShown(-1)} onContextMenu={e => e.preventDefault()} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') setShown(i); }} onKeyUp={() => setShown(-1)} onBlur={() => setShown(-1)}>{t.miHold}</button>}</div>;
      })}
    </div>
  );
}
function Guesses({ t, settings, players, rounds, onSettings }) {
  const locked = rounds.length > 1, guesses = settings.guesses || [];
  return (
    <div>
      <p className="pv-hint">{locked ? t.guLocked : putText(t.guHow, { n: FUN.XP.guess })}</p>
      {players.map((p, i) => <div key={i} className="pv-card" style={{ marginTop: 0 }}><div className="pv-name" style={{ marginBottom: 8 }}>{putText(t.guWho, { p })}</div><div className="chips" style={{ margin: 0 }}>{players.map((q, k) => <button key={k} disabled={locked} className={guesses[i] === k ? 'active' : ''} aria-pressed={guesses[i] === k} onClick={() => onSettings({ guesses: players.map((_, s) => (s === i ? k : guesses[s] ?? null)) })}>{q}</button>)}</div></div>)}
    </div>
  );
}
// At the end: who finished their mission, guessed right, met the god of wealth
function FunResult({ t, settings, players, rounds, sessionId }) {
  if (!settings.fun || !rounds.length) return null;
  const session = { id: sessionId, mode: settings.mode, settings, rounds };
  return (
    <div className="pv-card">
      <div className="section-title">{t.miReveal}</div>
      <Missions reveal t={t} settings={settings} players={players} rounds={rounds} sessionId={sessionId} />
      {players.map((p, i) => { const b = FUN.bonusOf(session, i); return <div key={i} className="pv-line"><span style={{ flex: 1 }}>{p}</span><span className="pv-sub">{[b.mission && '🤫', b.wealth && '🧧', b.guess && '🔮'].filter(Boolean).join(' ')}</span><b style={{ color: 'var(--gold)' }}>+{b.xp} XP</b></div>; })}
      <p className="pv-hint" style={{ margin: '8px 0 0' }}>{putText(t.miOnlyXp, { n: FUN.MIN_ROUNDS })}</p>
    </div>
  );
}

// ---------- Today's fortune ----------
const TILES34 = [...'mps'].flatMap(s => Array.from({ length: 9 }, (_, i) => `${i + 1}${s}`)).concat([...'ESWNCFP']);
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
function FortuneCard({ t, user }) {
  const [open, setOpen] = useStateFU(() => { try { return localStorage.getItem('mahjong-fortune') === today(); } catch { return false; } });
  if (!user) return null;
  const f = FUN.fortune(user.id, today());
  function draw() { setOpen(true); try { localStorage.setItem('mahjong-fortune', today()); } catch {} if (f.level >= 4) playSound('coins'); else playSound('gong'); window.mjSpeak?.('fortune' + f.level); }
  if (!open) return <button className="fortune closed" onClick={draw}><span aria-hidden="true">🥠</span><span><b>{t.foTitle}</b><small>{t.foTap}</small></span></button>;
  return (
    <div className="fortune"><span className="fortune-mark">{t.foLevels.split('|')[f.level]}</span>
      <span><b>{t.foTitle} {'★'.repeat(f.level)}{'☆'.repeat(5 - f.level)}</b><small>{t.foTips.split('|')[f.tip]}</small><small>{t.foSeat} {[t.scEast, t.scSouth, t.scWest, t.scNorth][f.wind]} · {t.foTile}</small></span><HandArt art={TILES34[f.tile]} /></div>
  );
}

// ---------- Festivals: the lunar calendar on the phone knows the dates, so this works every year ----------
let lunar = null;
function festivalOn(date) {
  try {
    lunar ||= new Intl.DateTimeFormat('en-u-ca-chinese', { month: 'numeric', day: 'numeric' });
    const p = Object.fromEntries(lunar.formatToParts(date).map(x => [x.type, x.value])), m = p.month, d = Number(p.day);
    if ((m === '12' && d >= 23) || (m === '1' && d <= 15)) return 'spring';
    if (m === '5' && d <= 5) return 'boat';
    if (m === '8' && d >= 9 && d <= 16) return 'moon';
  } catch {}
  return null;
}
const FEST = { spring: ['🧧', '🏮', '🧨', '🏮', '🧧'], boat: ['🎏', '🌿', '🐲', '🌿', '🎏'], moon: ['🐇', '🥮', '🌕', '🥮', '🐇'] };
function Festival({ t }) {
  const fx = useFx(), f = festivalOn(new Date());
  if (!f || !fx.festival) return null;
  return <div className={'festival f-' + f}>{FEST[f].slice(0, 2).map((x, i) => <span key={i} aria-hidden="true">{x}</span>)}<b>{t['fe_' + f]}</b>{FEST[f].slice(3).map((x, i) => <span key={i} aria-hidden="true">{x}</span>)}</div>;
}

// ---------- Replay ----------
function Replay({ t, settings, players, rounds, sessionId, onClose }) {
  const [at, setAt] = useStateFU(0), [playing, setPlaying] = useStateFU(true), [fast, setFast] = useStateFU(false);
  useEffectFU(() => { window.mjSpeak?.('start'); return () => window.mjSpeak?.(); }, []);
  useEffectFU(() => {
    if (!playing) return;
    if (at >= rounds.length) { setPlaying(false); return; }
    const timer = setTimeout(() => { setAt(at + 1); const e = FUN.eventOf(rounds, settings, at, sessionId); if (!fast) { playSound(e.limit ? 'boom' : e.kind === 'discard' ? 'firecracker' : e.kind === 'self' ? 'coins' : 'tick'); window.mjAnnounce?.({ e, players }); } }, fast ? 450 : 2400);
    return () => clearTimeout(timer);
  }, [at, playing, fast]);
  const e = at ? FUN.eventOf(rounds, settings, at - 1, sessionId) : null;
  return (
    <Sheet t={t} title={t.rpTitle} onClose={onClose}>
      <ScoreArea t={t} settings={settings} players={players} rounds={rounds.slice(0, at)} />
      <p className="comment" style={{ minHeight: 44 }}>{e ? `${putText(t.scRound, { n: at })}: ${commentOf(t, e, players, rounds[at - 1].id)}` : t.rpStart}</p>
      <input type="range" className="replay-range" min={0} max={rounds.length} value={at} aria-label={t.rpTitle} onChange={x => { setPlaying(false); setAt(Number(x.target.value)); }} />
      <div className="photo-actions"><button className="btn btn-primary" onClick={() => { if (at >= rounds.length) setAt(0); setPlaying(!playing); }}>{playing ? `⏸ ${t.rpPause}` : `▶ ${t.rpPlay}`}</button><button className="btn btn-secondary" aria-pressed={fast} onClick={() => setFast(!fast)}>{fast ? '1×' : '4×'}</button></div>
    </Sheet>
  );
}

// ---------- Newspaper ----------
async function shareCanvas(canvas, name) {
  const blob = await new Promise(ok => canvas.toBlob(ok, 'image/jpeg', 0.92)), file = new File([blob], name, { type: 'image/jpeg' });
  if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const url = URL.createObjectURL(blob), a = Object.assign(document.createElement('a'), { href: url, download: name });
  a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
}
function newsOf(t, settings, players, rounds, sessionId, date) {
  const totals = MJ.computeTotals(rounds, settings), order = totals.map((_, i) => i).sort((a, b) => totals[b] - totals[a]), top = order[0], low = order.at(-1);
  const events = rounds.map((_, i) => FUN.eventOf(rounds, settings, i, sessionId)), wins = events.filter(e => e.winner !== null);
  const best = [...wins].sort((a, b) => b.deltas[b.winner] - a.deltas[a.winner])[0], fed = players.map((_, i) => events.filter(e => e.kind === 'discard' && e.loser === i).length), maxFed = Math.max(...fed);
  const run = Math.max(0, ...wins.map(e => e.banker)), breaker = [...wins].sort((a, b) => b.breaker - a.breaker)[0];
  const lead = events.filter(e => e.leader !== null).length, gap = totals[top] - totals[order[1]];
  const kind = totals[top] === totals[order[1]] ? 'tie' : lead >= 4 ? 'swing' : gap >= 100 ? 'crush' : gap <= 10 ? 'close' : 'win', v = { w: players[top], l: players[low], n: totals[top], g: gap, x: lead };
  return {
    title: putText(pickLine(t, 'nw_' + kind, sessionId + kind), v), sub: putText(pickLine(t, 'nw_sub', sessionId + 'sub'), { ...v, r: rounds.length }),
    rows: order.map(i => [players[i], sign2(totals[i]), `${wins.filter(e => e.winner === i).length}`]),
    facts: [best && [t.nwBest, putText(t.nwBestV, { w: players[best.winner], n: best.deltas[best.winner], r: events.indexOf(best) + 1 })], maxFed > 1 && [t.nwFed, `${players.filter((_, i) => fed[i] === maxFed).join('、')} · ${maxFed}`], run >= 3 && [t.nwRun, `${players[wins.find(e => e.banker === run).winner]} · ${run}`], breaker?.breaker && [t.fx_breaker, players[breaker.winner]], [t.nwLead, `${lead}`]].filter(Boolean),
    joke: putText(pickLine(t, 'nw_joke', sessionId + 'joke'), v), date: new Date(date).toLocaleDateString(mjLocale(), { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' }),
  };
}
const sign2 = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v);
async function drawNews(canvas, n, t) {
  const W = 1080, H = 1500, x = canvas.getContext('2d'), SERIF = '"Noto Serif SC", serif', SANS = '"Noto Sans SC", sans-serif';
  canvas.width = W; canvas.height = H;
  const words = JSON.stringify(n) + t.nwName + t.nwTable + t.nwAd + '0123456789+−';
  await Promise.all([`700 60px ${SERIF}`, `400 30px ${SANS}`, `700 30px ${SANS}`].map(f => document.fonts.load(f, words).catch(() => {})));
  x.fillStyle = '#f3ead6'; x.fillRect(0, 0, W, H); x.strokeStyle = x.fillStyle = '#221c14';
  const text = (s, cx, y, font, align = 'center', max = W - 140, color = '#221c14') => { x.textAlign = align; x.fillStyle = color; x.font = font; const size = Number(font.match(/(\d+)px/)[1]), w = x.measureText(s).width; if (w > max) x.font = font.replace(/\d+px/, Math.floor(size * max / w) + 'px'); x.fillText(s, cx, y); };
  const wrap = (s, cx, y, font, max, step, align, lines = 3) => {
    x.font = font; const parts = s.match(/[ -~\u2018-\u201d]+? |[ -~\u2018-\u201d]+|./gu) || []; let line = '', out = [];
    if (x.measureText(s).width < max * 1.3) { text(s, cx, y, font, align, max); return y + step; }   // a little too long: smaller, not a lonely last word
    for (const p of parts) { if (x.measureText(line + p).width > max && line) { out.push(line); line = p; } else line += p; } out.push(line);
    if (out.length > lines) out = [...out.slice(0, lines - 1), out.slice(lines - 1).join('')];
    out.forEach((l, i) => text(l, cx, y + i * step, font, align, max)); return y + out.length * step;
  };
  const rule = (y, h = 3) => x.fillRect(60, y, W - 120, h);
  text(t.nwName, W / 2, 150, `700 112px ${SERIF}`); rule(182, 6); rule(194, 2); text(n.date, W / 2, 240, `400 30px ${SANS}`); rule(262, 2);
  let y = wrap(n.title, W / 2, 360, `700 76px ${SERIF}`, W - 140, 92, 'center', 2); y = wrap(n.sub, W / 2, y - 14, `400 34px ${SANS}`, W - 160, 48, 'center', 2);
  x.fillStyle = '#a8181c'; x.fillRect(60, y, W - 120, 62); text(t.nwTable, W / 2, y + 44, `700 34px ${SERIF}`, 'center', 800, '#ffe9b0'); y += 62;
  n.rows.forEach(([name, p, wins], i) => { text(['🥇', '🥈', '🥉', '4'][i], 110, y + 56, `700 42px ${SANS}`); text(name, 170, y + 56, `700 40px ${SANS}`, 'left', 440); text(`${wins} ${t.nwWins}`, 760, y + 54, `400 30px ${SANS}`, 'right', 200); text(p, W - 80, y + 58, `700 48px "JetBrains Mono", monospace`, 'right', 220, p[0] === '+' ? '#14663c' : p[0] === '−' ? '#a8181c' : '#221c14'); y += 80; x.fillStyle = '#221c14'; rule(y, 1); });
  y += 60;
  n.facts.forEach(([a, b]) => { text(a, 70, y, `700 32px ${SERIF}`, 'left', 330, '#a8181c'); text(b, W - 70, y, `400 32px ${SANS}`, 'right', 580); y += 56; });
  x.fillStyle = '#221c14'; rule(y - 14, 2); x.strokeRect(60, y + 20, W - 120, 190); text(t.nwAd, W / 2, y + 76, `700 32px ${SERIF}`); wrap(n.joke, W / 2, y + 130, `400 32px ${SANS}`, W - 180, 46, 'center', 2);
  text(`${t.appName} · mahjong.phytolink-venture.com`, W / 2, H - 40, `400 24px ${SANS}`, 'center', 900, '#6b5f4c');
}
function Newspaper({ t, settings, players, rounds, sessionId, onClose }) {
  const canvas = useRefFU(null), n = useMemoFU(() => newsOf(t, settings, players, rounds, sessionId, settings.startedAt || rounds[0]?.ts || Date.now()), [t]);
  const [ready, setReady] = useStateFU(false);
  useEffectFU(() => { drawNews(canvas.current, n, t).then(() => setReady(true)); }, [n]);
  return <Sheet t={t} title={t.nwName} onClose={onClose}><canvas ref={canvas} role="img" aria-label={`${n.title}. ${n.sub} ${n.rows.map(r => r.slice(0, 2).join(' ')).join(', ')}. ${n.facts.map(f => f.join(' ')).join('. ')}`} className="review-card" /><button className="btn btn-primary btn-block btn-lg" disabled={!ready} onClick={() => shareCanvas(canvas.current, 'mahjong-news.jpg')}>{t.rvShare}</button></Sheet>;
}

// ---------- Who treats, and splitting supper ----------
function Treat({ t, settings, players, rounds, onClose }) {
  const totals = MJ.computeTotals(rounds, settings), [mode, setMode] = useStateFU('fair'), [at, setAt] = useStateFU(-1), [spin, setSpin] = useStateFU(false), [bill, setBill] = useStateFU(''), [how, setHow] = useStateFU('equal'), timer = useRefFU(null);
  useEffectFU(() => () => clearTimeout(timer.current), []);
  const weights = totals.map(v => (mode === 'fair' ? 1 : Math.max(0, v))), sum = weights.reduce((a, b) => a + b, 0) || 0, use = sum ? weights : totals.map(() => 1), all = sum || totals.length;
  function go() {
    let r = Math.random() * all, chosen = use.findIndex(w => (r -= w) < 0); if (chosen < 0) chosen = use.findLastIndex(w => w > 0);
    const steps = players.length * 4 + chosen + 1; setSpin(true);
    const step = k => { setAt(k % players.length); playSound('tick'); if (k + 1 < steps) timer.current = setTimeout(() => step(k + 1), 60 + (k / steps) ** 3 * 320); else { setSpin(false); playSound('cheer'); } };
    step(0);
  }
  const cents = Math.round((Number(bill) || 0) * 100), share = how === 'equal' || !totals.some(v => v > 0) ? totals.map(() => 1) : totals.map(v => Math.max(0, v)), parts = share.reduce((a, b) => a + b, 0);
  const pay = share.map(s => Math.floor(cents * s / parts)); let rest = cents - pay.reduce((a, b) => a + b, 0); for (let i = 0; rest > 0; i = (i + 1) % pay.length) if (share[i]) { pay[i]++; rest--; }
  return (
    <Sheet t={t} title={t.trTitle} onClose={onClose}>
      <div className="section-title">🍻 {t.trWho}</div>
      <div className="chips">{['fair', 'rich'].map(k => <button key={k} disabled={spin} className={mode === k ? 'active' : ''} aria-pressed={mode === k} onClick={() => { setMode(k); setAt(-1); }}>{t['tr_' + k]}</button>)}</div>
      <div className={'treat n' + players.length}>{players.map((p, i) => <div key={i} className={at === i ? (spin ? 'on' : 'on won') : ''}>{p}</div>)}</div>
      <button className="btn btn-primary btn-block btn-lg" disabled={spin} onClick={go}>{t.trGo}</button>
      <p role="status" style={{ textAlign: 'center', minHeight: 24, fontWeight: 600, color: 'var(--gold)' }}>{!spin && at >= 0 ? putText(t.trWon, { p: players[at] }) : ''}</p>
      <div className="section-title" style={{ marginTop: 18 }}>🍜 {t.aaTitle}</div>
      <input type="number" inputMode="decimal" min="0" className="pv-select" aria-label={t.aaBill} placeholder={t.aaBill} value={bill} onChange={e => setBill(e.target.value)} />
      <div className="chips">{['equal', 'winner'].map(k => <button key={k} className={how === k ? 'active' : ''} aria-pressed={how === k} onClick={() => setHow(k)}>{t['aa_' + k]}</button>)}</div>
      {cents > 0 && pay.map((v, i) => <div key={i} className="pv-line"><span className="pv-name" style={{ flex: 1 }}>{players[i]}</span><b style={{ fontFamily: 'var(--mono)' }}>{t.settlementCurrency} {(v / 100).toFixed(2)}</b></div>)}
      <p className="pv-hint" style={{ marginTop: 10 }}>{t.aaHow}</p>
    </Sheet>
  );
}

// ---------- TV mode ----------
function TvMode({ t, settings, players, rounds, sessionId, authToken, onClose }) {
  const box = useRefFU(null), n = rounds.length, totals = MJ.computeTotals(rounds, settings), colors = settings.playerColors || MJ.PLAYER_COLORS;
  useEffectFU(() => {
    let lock = null, live = true;
    box.current.requestFullscreen?.().catch(() => {});
    const keep = () => { if (document.visibilityState === 'visible') navigator.wakeLock?.request('screen').then(l => { if (live) lock = l; else l.release(); }).catch(() => {}); };
    keep(); document.addEventListener('visibilitychange', keep);
    return () => { live = false; lock?.release().catch(() => {}); document.removeEventListener('visibilitychange', keep); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); };
  }, []);
  const e = n ? FUN.eventOf(rounds, settings, n - 1, sessionId) : null;
  return (
    <div className="tv" ref={box} role="dialog" aria-label={t.tvTitle}>
      <button className="close-btn" aria-label={t.close} onClick={onClose}>×</button>
      <div className="tv-scene"><ScoreArea t={t} settings={settings} players={players} rounds={rounds} /></div>
      <div className="tv-side">
        <Festival t={t} />
        {totals.map((v, i) => ({ v, i })).sort((a, b) => b.v - a.v).map(({ v, i }, k) => <div key={i} className="tv-row"><span>{['🥇', '🥈', '🥉', '4'][k]}</span><i style={{ background: colors[i] }} /><b>{players[i]}</b><em style={{ color: v > 0 ? 'var(--green-pos)' : v < 0 ? 'var(--red)' : 'var(--cream)' }}>{sign2(v)}</em></div>)}
        {e && <p className="comment">🎙 {commentOf(t, e, players, rounds[n - 1].id)}</p>}
      </div>
      <EffectLayer authToken={authToken} t={t} settings={settings} players={players} rounds={rounds} sessionId={sessionId} />
    </div>
  );
}

// ---------- Beginner guide ----------
function FanGuide({ t, mode = 3 }) {
  const cats = getFanCategories(mode, t);
  return (
    <div>
      <div className="pv-card" style={{ marginTop: 0 }}><b>{t.guideHow}</b><ol className="guide-steps">{t.guideSteps.split('|').map((s, i) => <li key={i}>{s}</li>)}</ol><HandArt art="1m2m3m4p5p6p7s8s9sEEE5m5m" /><small className="pv-sub">{t.guideExample}</small></div>
      {cats.map(c => <div key={c.title}><div className="section-title" style={{ marginTop: 18 }}>{c.title}</div>{c.items.map(i => <div key={i.key} className="hand done plain"><div><b>{i.label}</b><small>{i.fan === 'limit' ? t.guideLimit : `${i.fan} ${t.fanShort}`}</small></div>{HAND_ART[i.key] && /\d[mps]|[ESWNCFP]{3}/.test(HAND_ART[i.key][0]) && <HandArt art={HAND_ART[i.key][0]} />}<small>{t['hx_' + i.key]}</small></div>)}</div>)}
      <p className="pv-hint" style={{ marginTop: 12 }}>{t.guideRules}</p>
    </div>
  );
}

// ---------- Settings ----------
function FxSettings({ t }) {
  const fx = useFx();
  const Row = ({ k }) => <div className="field-row"><div><div className="label">{t['set_' + k]}</div>{t['seth_' + k] && <div className="hint">{t['seth_' + k]}</div>}</div><button className={'toggle ' + (fx[k] ? 'on' : '')} role="switch" aria-checked={fx[k]} aria-label={t['set_' + k]} onClick={() => mjFx.set({ [k]: !fx[k] })} /></div>;
  return (
    <div>
      <Row k="fx" /><Row k="talk" /><Row k="festival" /><Row k="sound" />
      <div className="field-row"><div className="label">{t.set_volume}</div><input type="range" min="0" max="1" step="0.05" value={fx.volume} aria-label={t.set_volume} disabled={!fx.sound && !fx.voice} onChange={e => mjFx.set({ volume: Number(e.target.value) })} onPointerUp={() => playSound('coins')} /></div>
      {window.VoiceSettings && <VoiceSettings t={t} />}
      <p className="pv-hint">{t.set_silent}</p>
    </div>
  );
}
Object.assign(window, { mjFx, useFx, playSound, EffectLayer, MatchFun, FunResult, FortuneCard, Festival, festivalOn, Replay, Newspaper, Treat, TvMode, FanGuide, FxSettings, WinSoundField, mjAudio: () => audio, mjWake: wake, commentOf });
