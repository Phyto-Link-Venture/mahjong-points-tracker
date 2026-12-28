// The announcer, and each player's own recorded shout.
const { useState: useStateVO, useEffect: useEffectVO, useRef: useRefVO } = React;
const TAG = { cmn: ['zh-CN', /^(zh|cmn)[-_](CN|Hans|SG|TW)/i], yue: ['zh-HK', /^(zh[-_](HK|Hant[-_]HK)|yue)/i], en: ['en-US', /^en/i] };
const STYLE = { host: { rate: 1.15, pitch: 1.25 }, uncle: { rate: 1, pitch: 0.75 }, master: { rate: 0.82, pitch: 0.95 } };
const synth = window.speechSynthesis || null;
let tapped = false, turn = 0, playing = null;
function firstTap() {
  tapped = true; removeEventListener('pointerdown', firstTap); removeEventListener('keydown', firstTap);
  if (synth && mjFx.get().voice) { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; synth.speak(u); }   // iPhones only speak later if the first call comes from a tap
}
addEventListener('pointerdown', firstTap); addEventListener('keydown', firstTap);
// A voice stored on the phone is preferred: it works offline and what it reads stays on the phone
function phoneVoice(lang) {
  const list = (synth?.getVoices() || []).filter(v => TAG[lang][1].test(v.lang));
  return list.find(v => v.localService) || list[0] || null;
}
const clips = new Map();
async function clip(url) {
  if (!clips.has(url)) clips.set(url, fetch(url).then(r => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('missing')))).then(b => mjAudio().decodeAudioData(b)));
  try { return await clips.get(url); } catch (e) { clips.delete(url); throw e; }
}
function playBuffer(buffer, volume) {
  return new Promise(done => {
    const a = mjAudio(), s = a.createBufferSource(), g = a.createGain();
    g.gain.value = volume; s.buffer = buffer; s.connect(g).connect(a.destination); s.onended = done; s.start(); playing = s;
  });
}
function hush() { turn++; synth?.cancel(); try { playing?.stop(); } catch {} playing = null; }
const hasClips = fx => VOICE_CLIPS.includes(`${fx.lang}-${fx.who}`);
const sayPhone = (fx, text, voice) => new Promise(done => {
  const u = new SpeechSynthesisUtterance(text);
  Object.assign(u, { voice, lang: voice.lang || TAG[fx.lang][0], volume: fx.volume, ...STYLE[fx.who] }); u.onend = u.onerror = done; synth.speak(u);
});
// items: line names, or { name, points } for the result with the player's name
async function speak(items, wait = 0) {
  const fx = mjFx.get();
  hush();
  if (!fx.voice || !tapped || document.visibilityState !== 'visible') return;
  const mine = turn, lines = VOICE_LINES[fx.lang]?.[fx.who];
  if (wait) await new Promise(r => setTimeout(r, wait));
  for (const item of items) {
    if (mine !== turn) return;
    const voice = phoneVoice(fx.lang);
    if (typeof item === 'object') {
      if (!fx.names || hasClips(fx) || !voice?.localService) continue;   // names are never sent to an online voice, nor mixed into another speaker's recording
      await sayPhone(fx, fx.lang === 'en' ? `${item.name} wins ${item.points}.` : `${item.name}，${fx.lang === 'yue' ? '贏' : '赢'}${item.points}分。`, voice);
    } else if (hasClips(fx) && mjAudio()) {
      try { const b = await clip(`voice/${fx.lang}-${fx.who}-${item}.mp3`); if (mine === turn) await playBuffer(b, fx.volume); } catch { if (voice && mine === turn) await sayPhone(fx, lines[item], voice); }
    } else if (voice) await sayPhone(fx, lines[item], voice);
  }
}
window.mjSpeak = (...lines) => speak(lines);
window.mjAnnounce = ({ e, players, next }) => {
  const main = e.limit ? 'limit' : e.breaker ? 'breaker' : e.banker >= 2 ? 'banker' : { self: 'self', discard: 'ron', draw: 'draw', penalty: 'penalty' }[e.kind];
  speak([main, ...(e.winner !== null ? [{ name: players[e.winner], points: e.deltas[e.winner] }] : []), ...(e.leader !== null ? ['leader'] : []), ...(next ? ['wealth'] : [])], 700);
};
window.mjFinal = ({ players, rounds, settings }) => { if (!rounds.length) return; const v = MJ.computeTotals(rounds, settings), top = Math.max(...v); speak(['final', ...(v.filter(x => x === top).length === 1 ? [{ name: players[v.indexOf(top)], points: top }] : [])]); };

// ---------- Settings ----------
function VoiceSettings({ t }) {
  const fx = useFx(), [, refresh] = useStateVO(0);
  useEffectVO(() => { if (!synth) return; const f = () => refresh(n => n + 1); synth.addEventListener?.('voiceschanged', f); return () => synth.removeEventListener?.('voiceschanged', f); }, []);
  const voice = phoneVoice(fx.lang), ready = hasClips(fx) || voice;
  const Chips = ({ k, values }) => <div className="chips" role="radiogroup" aria-label={t['vo_' + k]}>{values.map(v => <button key={v} role="radio" aria-checked={fx[k] === v} className={fx[k] === v ? 'active' : ''} onClick={() => mjFx.set({ [k]: v })}>{t['vo_' + v]}</button>)}</div>;
  const Row = ({ k }) => <div className="field-row"><div><div className="label">{t['set_' + k]}</div><div className="hint">{t['seth_' + k]}</div></div><button className={'toggle ' + (fx[k] ? 'on' : '')} role="switch" aria-checked={fx[k]} aria-label={t['set_' + k]} onClick={() => { mjFx.set({ [k]: !fx[k] }); hush(); }} /></div>;
  return (
    <div>
      <Row k="voice" />
      {fx.voice && <div style={{ marginTop: 12 }}>
        <Chips k="lang" values={['cmn', 'yue', 'en']} />
        <Chips k="who" values={['host', 'uncle', 'master']} />
        {ready ? <button className="btn btn-secondary btn-block" onClick={() => speak(['self', 'leader'])}>▶ {t.voTry}</button> : <p className="pv-hint" role="status">{t.voNone}</p>}
        {ready && !hasClips(fx) && <Row k="names" />}
        {ready && !hasClips(fx) && <p className="pv-hint" style={{ marginTop: 10 }}>{t.voPhone}</p>}
      </div>}
      <button className="btn btn-secondary btn-block" style={{ margin: '12px 0' }} onClick={() => { hush(); mjFx.set(fx.sound || fx.voice ? { sound: false, voice: false } : { sound: true, voice: true }); }}>{fx.sound || fx.voice ? `🔇 ${t.voMute}` : `🔊 ${t.voUnmute}`}</button>
    </div>
  );
}

// ---------- My own shout: at most 3 seconds, saved as plain sound without any extra data ----------
const RATE = 16000, LONGEST = 3;
async function toWav(blob) {
  const buffer = await mjAudio().decodeAudioData(await blob.arrayBuffer()), length = Math.min(LONGEST, buffer.duration);
  const off = new OfflineAudioContext(1, Math.max(1, Math.floor(length * RATE)), RATE), s = off.createBufferSource();
  s.buffer = buffer; s.connect(off.destination); s.start();
  const d = (await off.startRendering()).getChannelData(0), peak = d.reduce((m, v) => Math.max(m, Math.abs(v)), 0.01), v = new DataView(new ArrayBuffer(44 + d.length * 2));
  const put4 = (at, text) => [...text].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  put4(0, 'RIFF'); v.setUint32(4, 36 + d.length * 2, true); put4(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); put4(36, 'data'); v.setUint32(40, d.length * 2, true);
  d.forEach((x, i) => v.setInt16(44 + i * 2, x / peak * 0.9 * 32767, true));
  return new Uint8Array(v.buffer);
}
const to64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192)); return btoa(s); };
const from64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const shouts = new Map();
window.mjShout = async (userId, token) => {
  if (!mjFx.get().sound || !mjAudio()) return;
  try {
    if (!shouts.has(userId)) shouts.set(userId, mjApi('/look/shout/' + userId, { token }).then(r => mjAudio().decodeAudioData(from64(r.sound).buffer)));
    playBuffer(await shouts.get(userId), mjFx.get().volume);
  } catch (e) { if (e.status !== 404) shouts.delete(userId); playSound('horn'); }   // deleted or not shared yet: do not ask again
};
function ShoutField({ t, authToken, value, onChange }) {
  const [state, setState] = useStateVO('loading'), [error, setError] = useStateVO(''), [left, setLeft] = useStateVO(0), sound = useRefVO(null), rec = useRefVO(null);
  useEffectVO(() => {
    let live = true;
    mjApi('/look/shout', { token: authToken }).then(r => { if (live) { sound.current = r.sound && from64(r.sound); setState(r.sound ? 'saved' : 'none'); } }).catch(() => live && setState('none'));
    return () => { live = false; if (rec.current?.state === 'recording') rec.current.stop(); };
  }, []);
  async function record() {
    setError(''); mjWake(); hush();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true }), r = new MediaRecorder(stream), parts = [];
      rec.current = r; r.ondataavailable = e => parts.push(e.data);
      const clock = setInterval(() => setLeft(n => n - 1), 1000), stop = setTimeout(() => r.state === 'recording' && r.stop(), LONGEST * 1000);
      r.onstop = async () => {
        clearInterval(clock); clearTimeout(stop); stream.getTracks().forEach(x => x.stop()); setState('saving');
        try {
          const wav = await toWav(new Blob(parts, { type: r.mimeType }));
          await mjApi('/look/shout', { token: authToken, method: 'PUT', body: { sound: to64(wav) } });
          sound.current = wav; shouts.clear(); setState('saved'); onChange('own');
        } catch (e) { setError(e.message && e.status ? e.message : t.shFail); setState(sound.current ? 'saved' : 'none'); }
      };
      r.start(); setLeft(LONGEST); setState('recording');
    } catch { setError(t.shDenied); }
  }
  async function play() { mjWake(); try { playBuffer(await mjAudio().decodeAudioData(sound.current.slice().buffer), mjFx.get().volume); } catch { setError(t.shFail); } }
  async function remove() { try { await mjApi('/look/shout', { token: authToken, method: 'DELETE' }); sound.current = null; shouts.clear(); setState('none'); window.dispatchEvent(new Event('mj-look')); if (value === 'own') onChange('none'); } catch (e) { setError(e.message); } }
  return (
    <div className="shout">
      <div className="shout-row">
        {state === 'recording' ? <button className="btn btn-danger" onClick={() => rec.current.stop()}>■ {t.shStop} ({Math.max(0, left)})</button> : <button className="btn btn-secondary" disabled={state === 'saving' || state === 'loading'} onClick={record}>🎤 {state === 'saving' ? t.shSaving : state === 'saved' ? t.shAgain : t.shRecord}</button>}
        {state === 'saved' && <><button className="btn btn-secondary" onClick={play}>▶ {t.shPlay}</button><button className="pv-link" onClick={remove}>{t.delete}</button></>}
      </div>
      {state === 'saved' && <div className="field-row"><div className="label">{t.shUse}</div><button className={'toggle ' + (value === 'own' ? 'on' : '')} role="switch" aria-checked={value === 'own'} aria-label={t.shUse} onClick={() => onChange(value === 'own' ? 'none' : 'own')} /></div>}
      {error && <p role="alert" style={{ color: 'var(--red)', fontSize: 13 }}>{error}</p>}
      <p className="pv-hint">{t.shHow}</p>
    </div>
  );
}
Object.assign(window, { VoiceSettings, ShoutField });
