// Player profile: my own stats, the claim-link screen and the invite sheet
const { useState: useStatePV, useEffect: useEffectPV } = React;

const signed = v => (v > 0 ? '+' : '') + v;
const signColor = v => (v > 0 ? 'var(--green-pos)' : v < 0 ? 'var(--red)' : 'var(--muted)');

function Skeleton({ rows = 3 }) {
  return <div aria-busy="true">{Array.from({ length: rows }, (_, i) => <div key={i} className="skeleton" />)}</div>;
}
function LoadError({ t, message, onRetry }) {
  return (
    <div style={{ textAlign: 'center', padding: 20 }}>
      <div style={{ color: 'var(--red)', fontSize: 13, marginBottom: 12 }}>{message}</div>
      <button className="btn btn-secondary" onClick={onRetry}>{t.retry}</button>
    </div>
  );
}
function ConfirmBox({ t, msg, danger, yes, onYes, onClose }) {
  return (
    <div className="sheet-backdrop" style={{ zIndex: 500, alignItems: 'center' }} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="confirm">
        <p>{msg}</p>
        <div className="confirm-actions">
          <button className="btn btn-secondary" onClick={onClose}>{t.cancel}</button>
          <button className={'btn ' + (danger ? 'btn-danger' : 'btn-primary')} onClick={onYes}>{yes}</button>
        </div>
      </div>
    </div>
  );
}

function TrendLine({ points, label }) {
  if (points.length < 2) return null;
  const W = 320, H = 96, pad = 6;
  const values = [0, ...points.map(p => p.total)];
  const min = Math.min(...values), max = Math.max(...values), span = max - min || 1;
  const x = i => pad + i * (W - pad * 2) / (values.length - 1);
  const y = v => pad + (max - v) * (H - pad * 2) / span;
  return (
    <div className="pv-card">
      <div className="section-title">{label}</div>
      <div style={{ display: 'flex', gap: 8 }}>
        <div className="pv-axis"><span>{signed(max)}</span><span>{signed(min)}</span></div>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${label}: ${signed(values.at(-1))}`} style={{ flex: 1, minWidth: 0 }}>
          <line x1={pad} x2={W - pad} y1={y(0)} y2={y(0)} stroke="var(--felt-line)" strokeDasharray="3 4" />
          <polyline points={values.map((v, i) => `${x(i)},${y(v)}`).join(' ')} fill="none" stroke="var(--gold)" strokeWidth="2" strokeLinejoin="round" />
          <circle cx={x(values.length - 1)} cy={y(values.at(-1))} r="4" fill="var(--gold)" />
        </svg>
      </div>
    </div>
  );
}

const BADGES = [
  ['🀄', 'games', 10, p => p.gamesPlayed], ['🏆', 'first', 5, p => p.firstPlaces], ['🔥', 'streak', 3, p => p.bestStreak],
  ['💯', 'wins', 100, p => p.wins], ['✋', 'self', 50, p => p.selfDrawWins], ['💥', 'limit', 10, p => p.limitHands],
];
function Badges({ t, p }) {
  return (
    <div className="pv-card">
      <div className="section-title">{t.baTitle}</div>
      <div className="badge-grid">
        {BADGES.map(([icon, key, goal, value]) => {
          const now = value(p), done = now >= goal;
          return (
            <div key={key} className={'badge' + (done ? ' done' : '')}>
              <span aria-hidden="true">{icon}</span><b>{t['ba_' + key]}</b>
              <small>{done ? t.baDone : `${now}/${goal}`}</small>
              <i style={{ width: `${Math.min(100, now / goal * 100)}%` }} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

const TITLE_ICON = { champion: '👑', winRate: '🎯', selfDraw: '✋', limit: '💥', streak: '🔥', defence: '🛡️', dealIn: '🧨', regular: '🀄' };
function RankingTab({ t, authToken, range, season }) {
  const [data, setData] = useStatePV(null);
  const [error, setError] = useStatePV('');
  const [sort, setSort] = useStatePV('netPoints');
  async function load() { setError(''); try { setData(await mjApi('/ranking?' + range, { token: authToken })); } catch (e) { setError(e.message); } }
  useEffectPV(() => { load(); }, [authToken]);
  if (error) return <LoadError t={t} message={error} onRetry={load} />;
  if (!data) return <Skeleton rows={4} />;
  if (!data.players.length) return <p className="pv-hint" style={{ textAlign: 'center', padding: '24px 0' }}>{season === 'all' ? t.meNoRounds : t.seEmpty}</p>;
  const players = [...data.players].sort((a, b) => b[sort] - a[sort]);
  const place = p => 1 + players.filter(x => x[sort] > p[sort]).length;
  const show = p => (sort === 'netPoints' ? signed(p.netPoints) : sort === 'winRate' ? p.winRate + '%' : p.firstPlaces);
  const unit = key => (['winRate', 'defence', 'dealIn'].includes(key) ? '%' : key === 'champion' ? '' : t['tiu_' + key]);
  return (
    <div>
      <div className="chips">{[['netPoints', t.meNet], ['winRate', t.statsWinRate], ['firstPlaces', t.meFirst]].map(([k, l]) => <button key={k} className={sort === k ? 'active' : ''} aria-pressed={sort === k} onClick={() => setSort(k)}>{l}</button>)}</div>
      {players.map(p => (
        <div key={p.name} className={'pv-row rank-row' + (place(p) === 1 ? ' first' : '')}>
          <span className="rank-medal">{['🥇', '🥈', '🥉'][place(p) - 1] || place(p)}</span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="pv-name">{p.name}{p.me ? ` (${t.suYou})` : ''}</div>
            <div className="pv-sub">{p.gamesPlayed} {t.statsGamesSuffix} · {t.statsWinRate} {p.winRate}% · {t.meDealIn} {p.dealInRate}%</div>
          </div>
          <b style={{ fontFamily: 'var(--mono)', fontSize: 18, color: sort === 'netPoints' ? signColor(p.netPoints) : 'var(--gold)' }}>{show(p)}</b>
        </div>
      ))}
      {data.players.length < 2 && <p className="pv-hint">{t.raAlone}</p>}
      {data.titles.length > 0 && <div className="section-title" style={{ marginTop: 20 }}>{t.raTitles}</div>}
      <div className="title-grid">
        {data.titles.map(x => (
          <div key={x.key} className={'title-card' + (x.key === 'champion' ? ' first' : '')}>
            <span aria-hidden="true">{TITLE_ICON[x.key]}</span>
            <b>{t['ti_' + x.key]}</b>
            <em>{x.names.join('、')}</em>
            <small>{t['tid_' + x.key]} {x.key === 'champion' ? '+' : ''}{x.value}{unit(x.key)}</small>
          </div>
        ))}
      </div>
      {data.titles.length > 0 && <p className="pv-hint">{t.raMin.replace('{n}', data.minRounds)}</p>}
    </div>
  );
}

function ProfileTab({ t, authToken, range, season }) {
  const [profile, setProfile] = useStatePV(null);
  const [names, setNames] = useStatePV([]);
  const [error, setError] = useStatePV('');
  const [busy, setBusy] = useStatePV(false);
  const [unlink, setUnlink] = useStatePV(null);

  async function load() {
    setError('');
    try {
      const [p, pl] = await Promise.all([mjApi('/profile?' + range, { token: authToken }), mjApi('/players', { token: authToken })]);
      setProfile(p.profile); setNames(pl.details);
    } catch (e) { setError(e.message); }
  }
  useEffectPV(() => { load(); }, [authToken]);

  async function act(fn) {
    setBusy(true);
    try { await fn(); await load(); } catch (e) { setError(e.message); } finally { setBusy(false); setUnlink(null); }
  }

  if (error) return <LoadError t={t} message={error} onRetry={load} />;
  if (!profile) return <Skeleton rows={4} />;
  const p = profile;

  if (p.links.length === 0) {
    const free = names.filter(n => !n.link);
    return (
      <div>
        <h3 style={{ margin: '4px 0 8px', fontFamily: 'var(--serif)' }}>{t.meEmptyTitle}</h3>
        <p className="pv-hint">{free.length ? t.meEmptyHint : t.meNoGames}</p>
        {free.map(n => (
          <div key={n.name} className="pv-row">
            <div><div className="pv-name">{n.name}</div><div className="pv-sub">{n.games} {t.statsGamesSuffix}</div></div>
            <button className="btn btn-secondary" disabled={busy}
              onClick={() => act(() => mjApi('/links/self', { token: authToken, method: 'POST', body: { name: n.name } }))}>{t.meThisIsMe}</button>
          </div>
        ))}
      </div>
    );
  }

  const cells = [
    [t.meGames, p.gamesPlayed], [t.statsWins, p.wins], [t.meFirst, p.firstPlaces],
    [t.meDealIn, p.dealInRate + '%'], [t.statsAvgFan, p.avgFan], [t.meBestFan, p.bestFan || '–'],
    [t.meSelfDraw, p.selfDrawWins], [t.statsLimit, p.limitHands], [t.statsDecided, p.decidedRounds],
  ];
  return (
    <div>
      <div className="pv-card pv-hero">
        <div>
          <div className="pv-sub">{p.name}</div>
          <div className="pv-big">{p.winRate}%</div>
          <div className="pv-sub">{t.statsWinRate}</div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div className="pv-big" style={{ color: signColor(p.netPoints) }}>{signed(p.netPoints)}</div>
          <div className="pv-sub">{t.meNet} · {p.netCash < 0 ? '−' : '+'}{t.settlementCurrency} {Math.abs(p.netCash).toFixed(2)}</div>
        </div>
      </div>
      <p className="pv-hint">{t.meWinHint}</p>
      {p.gamesPlayed === 0 && <p className="pv-hint">{season === 'all' ? t.meNoRounds : t.seEmpty}</p>}
      <div className="pv-grid">
        {cells.map(([label, value]) => <div key={label} className="pv-cell"><b>{value}</b><span>{label}</span></div>)}
      </div>

      <Badges t={t} p={p} />
      <TrendLine points={p.trend} label={t.meTrend} />

      {p.opponents.length > 0 && (
        <div className="pv-card">
          <div className="section-title">{t.meOpponents}</div>
          {p.opponents.slice(0, 8).map(o => (
            <div key={o.name} className="pv-line">
              <span className="pv-name">{o.name}</span>
              <span className="pv-sub">{o.games} {t.statsGamesSuffix}</span>
              <span style={{ fontFamily: 'var(--mono)', color: signColor(o.myWins - o.theirWins) }}>{t.meH2H} {o.myWins}–{o.theirWins}</span>
            </div>
          ))}
        </div>
      )}

      {p.games.length > 0 && <div className="section-title" style={{ marginTop: 20 }}>{t.meRecent}</div>}
      {p.games.slice(0, 20).map(g => (
        <div key={g.id} className="pv-row">
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 13 }}>{g.players.map((x, i) => (
              <span key={i} style={{ marginRight: 10, whiteSpace: 'nowrap', fontWeight: x.me ? 700 : 400, color: x.me ? 'var(--cream)' : 'var(--muted)' }}>{x.name} {signed(x.points)}</span>
            ))}</div>
            <div className="pv-sub">{new Date(g.startedAt).toLocaleDateString(mjLocale())} · {g.rounds} {t.historyRounds} · {t.meLinkedBy} {g.recordedBy}</div>
          </div>
          <div style={{ fontFamily: 'var(--mono)', fontWeight: 700, color: signColor(g.points) }}>#{g.rank}</div>
        </div>
      ))}

      <div className="section-title" style={{ marginTop: 20 }}>{t.meLinked}</div>
      {p.links.map(l => (
        <div key={l.id} className="pv-row">
          <div><div className="pv-name">{l.name}</div><div className="pv-sub">{l.own ? t.meLinkedOwn : `${t.meLinkedBy} ${l.owner}`} · {l.games} {t.statsGamesSuffix}</div></div>
          <button className="pv-link" onClick={() => setUnlink(l)}>{t.meUnlink}</button>
        </div>
      ))}
      {unlink && <ConfirmBox t={t} msg={t.meUnlinkConfirm} yes={t.meUnlink} danger onClose={() => setUnlink(null)}
        onYes={() => act(() => mjApi(`/links/${unlink.id}`, { token: authToken, method: 'DELETE' }))} />}
    </div>
  );
}

// Shown to the scorekeeper: the link to send
function InviteSheet({ t, invite, onClose }) {
  const [copied, setCopied] = useStatePV(false);
  const url = `${window.location.origin}/#claim/${invite.token}`;
  async function copy() {
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch {}
  }
  function send() { navigator.share({ text: `${t.plInviteText} ${invite.name}`, url }).catch(() => {}); }
  return (
    <div className="sheet-backdrop" style={{ zIndex: 450 }} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sheet">
        <div className="sheet-header"><h2>{t.plInviteTitle} {invite.name}</h2><button className="close-btn" aria-label={t.close} onClick={onClose}>×</button></div>
        <div className="sheet-body">
          <p className="pv-hint">{t.plInviteHint}</p>
          <QR url={url} />
          <div className="pv-url">{url}</div>
          <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
            <button className="btn btn-secondary btn-block" onClick={copy}>{copied ? t.plLinkCopied : t.copyLink}</button>
            {navigator.share && <button className="btn btn-primary btn-block" onClick={send}>{t.shareLinkBtn}</button>}
          </div>
        </div>
      </div>
    </div>
  );
}

// Shown to the player who opens the link
function ClaimSheet({ t, token, authUser, authToken, onSignIn, onDone, onClose }) {
  const [invite, setInvite] = useStatePV(null);
  const [error, setError] = useStatePV('');
  const [busy, setBusy] = useStatePV(false);
  async function load() {
    setError('');
    try {
      const { invite } = await mjApi(`/links/invites/${encodeURIComponent(token)}`);
      setInvite(invite);
      if (invite.state !== 'open') setError(t.claimGone);
    } catch (e) { setError(e.status === 404 ? t.claimBad : e.message); }
  }
  useEffectPV(() => { load(); }, [token]);
  async function claim() {
    setBusy(true); setError('');
    try { await mjApi(`/links/invites/${encodeURIComponent(token)}/claim`, { token: authToken, method: 'POST' }); onDone(); }
    catch (e) { setError(e.status === 410 ? t.claimGone : e.message); setBusy(false); }
  }
  return (
    <div className="sheet-backdrop" style={{ zIndex: 300 }}>
      <div className="sheet">
        <div className="sheet-header"><h2>{t.claimTitle}</h2><button className="close-btn" aria-label={t.close} onClick={onClose}>×</button></div>
        <div className="sheet-body" style={{ textAlign: 'center' }}>
          {!invite && !error && <Skeleton rows={2} />}
          {invite && (
            <div>
              <p className="pv-hint" style={{ marginBottom: 6 }}>{t.claimBody.replace('{owner}', () => invite.owner)}</p>
              <div style={{ fontFamily: 'var(--serif)', fontSize: 34, color: 'var(--gold)', margin: '8px 0 14px', overflowWrap: 'anywhere' }}>{invite.name}</div>
            </div>
          )}
          {error && <div role="alert" style={{ color: 'var(--red)', fontSize: 14, margin: '12px 0' }}>{error}</div>}
          {invite?.state === 'open' && (
            <div>
              <p style={{ fontSize: 14, color: 'var(--cream-dim)', marginBottom: 20 }}>{t.claimAsk}</p>
              {authUser ? (
                <div>
                  <button className="btn btn-primary btn-block btn-lg" disabled={busy} onClick={claim}>{busy ? '...' : t.claimYes}</button>
                  <div className="pv-sub" style={{ marginTop: 10 }}>{t.claimAs} {authUser.name} ({authUser.email})</div>
                </div>
              ) : <button className="btn btn-primary btn-block btn-lg" onClick={onSignIn}>{t.claimSignIn}</button>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

Object.assign(window, { RankingTab, ProfileTab, InviteSheet, ClaimSheet, ConfirmBox, Skeleton, LoadError });
