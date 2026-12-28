// Account area: activity log, API keys, what's new. Plus version prompts and the assistant.
const { useState: useStateAC, useEffect: useEffectAC, useRef: useRefAC } = React;

// Colours live in styles.css. "bar" is the phone's status bar colour. The choice is kept on this phone.
const MJ_THEMES = [
  { id: 'jade', mark: '發', bar: '#1e3028' },
  { id: 'porcelain', mark: '青', bar: '#0d1838' },
  { id: 'lacquer', mark: '中', bar: '#350c0e' },
  { id: 'ink', mark: '墨', bar: '#070a09' },
  { id: 'paper', mark: '萬', bar: '#f3ece0' },
  { id: 'neon', mark: '夜', bar: '#0b0716' },
  { id: 'sakura', mark: '樱', bar: '#fdeef2' },
  { id: 'nyonya', mark: '娘', bar: '#d9efe9' },
  { id: 'panda', mark: '熊', bar: '#ffffff' },
  { id: 'rosewood', mark: '檀', bar: '#1c0f1a' },
];
const currentTheme = () => (MJ_THEMES.find(x => x.id === document.documentElement.dataset.theme) || MJ_THEMES[0]).id;
function applyTheme(id) {
  document.documentElement.dataset.theme = id;
  document.querySelector('meta[name=theme-color]').content = MJ_THEMES.find(x => x.id === id).bar;
  window.dispatchEvent(new Event('mj-theme'));
}
applyTheme(currentTheme());

function ThemePicker({ t }) {
  const [theme, setTheme] = useStateAC(currentTheme);
  useEffectAC(() => {
    const sync = () => setTheme(currentTheme());
    window.addEventListener('mj-theme', sync);
    return () => window.removeEventListener('mj-theme', sync);
  }, []);
  function pick(id) { applyTheme(id); try { localStorage.setItem('mahjong-theme', id); } catch {} }
  return (
    <div className="theme-row" role="radiogroup" aria-label={t.thTitle}>
      {MJ_THEMES.map(x => (
        <button key={x.id} type="button" role="radio" aria-checked={theme === x.id} onClick={() => pick(x.id)}>
          <span className="theme-swatch" data-theme={x.id} aria-hidden="true">{x.mark}</span>{t['th_' + x.id]}
        </button>
      ))}
    </div>
  );
}
window.ThemePicker = ThemePicker;

function AccountView({ t, authToken, initialTab, onClose }) {
  const [tab, setTab] = useStateAC(initialTab || 'news');
  const tabs = [...(authToken ? [['activity', t.acActivity], ['keys', t.acKeys]] : []), ['news', t.acNews]];
  return (
    <div className="sheet-backdrop" style={{ zIndex: 400 }} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sheet">
        <div className="sheet-header"><h2>{tabs.find(([k]) => k === tab)[1]}</h2><button className="close-btn" aria-label={t.close} onClick={onClose}>×</button></div>
        <div className="tabbar" role="tablist">{tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
        <div className="sheet-body">
          {tab === 'activity' && <ActivityTab t={t} authToken={authToken} />}
          {tab === 'keys' && <KeysTab t={t} authToken={authToken} />}
          {tab === 'news' && <NewsTab t={t} />}
        </div>
      </div>
    </div>
  );
}

function ActivityTab({ t, authToken, users }) {
  const [who, setWho] = useStateAC('');
  const [filter, setFilter] = useStateAC('');
  const [from, setFrom] = useStateAC('');
  const [data, setData] = useStateAC(null);
  const [error, setError] = useStateAC('');
  const latest = useRefAC(0);
  async function load(before) {
    const request = ++latest.current;
    setError('');
    const q = new URLSearchParams({ ...(users ? (who ? { user: who } : { all: '1' }) : {}), ...(filter ? { action: filter } : {}), ...(from ? { from: new Date(from + 'T00:00').toISOString() } : {}), ...(before ? { before } : {}) });
    try {
      const d = await mjApi(`/activity?${q}`, { token: authToken });
      if (request !== latest.current) return;
      setData(prev => ({ ...d, entries: before ? [...prev.entries, ...d.entries] : d.entries }));
    } catch (e) { if (request === latest.current) setError(e.message); }
  }
  useEffectAC(() => { setData(null); load(); }, [filter, from, who]);
  return (
    <div>
      {users && <select className="pv-select" aria-label={t.tabPlayers} value={who} onChange={e => setWho(e.target.value)}><option value="">{t.adEveryone}</option>{users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</select>}
      <div className="chips">
        {[['', t.acAll], ['session', t.acGames], ['player', t.acPlayers], ['auth', t.acSignIn], ['apikey', t.acKeys], ...(users ? [['admin', t.adTitle]] : [])].map(([k, l]) =>
          <button key={k} className={filter === k ? 'active' : ''} aria-pressed={filter === k} onClick={() => setFilter(k)}>{l}</button>)}
        <input type="date" aria-label={t.acFrom} value={from} onChange={e => setFrom(e.target.value)} />
      </div>
      {error ? <LoadError t={t} message={error} onRetry={() => load()} /> : !data ? <Skeleton rows={4} /> : (
        <div>
          {data.entries.length === 0 && <p className="pv-hint">{t.acEmpty}</p>}
          {data.entries.map(e => (
            <div key={e.id} className="pv-row"><div>
              <div style={{ fontSize: 14 }}>{mjActivity(e.summary)}</div>
              <div className="pv-sub">{new Date(e.createdAt).toLocaleString(mjLocale())}{e.actor ? ` · ${t.acBy} ${e.actor}` : ''}{e.actorType === 'admin' ? ` (${t.adTitle})` : e.actorType === 'api_key' ? ' (API)' : e.actorType === 'ai_agent' ? ' (AI)' : ''}{e.owner ? ` · ${t.adIn} ${e.owner}` : ''}</div>
            </div></div>
          ))}
          {data.hasMore && <button className="btn btn-ghost btn-block" onClick={() => load(data.entries.at(-1).createdAt)}>{t.loadMore}</button>}
        </div>
      )}
    </div>
  );
}

// Admin: all accounts, everyone's activity, and opening a player's account.
// The player's token is only handed to the stats screens; this phone's own sign-in and current game are untouched.
function AdminView({ t, authToken, onClose }) {
  const [tab, setTab] = useStateAC('users');
  const [users, setUsers] = useStateAC(null);
  const [error, setError] = useStateAC('');
  const [busy, setBusy] = useStateAC(false);
  const [viewing, setViewing] = useStateAC(null);
  async function load() { setError(''); try { setUsers((await mjApi('/admin/users', { token: authToken })).users); } catch (e) { setError(e.message); } }
  useEffectAC(() => { load(); }, []);
  async function open(u) {
    setBusy(true); setError('');
    try {
      const { token, user } = await mjApi(`/admin/users/${u.id}/open`, { token: authToken, method: 'POST' });
      setViewing({ token, user, friends: await mjApi('/friends', { token }) });
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  if (viewing) return <StatsView t={t} authToken={viewing.token} viewing={viewing.user.name} friends={viewing.friends} onClose={() => { setViewing(null); load(); }} />;
  const day = d => new Date(d).toLocaleDateString(mjLocale());
  return (
    <div className="sheet-backdrop" style={{ zIndex: 400 }} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sheet">
        <div className="sheet-header"><h2>{t.adTitle}</h2><button className="close-btn" aria-label={t.close} onClick={onClose}>×</button></div>
        <div className="tabbar" role="tablist">{[['users', t.adUsers], ['log', t.acActivity]].map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
        <div className="sheet-body">
          {error && <LoadError t={t} message={error} onRetry={load} />}
          {!users ? !error && <Skeleton rows={5} /> : tab === 'log' ? <ActivityTab t={t} authToken={authToken} users={users} /> : (
            <div>
              <p className="pv-hint">{t.adHint}</p>
              {users.map(u => (
                <div key={u.id} className="pv-row">
                  <div style={{ minWidth: 0 }}>
                    <div className="pv-name">{u.name}{u.isAdmin ? ` · ${t.adTitle}` : ''}</div>
                    <div className="pv-sub" style={{ overflowWrap: 'anywhere' }}>{u.email}</div>
                    <div className="pv-sub">{u.games} {t.statsGamesSuffix} · {u.lastActive ? `${t.adLast} ${day(u.lastActive)}` : t.adNever}</div>
                  </div>
                  {!u.isAdmin && <button className="btn btn-secondary" disabled={busy} onClick={() => open(u)}>{t.adOpen}</button>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function KeysTab({ t, authToken }) {
  const [keys, setKeys] = useStateAC(null);
  const [name, setName] = useStateAC('');
  const [write, setWrite] = useStateAC(false);
  const [secret, setSecret] = useStateAC('');
  const [error, setError] = useStateAC('');
  const [busy, setBusy] = useStateAC(false);
  const [revoke, setRevoke] = useStateAC(null);
  async function load() { try { setKeys((await mjApi('/keys', { token: authToken })).keys); } catch (e) { setError(e.message); } }
  useEffectAC(() => { load(); }, []);
  async function run(fn) { setBusy(true); setError(''); try { await fn(); await load(); } catch (e) { setError(e.message); } finally { setBusy(false); setRevoke(null); } }
  const create = e => { e.preventDefault(); run(async () => {
    const r = await mjApi('/keys', { token: authToken, method: 'POST', body: { name, write } });
    setSecret(r.secret); setName(''); setWrite(false);
  }); };
  return (
    <div>
      <p className="pv-hint">{t.keyHint}</p>
      <div className="pv-url">API: {window.location.origin}/api/v1<br />MCP: {window.location.origin}/api/mcp<br />Authorization: Bearer mjk_…</div>
      {secret && <div className="pv-card" style={{ borderColor: 'var(--gold)' }}><div style={{ fontSize: 13, marginBottom: 8 }}>{t.keyOnce}</div><div className="pv-url" style={{ userSelect: 'all' }}>{secret}</div></div>}
      <form onSubmit={create} style={{ margin: '16px 0' }}>
        <input type="text" aria-label={t.keyName} placeholder={t.keyName} value={name} maxLength={60} onChange={e => setName(e.target.value)} style={{ width: '100%' }} />
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 }}>
          <label style={{ fontSize: 13, display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={write} onChange={e => setWrite(e.target.checked)} />{t.keyWrite}</label>
          <button className="btn btn-primary" disabled={busy || !name.trim()}>{t.keyCreate}</button>
        </div>
      </form>
      {error && <div role="alert" style={{ color: 'var(--red)', fontSize: 13, marginBottom: 10 }}>{error}</div>}
      {!keys && !error && <Skeleton rows={2} />}
      {(keys || []).map(k => (
        <div key={k.id} className="pv-row">
          <div><div className="pv-name">{k.name}</div><div className="pv-sub">{k.prefix}… · {k.scopes.map(x => t['key_' + x]).join(' + ')} · {k.lastUsedAt ? `${t.keyUsed} ${new Date(k.lastUsedAt).toLocaleDateString(mjLocale())}` : t.keyNever}</div></div>
          <button className="pv-link" onClick={() => setRevoke(k)}>{t.keyRevoke}</button>
        </div>
      ))}
      {revoke && <ConfirmBox t={t} msg={t.keyRevokeConfirm} yes={t.keyRevoke} danger onClose={() => setRevoke(null)}
        onYes={() => run(() => mjApi(`/keys/${revoke.id}`, { token: authToken, method: 'DELETE' }))} />}
    </div>
  );
}

const SEEN_KEY = 'mahjong-seen-version';
function NewsTab({ t }) {
  const [data, setData] = useStateAC(null);
  const [error, setError] = useStateAC('');
  async function load() {
    setError('');
    try { setData(await mjApi('/changelog')); localStorage.setItem(SEEN_KEY, window.APP_VERSION); } catch (e) { setError(e.message); }
  }
  useEffectAC(() => { load(); }, []);
  if (error) return <LoadError t={t} message={error} onRetry={load} />;
  if (!data) return <Skeleton rows={4} />;
  const zh = t === window.I18N.zh;
  return data.releases.map(r => (
    <div key={r.version} style={{ marginBottom: 24 }}>
      <div style={{ fontFamily: 'var(--serif)', fontSize: 18 }}>{zh ? r.titleZh : r.title}</div>
      <div className="pv-sub" style={{ marginBottom: 12 }}>{r.version} · {r.date}</div>
      {r.items.map((it, i) => (
        <div key={i} style={{ display: 'flex', gap: 10, marginBottom: 10, fontSize: 14, lineHeight: 1.5 }}>
          <span className={'nw nw-' + it.type}>{t['nw' + it.type]}</span>
          <div>{zh ? it.textZh : it.text}{!zh && it.why && <div className="pv-sub">{it.why}</div>}</div>
        </div>
      ))}
    </div>
  ));
}

// Asks the server whether this app version is still fine. Offline = keep playing.
function VersionGate({ t }) {
  const [status, setStatus] = useStateAC('current');
  useEffectAC(() => {
    const check = () => mjApi(`/version?platform=web&version=${window.APP_VERSION}`).then(r => setStatus(r.status)).catch(() => {});
    check();
    const iv = setInterval(check, 30 * 60000);
    return () => clearInterval(iv);
  }, []);
  async function update() {
    try {
      for (const k of await caches.keys()) await caches.delete(k);
      const reg = await navigator.serviceWorker?.getRegistration();
      await reg?.update();
    } catch {}
    window.location.reload();
  }
  if (status === 'forced') return (
    <div className="sheet-backdrop" style={{ zIndex: 10000, alignItems: 'center' }}>
      <div className="confirm" role="alertdialog"><h3>{t.verForced}</h3><p>{t.verForcedHint}</p><button className="btn btn-primary btn-block" onClick={update}>{t.verUpdate}</button></div>
    </div>
  );
  if (status === 'optional') return (
    <div className="update-bar" role="status">
      <span>{t.verNew}</span>
      <button className="btn btn-primary" onClick={update}>{t.verUpdate}</button>
      <button className="pv-link" onClick={() => setStatus('current')}>{t.verLater}</button>
    </div>
  );
  return null;
}

function AssistantSheet({ t, authToken, onClose }) {
  const [messages, setMessages] = useStateAC([]);
  const [draft, setDraft] = useStateAC('');
  const [busy, setBusy] = useStateAC(false);
  const abort = useRefAC(null);
  const end = useRefAC(null);
  useEffectAC(() => {
    mjApi('/ai/chat', { token: authToken }).then(d => setMessages(m => [...d.messages, ...m])).catch(() => {});
    return () => abort.current?.abort();
  }, []);
  useEffectAC(() => { end.current?.scrollIntoView({ block: 'end' }); }, [messages]);

  const append = (text, error) => setMessages(m => [...m.slice(0, -1), { role: 'assistant', content: m.at(-1).content + text, error }]);
  async function send(e) {
    e.preventDefault();
    const message = draft.trim();
    if (!message || busy) return;
    setDraft(''); setBusy(true);
    setMessages(m => [...m, { role: 'user', content: message }, { role: 'assistant', content: '' }]);
    abort.current = new AbortController();
    try {
      const res = await fetch('/api/ai/chat', { method: 'POST', signal: abort.current.signal, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` }, body: JSON.stringify({ message }) });
      if (!res.ok) throw new Error();
      const reader = res.body.getReader(), decoder = new TextDecoder();
      let buffer = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split('\n\n'); buffer = parts.pop();
        for (const part of parts) { const d = JSON.parse(part.slice(5)); if (d.error) throw new Error(); append(d.text); }
      }
    } catch (err) { if (err.name !== 'AbortError') append(t.aiError, true); }
    finally { setBusy(false); }
  }
  return (
    <div className="sheet-backdrop" style={{ zIndex: 420 }} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sheet">
        <div className="sheet-header"><h2>{t.aiTitle}</h2><button className="close-btn" aria-label={t.close} onClick={onClose}>×</button></div>
        <div className="sheet-body" aria-live="polite">
          <p className="pv-hint">{t.aiHint}</p>
          {messages.map((m, i) => <div key={i} className={'msg msg-' + m.role} style={m.error ? { color: 'var(--red)' } : null}>{m.content || '…'}</div>)}
          <div ref={end} />
        </div>
        <form className="sheet-footer" onSubmit={send}>
          <input type="text" aria-label={t.aiTitle} value={draft} maxLength={1000} placeholder={t.aiPh} onChange={e => setDraft(e.target.value)} style={{ flex: 1, minWidth: 0 }} />
          {busy ? <button type="button" className="btn btn-secondary" onClick={() => abort.current?.abort()}>{t.aiStop}</button>
            : <button className="btn btn-primary" disabled={!draft.trim()}>{t.aiSend}</button>}
        </form>
      </div>
    </div>
  );
}

Object.assign(window, { AdminView, AccountView, VersionGate, AssistantSheet });
