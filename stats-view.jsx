// Player stats view — stats, history, player management
const { useState: useStateSV, useEffect: useEffectSV, useCallback: useCallbackSV } = React;

function StatsView({ t, authToken, viewing, initialTab, notice, friends, reloadFriends, onClose }) {
  const [activeTab, setActiveTab] = useStateSV(initialTab || 'me');
  const thisYear = new Date().getFullYear();
  const [season, setSeason] = useStateSV(thisYear);   // a year, or 'all'
  const [firstYear, setFirstYear] = useStateSV(thisYear);
  useEffectSV(() => { mjApi('/profile/first', { token: authToken }).then(r => { if (r.firstGameAt) setFirstYear(Math.min(thisYear, new Date(r.firstGameAt).getFullYear())); }).catch(() => {}); }, []);
  const years = Array.from({ length: Math.min(thisYear - firstYear + 1, 30) }, (_, i) => thisYear - i);
  const tz = encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kuala_Lumpur');
  const range = season === 'all' ? '' : `season=${season}&tz=${tz}&from=${new Date(season, 0, 1).toISOString()}&to=${new Date(season + 1, 0, 1).toISOString()}`;
  const tabs = [['me', t.tabMe], ['ranks', t.tabRanks], ['stats', t.tabStats], ['history', t.tabHistory], ['players', t.tabPlayers], ...(viewing ? [] : [['friends', t.tabFriends]])];
  return (
    <div className="sheet-backdrop" style={{ zIndex: 400 }} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sheet" onClick={e => e.stopPropagation()}>
        <div className="sheet-header">
          <h2>{viewing ? `${t.adViewing} ${viewing}` : t.statsTitle}</h2>
          <button className="close-btn" aria-label={t.close} onClick={onClose}>×</button>
        </div>
        <div className="tabbar" role="tablist">
          {tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={activeTab === k} className={activeTab === k ? 'active' : ''} onClick={() => setActiveTab(k)}>{l}{k === 'friends' && friends?.incoming.length > 0 && <span className="dot" />}</button>)}
        </div>
        <div className="sheet-body">
          {viewing && <p className="pv-hint" role="status">{t.adViewHint}</p>}
          {notice && activeTab === 'me' && <div role="status" style={{ color: 'var(--gold)', fontWeight: 600, marginBottom: 14 }}>{notice}</div>}
          {['me', 'ranks', 'stats', 'history'].includes(activeTab) && (
            <div className="chips" role="group" aria-label={t.seSeason}>
              {[...years, 'all'].map(y => <button key={y} className={season === y ? 'active' : ''} aria-pressed={season === y} onClick={() => setSeason(y)}>{y === 'all' ? t.seAll : `${y}${t.seYear}`}</button>)}
            </div>
          )}
          {activeTab === 'me' && <ProfileTab key={season} t={t} authToken={authToken} range={range} season={season} tz={tz} viewing={viewing} friends={friends} />}
          {activeTab === 'ranks' && <RankingTab key={season} t={t} authToken={authToken} range={range} season={season} />}
          {activeTab === 'stats' && <StatsTab key={season} t={t} authToken={authToken} range={range} />}
          {activeTab === 'history' && <HistoryTab key={season} t={t} authToken={authToken} range={range} />}
          {activeTab === 'players' && <PlayersTab t={t} authToken={authToken} friends={friends} />}
          {activeTab === 'friends' && <FriendsTab t={t} authToken={authToken} data={friends} reload={reloadFriends} />}
        </div>
      </div>
    </div>
  );
}

// ── Stats Tab ───────────────────────────────────────────────────────────────

function StatsTab({ t, authToken, range }) {
  const [stats, setStats] = useStateSV(null);
  const [sessionCount, setSessionCount] = useStateSV(0);
  const [loading, setLoading] = useStateSV(true);
  const [error, setError] = useStateSV('');
  const [sort, setSort] = useStateSV('winRate');
  const [search, setSearch] = useStateSV('');

  useEffectSV(() => {
    async function load() {
      try {
        const data = await mjApi('/stats?' + range, { token: authToken });
        setStats(data.stats);
        setSessionCount(data.sessionCount);
      } catch (e) {
        setError(e.message);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [authToken]);

  const sorted = (stats || [])
    .filter(s => !search || s.name.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => {
      if (sort === 'winRate') return b.winRate - a.winRate || b.wins - a.wins;
      if (sort === 'wins') return b.wins - a.wins;
      if (sort === 'games') return b.gamesPlayed - a.gamesPlayed;
      return 0;
    });

  if (loading) return <Skeleton rows={4} />;
  if (error) return <div style={{ color: 'var(--red)', fontSize: 13, textAlign: 'center', padding: 20 }}>{error}</div>;
  if (!stats) return null;

  return (
    <div>
      <div style={{ display: 'flex', gap: 10, marginBottom: 18 }}>
        <div style={{ flex: 1, background: 'rgb(var(--well) / 0.22)', borderRadius: 10, padding: '12px', textAlign: 'center' }}>
          <div style={{ fontSize: 22, fontWeight: 700, color: 'var(--gold)', fontFamily: 'JetBrains Mono, monospace' }}>{sessionCount}</div>
          <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>{t.statsSessions}</div>
        </div>
        <div style={{ flex: 1, background: 'rgb(var(--well) / 0.22)', borderRadius: 10, padding: '12px', textAlign: 'center' }}>
          <div style={{ fontSize: 22, fontWeight: 700, color: 'var(--gold)', fontFamily: 'JetBrains Mono, monospace' }}>{stats.length}</div>
          <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>{t.statsPlayers}</div>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
        <input
          type="text"
          placeholder={t.statsSearch}
          value={search}
          onChange={e => setSearch(e.target.value)}
          style={{ flex: 1, minWidth: 120 }}
        />
        <div style={{ display: 'flex', gap: 4 }}>
          {[
            { k: 'winRate', l: t.statsWinRate },
            { k: 'wins', l: t.statsWins },
            { k: 'games', l: t.statsGames },
          ].map(s => (
            <button
              key={s.k}
              onClick={() => setSort(s.k)}
              style={{
                padding: '5px 10px', borderRadius: 12, fontSize: 11,
                background: sort === s.k ? 'var(--gold)' : 'var(--felt-2)',
                color: sort === s.k ? 'var(--felt-1)' : 'var(--muted)',
                border: '1px solid ' + (sort === s.k ? 'var(--gold)' : 'var(--felt-line)'),
                cursor: 'pointer', fontWeight: sort === s.k ? 600 : 400,
              }}
            >
              {s.l}
            </button>
          ))}
        </div>
      </div>

      {sorted.length === 0 ? (
        <div style={{ textAlign: 'center', color: 'var(--muted)', padding: '30px 0', fontSize: 13 }}>
          {search ? t.statsNoMatch : t.statsEmpty}
        </div>
      ) : sorted.map((s, idx) => (
        <div key={s.name} style={{ background: 'rgb(var(--well) / 0.22)', borderRadius: 12, padding: '14px', marginBottom: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{
                width: 28, height: 28, borderRadius: '50%',
                background: idx === 0 ? 'var(--gold)' : 'var(--felt-3)',
                color: idx === 0 ? 'var(--felt-1)' : 'var(--muted)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 11, fontWeight: 700,
              }}>
                #{idx + 1}
              </div>
              <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--cream)' }}>{s.name}</span>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--gold)', fontFamily: 'JetBrains Mono, monospace' }}>
                {s.winRate}%
              </div>
              <div style={{ fontSize: 10, color: 'var(--muted)' }}>{t.statsWinRate}</div>
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
            {[
              { label: t.statsWins, value: s.wins },
              { label: t.statsDecided, value: s.decidedRounds },
              { label: t.statsAvgFan, value: s.avgFan },
              { label: t.statsLimit, value: s.limitHands },
            ].map(cell => (
              <div key={cell.label} style={{ background: 'var(--felt-3)', borderRadius: 8, padding: '6px 8px', textAlign: 'center' }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--cream)', fontFamily: 'JetBrains Mono, monospace' }}>{cell.value}</div>
                <div style={{ fontSize: 9, color: 'var(--muted)', marginTop: 1 }}>{cell.label}</div>
              </div>
            ))}
          </div>
          {/* Head-to-head */}
          {s.h2h && Object.keys(s.h2h).length > 0 && (
            <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 4 }}>
              {Object.entries(s.h2h).slice(0, 4).map(([opp, rec]) => {
                const total = rec.aWins + rec.bWins;
                const winPct = total > 0 ? Math.round(rec.aWins / total * 100) : 50;
                return (
                  <span key={opp} style={{ fontSize: 10, background: 'rgb(var(--well) / 0.2)', border: '1px solid var(--felt-line)', borderRadius: 8, padding: '3px 8px', color: 'var(--muted)', display: 'flex', gap: 4, alignItems: 'center' }}>
                    <span style={{ color: 'var(--cream-dim)' }}>{t.stVs} {opp.split(' ')[0]}</span>
                    <span style={{ color: winPct >= 50 ? 'var(--green-pos)' : 'var(--red)', fontWeight: 600 }}>{winPct}%</span>
                    <span style={{ opacity: 0.5 }}>({rec.sessions}{t.stGames})</span>
                  </span>
                );
              })}
            </div>
          )}
          <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
            {s.selfDrawWins > 0 && (
              <span style={{ fontSize: 10, background: 'rgb(var(--tint) / 0.15)', color: 'var(--gold)', padding: '2px 8px', borderRadius: 10 }}>
                {t.selfDraw.split(' ')[0]} ×{s.selfDrawWins}
              </span>
            )}
            {s.discardWins > 0 && (
              <span style={{ fontSize: 10, background: 'rgb(var(--lift) / 0.05)', color: 'var(--muted)', padding: '2px 8px', borderRadius: 10 }}>
                {t.discard.split(' ')[0]} ×{s.discardWins}
              </span>
            )}
            {s.recentForm && s.recentForm.length > 0 && (
              <span style={{ display: 'flex', gap: 3, marginLeft: 2 }}>
                {s.recentForm.map((result, ri) => (
                  <span key={ri} style={{
                    width: 16, height: 16, borderRadius: '50%', fontSize: 9, fontWeight: 700,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    background: result === 'W' ? 'var(--green-pos)' : result === 'L' ? 'var(--red)' : 'var(--felt-3)',
                    color: result === 'T' ? 'var(--muted)' : 'var(--felt-1)',
                  }}>{result === 'W' ? t.stWin : result === 'L' ? t.stLoss : t.stTie}</span>
                ))}
              </span>
            )}
            <span style={{ fontSize: 10, color: 'var(--muted)', marginLeft: 'auto' }}>
              {s.gamesPlayed} {t.statsGamesSuffix}
            </span>
          </div>
        </div>
      ))}

      {sessionCount === 0 && (
        <div style={{ textAlign: 'center', color: 'var(--muted)', fontSize: 13, marginTop: 10 }}>
          {t.statsSyncHint}
        </div>
      )}
    </div>
  );
}

// ── Per-session stats helper ─────────────────────────────────────────────────

function computeSessionStats(rounds, players, settings) {
  const maxFan = settings?.maxFan ?? 10;
  const totals = MJ.computeTotals(rounds, settings);
  const decided = rounds.filter(r => r.outcome === 'self' || r.outcome === 'discard');

  return players.map((name, i) => {
    const wins = decided.filter(r => r.winnerIdx === i);
    const selfDrawWins = wins.filter(r => r.outcome === 'self').length;
    const discardWins  = wins.filter(r => r.outcome === 'discard').length;
    const limitHands   = wins.filter(r => (r.fan || 0) >= maxFan).length;
    const totalFan     = wins.reduce((acc, r) => acc + (r.fan || 0), 0);
    return {
      name,
      finalScore:  totals[i],
      wins:        wins.length,
      decidedRounds: decided.length,
      winRate:     decided.length > 0 ? Math.round(wins.length / decided.length * 100) : 0,
      avgFan:      wins.length > 0 ? (totalFan / wins.length).toFixed(1) : '—',
      selfDrawWins,
      discardWins,
      limitHands,
    };
  }).sort((a, b) => b.finalScore - a.finalScore);
}

// ── History Tab ─────────────────────────────────────────────────────────────

function HistoryTab({ t, authToken, range }) {
  const [sessions, setSessions] = useStateSV(null);
  const [hasMore, setHasMore] = useStateSV(false);
  const [bin, setBin] = useStateSV(false);
  const [error, setError] = useStateSV('');
  const [expandedId, setExpandedId] = useStateSV(null);
  const [versionsId, setVersionsId] = useStateSV(null);
  const [show, setShow] = useStateSV(null);   // replay or newspaper of an old match
  const [confirm, setConfirm] = useStateSV(null);

  const latest = React.useRef(0);   // ignore replies for a list that is no longer shown
  async function load(before) {
    const request = ++latest.current;
    setError('');
    try {
      const data = await mjApi(`/sessions?limit=30${range && '&' + range}${bin ? '&deleted=1' : ''}${before ? `&before=${encodeURIComponent(before)}` : ''}`, { token: authToken });
      if (request !== latest.current) return;
      setSessions(prev => (before ? [...prev, ...data.sessions] : data.sessions));
      setHasMore(data.hasMore);
    } catch (e) { if (request === latest.current) setError(e.message); }
  }
  useEffectSV(() => { setSessions(null); setExpandedId(null); setVersionsId(null); load(); }, [authToken, bin]);

  // Delete and restore both move the game out of the list being shown
  async function move(id, restore) {
    setConfirm(null);
    try {
      await mjApi(`/sessions/${id}${restore ? '/restore' : ''}`, { token: authToken, method: restore ? 'POST' : 'DELETE' });
      setSessions(prev => prev.filter(s => s.id !== id));
    } catch (e) { setError(e.message); }
  }

  async function removePlace(id) {
    try {
      await mjApi(`/sessions/${id}/place`, { token: authToken, method: 'PATCH', body: { place: null } });
      setSessions(prev => prev.map(s => (s.id === id ? { ...s, place: null } : s)));
    } catch (e) { setError(e.message); }
  }

  const binToggle = <button className="pv-link" onClick={() => { setSessions(null); setBin(!bin); }}>{bin ? `← ${t.back}` : t.hiBin}</button>;
  if (error) return <LoadError t={t} message={error} onRetry={() => load()} />;
  if (!sessions) return <Skeleton rows={4} />;
  if (sessions.length === 0) {
    return <div style={{ textAlign: 'center', color: 'var(--muted)', padding: '30px 0', fontSize: 13 }}><div style={{ marginBottom: 12 }}>{bin ? t.hiBinEmpty : t.historyEmpty}</div>{binToggle}</div>;
  }

  return (
    <div>
      <div style={{ textAlign: 'right', marginBottom: 8 }}>{binToggle}</div>
      {show && React.createElement(show.kind === 'replay' ? Replay : Newspaper, { t, settings: { maxFan: 10, ...show.session.settings, mode: show.session.mode, startedAt: show.session.startedAt }, players: show.session.players, rounds: show.session.rounds, sessionId: show.session.id, onClose: () => setShow(null) })}
      {sessions.map(session => {
        const players = Array.isArray(session.players) ? session.players : [];
        const rounds = Array.isArray(session.rounds) ? session.rounds : [];
        const settings = { ...(session.settings || {}), mode: session.mode };
        const N = session.mode;
        const isExpanded = expandedId === session.id;
        const date = new Date(session.startedAt);

        return (
          <div key={session.id} style={{ background: 'rgb(var(--well) / 0.22)', borderRadius: 12, marginBottom: 10, overflow: 'hidden' }}>
            {/* Session header row */}
            <div style={{ padding: '12px 14px', display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--cream)', marginBottom: 3 }}>
                  {players.join(' · ') || '—'}
                </div>
                <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                  {date.toLocaleDateString(mjLocale())} {date.toLocaleTimeString(mjLocale(), { hour: '2-digit', minute: '2-digit' })}
                  &nbsp;·&nbsp;{N === 3 ? t.threePlayer : t.fourPlayer}
                  &nbsp;·&nbsp;{rounds.length} {t.historyRounds}{session.place ? ` · ${session.place}` : ''}
                </div>
              </div>
              <button
                onClick={() => setExpandedId(isExpanded ? null : session.id)}
                style={{ fontSize: 11, padding: '5px 10px', borderRadius: 10, background: isExpanded ? 'var(--gold)' : 'rgb(var(--lift) / 0.08)', border: '1px solid ' + (isExpanded ? 'var(--gold)' : 'var(--felt-line)'), color: isExpanded ? 'var(--felt-1)' : 'var(--cream-dim)', cursor: 'pointer', fontWeight: 500, whiteSpace: 'nowrap' }}
              >
                {isExpanded ? t.historyCollapse : t.historyView}
              </button>
              {bin ? (
                <button className="btn btn-secondary" style={{ padding: '6px 12px', fontSize: 12 }} onClick={() => move(session.id, true)}>{t.hiRestore}</button>
              ) : <button
                onClick={() => setConfirm(session.id)}
                style={{ fontSize: 11, padding: '5px 10px', borderRadius: 10, background: 'transparent', border: '1px solid var(--felt-line)', color: 'var(--red)', cursor: 'pointer', whiteSpace: 'nowrap' }}
              >
                {t.historyDelete}
              </button>}
            </div>

            {isExpanded && !bin && (
              <div style={{ padding: '0 14px 10px' }}>
                <button className="pv-link" style={{ paddingLeft: 0 }} onClick={() => setVersionsId(versionsId === session.id ? null : session.id)}>{t.hiVersions}</button>
                {rounds.length > 0 && <><button className="pv-link" onClick={() => setShow({ kind: 'replay', session })}>{t.rpTitle}</button><button className="pv-link" onClick={() => setShow({ kind: 'news', session })}>{t.nwName}</button></>}
                {session.place && <button className="pv-link" onClick={() => removePlace(session.id)}>{t.plRemove}</button>}
                {versionsId === session.id && <VersionList t={t} authToken={authToken} id={session.id} onReverted={() => { setVersionsId(null); load(); }} />}
              </div>
            )}

            {/* Expanded score table + analysis */}
            {isExpanded && rounds.length > 0 && (() => {
              const sessionStats = computeSessionStats(rounds, players, settings);
              return (
                <div style={{ borderTop: '1px solid var(--felt-line)', padding: '0 0 14px', overflowX: 'auto' }}>
                  {/* Per-session player analysis */}
                  <div style={{ margin: '16px 14px 0' }}>
                    <div className="section-title" style={{ marginBottom: 10, fontSize: 11, letterSpacing: '0.08em' }}>{t.hiAnalysis}</div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {sessionStats.map((s, rank) => (
                        <div key={s.name} style={{ background: 'var(--felt-3)', borderRadius: 10, padding: '10px 12px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <div style={{
                                width: 22, height: 22, borderRadius: '50%', fontSize: 10, fontWeight: 700,
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                background: rank === 0 ? 'var(--gold)' : 'rgb(var(--lift) / 0.08)',
                                color: rank === 0 ? 'var(--felt-1)' : 'var(--muted)',
                              }}>#{rank + 1}</div>
                              <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--cream)' }}>{s.name}</span>
                            </div>
                            <div style={{ textAlign: 'right' }}>
                              <span style={{
                                fontFamily: 'var(--mono)', fontWeight: 700, fontSize: 18,
                                color: s.finalScore > 0 ? 'var(--green-pos)' : s.finalScore < 0 ? 'var(--red)' : 'var(--muted)',
                              }}>
                                {s.finalScore > 0 ? '+' : ''}{s.finalScore}
                              </span>
                            </div>
                          </div>
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 5 }}>
                            {[
                              { label: t.statsWinRate, value: s.winRate + '%' },
                              { label: t.statsWins,    value: s.wins },
                              { label: t.statsAvgFan,  value: s.avgFan },
                              { label: t.statsLimit,   value: s.limitHands },
                            ].map(cell => (
                              <div key={cell.label} style={{ background: 'rgb(var(--well) / 0.2)', borderRadius: 6, padding: '5px 6px', textAlign: 'center' }}>
                                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--cream)', fontFamily: 'var(--mono)' }}>{cell.value}</div>
                                <div style={{ fontSize: 9, color: 'var(--muted)', marginTop: 1 }}>{cell.label}</div>
                              </div>
                            ))}
                          </div>
                          {(s.selfDrawWins > 0 || s.discardWins > 0) && (
                            <div style={{ display: 'flex', gap: 5, marginTop: 7 }}>
                              {s.selfDrawWins > 0 && (
                                <span style={{ fontSize: 10, background: 'rgb(var(--tint) / 0.15)', color: 'var(--gold)', padding: '2px 8px', borderRadius: 10 }}>
                                  {t.selfDraw.split(' ')[0]} ×{s.selfDrawWins}
                                </span>
                              )}
                              {s.discardWins > 0 && (
                                <span style={{ fontSize: 10, background: 'rgb(var(--lift) / 0.05)', color: 'var(--muted)', padding: '2px 8px', borderRadius: 10 }}>
                                  {t.discard.split(' ')[0]} ×{s.discardWins}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  <table className="history-table" style={{ margin: '12px 14px 0', width: 'calc(100% - 28px)' }}>
                    <thead>
                      <tr>
                        <th>#</th>
                        {players.map((p, i) => <th key={i}>{p}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {rounds.map((r, idx) => {
                        const dIdx = MJ.computeDealerIdx(rounds, settings, idx);
                        const d = MJ.computeDeltas(r, settings, dIdx);
                        return (
                          <tr key={idx}>
                            <td>{idx + 1}</td>
                            {d.map((v, i) => (
                              <td key={i} className={v > 0 ? 'delta-pos' : v < 0 ? 'delta-neg' : 'delta-zero'}>
                                {v > 0 ? '+' : ''}{v}
                              </td>
                            ))}
                          </tr>
                        );
                      })}
                      <tr className="totals">
                        <td>{t.total}</td>
                        {MJ.computeTotals(rounds, settings).map((v, i) => (
                          <td key={i} className={v > 0 ? 'delta-pos' : v < 0 ? 'delta-neg' : 'delta-zero'}>
                            {v > 0 ? '+' : ''}{v}
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>

                </div>
              );
            })()}
          </div>
        );
      })}

      {hasMore && <button className="btn btn-ghost btn-block" onClick={() => load(sessions[sessions.length - 1].startedAt)}>{t.loadMore}</button>}
      {confirm && <ConfirmBox t={t} msg={t.hiDeleteHint} yes={t.historyDelete} danger onYes={() => move(confirm)} onClose={() => setConfirm(null)} />}
    </div>
  );
}

// Earlier versions of one game, compared with the current totals
function VersionList({ t, authToken, id, onReverted }) {
  const [data, setData] = useStateSV(null);
  const [error, setError] = useStateSV('');
  const [confirm, setConfirm] = useStateSV(null);
  async function load() { setError(''); try { setData(await mjApi(`/sessions/${id}/versions`, { token: authToken })); } catch (e) { setError(e.message); } }
  useEffectSV(() => { load(); }, [id]);
  async function revert() {
    try { await mjApi(`/sessions/${id}/revert`, { token: authToken, method: 'POST', body: { version: confirm } }); onReverted(); }
    catch (e) { setError(e.message); setConfirm(null); }
  }
  if (error) return <LoadError t={t} message={error} onRetry={load} />;
  if (!data) return <Skeleton rows={1} />;
  if (!data.versions.length) return <p className="pv-hint">{t.hiNoVersions}</p>;
  const row = (v, label, action) => (
    <div key={label} style={{ background: 'var(--felt-3)', borderRadius: 8, padding: '10px 12px', marginBottom: 6 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><b style={{ fontSize: 13 }}>{label}</b>{action}</div>
      <div className="pv-sub">{new Date(v.changedAt).toLocaleString(mjLocale())} · {v.rounds} {t.historyRounds}</div>
      <div style={{ fontSize: 13, marginTop: 4 }}>{v.players.map((p, i) => {
        const changed = v !== data.current && (p !== data.current.players[i] || v.totals[i] !== data.current.totals[i]);
        return <span key={i} style={{ marginRight: 12, color: changed ? 'var(--gold)' : 'var(--cream-dim)', fontWeight: changed ? 700 : 400 }}>{p} {v.totals[i] > 0 ? '+' : ''}{v.totals[i]}</span>;
      })}</div>
    </div>
  );
  return (
    <div>
      {row(data.current, t.hiNow)}
      {data.versions.map(v => row(v, `v${v.version}`, <button className="pv-link" onClick={() => setConfirm(v.version)}>{t.hiUse}</button>))}
      {confirm && <ConfirmBox t={t} msg={t.hiUseConfirm} yes={t.hiUse} onYes={revert} onClose={() => setConfirm(null)} />}
    </div>
  );
}

// ── Players Tab ─────────────────────────────────────────────────────────────

function PlayersTab({ t, authToken, friends }) {
  const [players, setPlayers] = useStateSV(null);
  const [error, setError] = useStateSV('');
  const [notice, setNotice] = useStateSV('');
  const [renaming, setRenaming] = useStateSV(null);
  const [newName, setNewName] = useStateSV('');
  const [busy, setBusy] = useStateSV(false);
  const [invite, setInvite] = useStateSV(null);
  const [unlink, setUnlink] = useStateSV(null);
  const [picking, setPicking] = useStateSV(null);

  async function load() {
    try { setPlayers((await mjApi('/players', { token: authToken })).details); } catch (e) { setError(e.message); }
  }
  useEffectSV(() => { load(); }, [authToken]);

  async function run(fn, done) {
    setBusy(true); setError(''); setNotice('');
    try { await fn(); await load(); if (done) setNotice(done); } catch (e) { setError(e.message); }
    finally { setBusy(false); setUnlink(null); }
  }
  const post = (path, body) => mjApi(path, { token: authToken, method: 'POST', body });
  const rename = e => {
    e.preventDefault();
    run(async () => { await post('/players/rename', { from: renaming, to: newName.trim() }); setRenaming(null); }, t.playerRenameSuccess);
  };

  if (!players) return error ? <LoadError t={t} message={error} onRetry={() => { setError(''); load(); }} /> : <Skeleton rows={4} />;
  const hasMe = players.some(p => p.link?.me);
  return (
    <div>
      <p className="pv-hint">{t.plHint}</p>
      <p className="pv-hint">{t.playerMgmtHint}</p>
      {error && <div role="alert" style={{ color: 'var(--red)', fontSize: 13, marginBottom: 12 }}>{error}</div>}
      {notice && <div role="status" style={{ color: 'var(--gold)', fontSize: 13, marginBottom: 12 }}>{notice}</div>}
      {players.length === 0 && <div className="pv-hint" style={{ textAlign: 'center' }}>{t.historyEmpty}</div>}
      {players.map(p => (
        <div key={p.name} className="pv-card" style={{ margin: '0 0 8px' }}>
          <div className="pv-name">{p.name}</div>
          <div className="pv-sub">{p.games} {t.statsGamesSuffix} · {p.link ? <span style={{ color: 'var(--green-pos)' }}>{p.link.me ? t.plYou : `${t.plLinkedTo} ${p.link.user}`}</span> : t.plNotLinked}</div>
          {renaming === p.name ? (
            <form onSubmit={rename} style={{ marginTop: 10 }}>
              <input type="text" aria-label={t.playerRenameTo} value={newName} maxLength={40} autoFocus onChange={e => setNewName(e.target.value)} style={{ width: '100%' }} />
              <div className="pv-actions">
                <button className="btn btn-primary" disabled={busy || !newName.trim() || newName.trim() === p.name}>{t.playerRenameConfirm}</button>
                <button type="button" className="btn btn-secondary" onClick={() => setRenaming(null)}>{t.playerRenameCancel}</button>
              </div>
            </form>
          ) : (
            <div className="pv-actions">
              {!p.link && <button className="btn btn-primary" disabled={busy} onClick={() => run(async () => setInvite((await post('/links/invites', { name: p.name })).invite))}>{t.plInvite}</button>}
              {!p.link && !hasMe && <button className="btn btn-secondary" disabled={busy} onClick={() => run(() => post('/links/self', { name: p.name }))}>{t.meThisIsMe}</button>}
              {!p.link && friends?.friends.length > 0 && <button className="btn btn-secondary" aria-expanded={picking === p.name} onClick={() => setPicking(picking === p.name ? null : p.name)}>{t.plLinkFriend}</button>}
              <button className="btn btn-secondary" onClick={() => { setRenaming(p.name); setNewName(p.name); setError(''); }}>{t.playerRenameBtn}</button>
              {p.link && <button className="btn btn-secondary" onClick={() => setUnlink(p.link)}>{t.meUnlink}</button>}
            </div>
          )}
          {picking === p.name && !p.link && (
            <div style={{ marginTop: 12 }}>
              <div className="pv-sub" style={{ marginBottom: 6 }}>{t.plPickFriend}</div>
              <div className="chips" style={{ margin: 0 }}>{friends.friends.map(f => (
                <button key={f.userId} disabled={busy} onClick={() => run(async () => { await post('/links/friend', { name: p.name, userId: f.userId }); setPicking(null); })}>{f.name}</button>
              ))}</div>
            </div>
          )}
        </div>
      ))}
      {invite && <InviteSheet t={t} invite={invite} onClose={() => setInvite(null)} />}
      {unlink && <ConfirmBox t={t} msg={t.meUnlinkConfirm} yes={t.meUnlink} danger onClose={() => setUnlink(null)}
        onYes={() => run(() => mjApi(`/links/${unlink.id}`, { token: authToken, method: 'DELETE' }))} />}
    </div>
  );
}

window.StatsView = StatsView;
