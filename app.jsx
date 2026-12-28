// Main app — orchestrates everything
const { useState: useStateA, useEffect: useEffectA, useCallback: useCallbackA } = React;

const STORAGE_KEY = 'mahjong-tracker-v1';
const LAST_SETTINGS_KEY = 'mahjong-last-settings-v1';
const AUTH_KEY = 'mahjong-auth-v1';
const LAST_USER_KEY = 'mahjong-last-user';
const API = '/api';

// Check if opened as a spectator watch link
const watchMatch = window.location.hash.match(/^#watch\/(.+)$/);
const WATCH_ID = watchMatch ? watchMatch[1] : null;
const addFromHash = () => window.location.hash.match(/^#add\/([A-Za-z0-9]{8})$/)?.[1] || null;
const cupFromHash = () => window.location.hash.match(/^#cup\/([A-Za-z0-9]{8})$/)?.[1] || null;
const claimFromHash = () => window.location.hash.match(/^#claim\/([\w-]+)$/)?.[1] || null;

function App() {
  const [lang, setLang] = useStateA(() => {
    try { return localStorage.getItem(STORAGE_KEY + ':lang') || (/^zh/i.test(navigator.language) ? 'zh' : 'en'); } catch { return 'en'; }
  });
  const t = window.I18N[lang];
  window.MJ_LANG = lang;
  useEffectA(() => { document.documentElement.lang = lang === 'zh' ? 'zh-Hans' : 'en'; document.title = t.appName; }, [lang]);

  const [tweaks, setTweak] = useTweaks({ simpleMode: false });

  const [settings, setSettings] = useStateA(null);
  const [players, setPlayers] = useStateA([]);
  const [rounds, setRounds] = useStateA([]);
  const [backendSessionId, setBackendSessionId] = useStateA(null);

  const [view, setView] = useStateA('setup');
  const [showEntry, setShowEntry] = useStateA(false);
  const [editingIdx, setEditingIdx] = useStateA(null);
  const [showReview, setShowReview] = useStateA(false);
  const [showExport, setShowExport] = useStateA(false);
  const [showFanCounter, setShowFanCounter] = useStateA(false);
  const [showSettlement, setShowSettlement] = useStateA(false);
  const [showShare, setShowShare] = useStateA(false);
  const [confirm, setConfirm] = useStateA(null);
  const [sessionNotesOpen, setSessionNotesOpen] = useStateA(false);

  // Auth state
  const [authUser, setAuthUser] = useStateA(() => {
    try { const s = localStorage.getItem(AUTH_KEY); return s ? JSON.parse(s).user : null; } catch { return null; }
  });
  const [authToken, setAuthToken] = useStateA(() => {
    try { const s = localStorage.getItem(AUTH_KEY); return s ? JSON.parse(s).token : null; } catch { return null; }
  });
  const [showAuth, setShowAuth] = useStateA(false);
  const [showStats, setShowStats] = useStateA(false);
  const [syncing, setSyncing] = useStateA(false);
  const [syncStatus, setSyncStatus] = useStateA(null);
  const [sessionShared, setSessionShared] = useStateA(false);
  const [showOnboarding, setShowOnboarding] = useStateA(() => {
    try { return !localStorage.getItem('mahjong-onboarded'); } catch { return false; }
  });
  const [androidPrompt, setAndroidPrompt] = useStateA(null);
  const [showAndroidBanner, setShowAndroidBanner] = useStateA(false);
  const [watchingSessionId, setWatchingSessionId] = useStateA(null);
  const [showJoin, setShowJoin] = useStateA(false);
  const [showSummary, setShowSummary] = useStateA(false);
  const [showFeedback, setShowFeedback] = useStateA(false);
  const [showVoice, setShowVoice] = useStateA(false);
  const [voicePrefill, setVoicePrefill] = useStateA(null);
  const [undoBuffer, setUndoBuffer] = useStateA(null); // { round, timer }
  const autoSyncTimer = React.useRef(null);
  const [claimToken, setClaimToken] = useStateA(claimFromHash);
  const [addCode, setAddCode] = useStateA(addFromHash);
  const [cupCode, setCupCode] = useStateA(cupFromHash);
  const [friends, setFriends] = useStateA(null);
  const [showMore, setShowMore] = useStateA(false);
  const [preset, setPreset] = useStateA(null);   // seats prepared by a tournament or a revenge match
  const [extra, setExtra] = useStateA(null);     // replay, news, treat, tv, guide or fx
  const [statsTab, setStatsTab] = useStateA('me');
  const [statsNotice, setStatsNotice] = useStateA('');
  const [authNotice, setAuthNotice] = useStateA('');
  const [accountTab, setAccountTab] = useStateA(null);
  const [isAdmin, setIsAdmin] = useStateA(false);
  const [showAdmin, setShowAdmin] = useStateA(false);
  const [showAssistant, setShowAssistant] = useStateA(false);
  const [aiReady, setAiReady] = useStateA(false);
  const [unseenNews, setUnseenNews] = useStateA(() => {
    try { return localStorage.getItem('mahjong-seen-version') !== window.APP_VERSION; } catch { return false; }
  });
  const [waiting, setWaiting] = useStateA(() => mjOutbox.count());
  const syncJob = React.useRef({ running: false, again: false, savedId: null });
  const live = React.useRef({});
  live.current = { settings, players, rounds, backendSessionId, authToken, authUser, t };

  useEffectA(() => {
    const onSetup = e => {
      const go = () => { setPreset({ ...e.detail, key: Date.now() }); setShowStats(false); setExtra(null); if (cupFromHash()) closeClaim(); };
      const now = live.current;
      if (!now.settings) return go();
      setShowStats(false); setExtra(null);
      setConfirm({ msg: !now.rounds.length ? now.t.confirmResetEmpty : now.authUser ? now.t.confirmReset : now.t.confirmResetSignedOut, onYes: () => { if (clearGame()) go(); } });
    };
    const onLook = () => reloadFriends().catch(() => {});
    window.addEventListener('mj-setup', onSetup); window.addEventListener('mj-look', onLook);
    return () => { window.removeEventListener('mj-setup', onSetup); window.removeEventListener('mj-look', onLook); };
  }, []);
  useEffectA(() => {
    const onHash = () => { setClaimToken(claimFromHash()); setAddCode(addFromHash()); setCupCode(cupFromHash()); };
    window.addEventListener('hashchange', onHash);
    mjApi('/ai/status').then(r => setAiReady(r.ready)).catch(() => {});
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // A 401 from any call means the 30-day sign-in ran out
  useEffectA(() => {
    const onSignedOut = e => {
      if (e.detail.token !== live.current.authToken) return;
      const id = live.current.authUser?.id;
      handleLogout();
      try { if (id) localStorage.setItem(LAST_USER_KEY, id); } catch {}   // games played before signing back in are still theirs
      setShowStats(false); setAccountTab(null); setShowAssistant(false);
      setAuthNotice(live.current.t.sessionExpired); setShowAuth(true);
    };
    const onRenewed = e => {
      if (e.detail.old !== live.current.authToken) return;
      const read = x => { try { return JSON.parse(atob(x.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); } catch { return {}; } };
      const was = read(e.detail.old), now = read(e.detail.token);
      if (now.id !== was.id || !(now.iat > was.iat)) return;   // only a newer sign-in of the same account
      live.current.authToken = e.detail.token;
      setAuthToken(e.detail.token);
      try { localStorage.setItem(AUTH_KEY, JSON.stringify({ user: live.current.authUser, token: e.detail.token })); } catch {}
    };
    const onOutbox = () => setWaiting(mjOutbox.count());
    window.addEventListener('mj-signed-out', onSignedOut);
    window.addEventListener('mj-renewed', onRenewed);
    window.addEventListener('mj-outbox', onOutbox);
    navigator.storage?.persist?.().catch(() => {});   // ask the phone not to clear saved games
    return () => {
      window.removeEventListener('mj-signed-out', onSignedOut);
      window.removeEventListener('mj-renewed', onRenewed);
      window.removeEventListener('mj-outbox', onOutbox);
    };
  }, []);

  useEffectA(() => {
    setIsAdmin(false);
    if (!authToken) { setShowAdmin(false); return; }
    mjApi('/auth/me', { token: authToken }).then(r => setIsAdmin(!!r.user.isAdmin)).catch(() => {});
  }, [authUser?.id]);

  async function reloadFriends() {
    if (!live.current.authToken) return;
    setFriends(await mjApi('/friends', { token: live.current.authToken }));
  }
  useEffectA(() => {
    if (!authToken) { setFriends(null); return; }
    reloadFriends().catch(() => {});
  }, [authToken]);

  // Send waiting games, and the current one, on opening, on coming back to the app, and when the network returns.
  // Leaving the app also saves at once, because a sleeping phone stops the 2-second timer.
  useEffectA(() => {
    if (!authToken || !authUser) return;
    const send = () => {
      mjOutbox.drain(authUser.id, live.current.authToken).catch(() => {});
      const { saved } = syncJob.current, now = live.current;
      if (now.rounds.length && (saved?.rounds !== now.rounds || saved?.settings !== now.settings)) syncSession();
    };
    mjOutbox.drain(authUser.id, authToken).catch(() => {});
    window.addEventListener('online', send);
    document.addEventListener('visibilitychange', send);
    return () => { window.removeEventListener('online', send); document.removeEventListener('visibilitychange', send); };
  }, [authToken]);

  // Load session
  useEffectA(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const data = JSON.parse(raw);
        if (data.settings && data.players) {
          setSettings(data.settings);
          setPlayers(data.players);
          setRounds(data.rounds || []);
          setBackendSessionId(data.backendSessionId || mjNewId());
          setSessionShared(data.settings?.shared || false);
          setView('game');
        }
      }
    } catch (e) { console.warn('load failed', e); }
  }, []);

  useEffectA(() => {
    if (!settings) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ settings, players, rounds, backendSessionId }));
    } catch (e) { console.warn('save failed', e); }
  }, [settings, players, rounds, backendSessionId]);

  useEffectA(() => {
    try { localStorage.setItem(STORAGE_KEY + ':lang', lang); } catch {}
  }, [lang]);

  useEffectA(() => {
    if (syncStatus === 'synced') setSyncStatus(null);
  }, [rounds]);

  // Auto-sync 2s after a change. An emptied game still syncs if the server already has it.
  useEffectA(() => {
    if (!authToken || !settings) return;
    if (rounds.length === 0 && syncJob.current.savedId !== backendSessionId) return;
    autoSyncTimer.current = setTimeout(syncSession, 2000);
    return () => clearTimeout(autoSyncTimer.current);
  }, [rounds, settings, authToken]);

  function dismissOnboarding() {
    setShowOnboarding(false);
    try { localStorage.setItem('mahjong-onboarded', '1'); } catch {}
  }

  useEffectA(() => {
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches;
    if (isStandalone) return;
    try { if (localStorage.getItem('pwa-android-dismissed')) return; } catch {}

    function onBeforeInstallPrompt(e) {
      e.preventDefault();
      setAndroidPrompt(e);
      setShowAndroidBanner(true);
    }
    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    return () => window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
  }, []);

  function dismissAndroidBanner() {
    setShowAndroidBanner(false);
    setAndroidPrompt(null);
    try { localStorage.setItem('pwa-android-dismissed', '1'); } catch {}
  }

  function handleLogin(user, token) {
    mjOutbox.adopt(user.id);
    try { localStorage.removeItem(LAST_USER_KEY); } catch {}
    setAuthUser(user);
    setAuthToken(token);
    setAuthNotice('');
    try { localStorage.setItem(AUTH_KEY, JSON.stringify({ user, token })); } catch {}
  }

  function handleLogout() {
    setAuthUser(null);
    setAuthToken(null);
    try { localStorage.removeItem(AUTH_KEY); localStorage.removeItem(LAST_USER_KEY); } catch {}
  }

  function sessionBody({ settings, players, rounds, backendSessionId }) {
    return { id: backendSessionId, mode: settings.mode, settings, players, rounds, startedAt: settings.startedAt || rounds[0]?.ts || Date.now() };
  }

  // One request at a time, always with the latest state, so a slow reply can never overwrite newer rounds
  async function syncSession() {
    const job = syncJob.current;
    if (job.running) { job.again = true; return; }
    job.running = true;
    setSyncing(true); setSyncStatus(null);
    try {
      do {
        job.again = false;
        const now = live.current;
        if (!now.authToken || !now.settings) break;
        try {
          await mjApi('/sessions', { token: now.authToken, method: 'POST', body: sessionBody(now) });
          job.savedId = now.backendSessionId;
          job.saved = { rounds: now.rounds, settings: now.settings };
          setSyncStatus('synced');
        } catch (e) {
          if (e.code === 'other_account') {   // someone else signed in on this phone: save as their own copy
            const id = mjNewId();
            live.current.backendSessionId = id; setBackendSessionId(id);
            job.again = true;
          } else {
            setSyncStatus(e.code === 'deleted' ? 'deleted' : 'error');
          }
        }
      } while (job.again);
    } finally {
      job.running = false;
      setSyncing(false);
    }
  }

  // Photos belong to a saved round, so the match is sent first
  async function uploadPhoto(roundId, image, thumb) {
    if (syncJob.current.saved?.rounds !== live.current.rounds) await mjApi('/sessions', { token: live.current.authToken, method: 'POST', body: sessionBody(live.current) });
    await mjApi('/photos', { token: live.current.authToken, method: 'POST', body: { sessionId: live.current.backendSessionId, roundId, image, thumb }, signal: AbortSignal.timeout(60000) });
  }

  function saveAgain() {
    const id = mjNewId();
    live.current.backendSessionId = id; setBackendSessionId(id);
    syncSession();
  }

  // Leaving a game: hand it to the outbox so rounds from the last two seconds, or an offline game, are not lost
  function keepCurrentGame() {
    const now = live.current;
    if (!now.settings || now.rounds.length === 0) return true;
    let owner = now.authUser?.id || null;
    try { owner = owner || localStorage.getItem(LAST_USER_KEY); } catch {}
    if (!mjOutbox.add(owner, sessionBody({ ...now, settings: { ...now.settings, done: true } }))) { setSyncStatus('error'); return false; }
    if (now.authUser) mjOutbox.drain(now.authUser.id, now.authToken).catch(() => {});
    return true;
  }

  async function toggleShare(enable) {
    if (!authToken || !backendSessionId) return;
    try {
      await syncSession();   // the game must exist on the server first
      const data = await mjApi(`/sessions/${live.current.backendSessionId}/share`, { token: authToken, method: 'PATCH', body: { shared: enable } });
      setSessionShared(enable);
      setSettings(prev => ({ ...prev, shared: enable, ...(data.watchCode ? { watchCode: data.watchCode } : {}) }));
    } catch { setSyncStatus('error'); }
  }

  function updateSessionNotes(notes) {
    setSettings(prev => ({ ...prev, sessionNotes: notes }));
  }

  function startSession(cfg) {
    const newSettings = {
      mode: cfg.mode,
      playerColors: cfg.playerColors || MJ.PLAYER_COLORS.slice(0, cfg.mode),
      playerIds: cfg.playerIds,
      minFan: cfg.minFan, maxFan: cfg.maxFan,
      basePoint: cfg.basePoint,
      pairwiseLoser: cfg.pairwiseLoser,
      discardShare: cfg.discardShare || 'shooter_solo',
      dealerHold: cfg.dealerHold || false,
      flowerPts: cfg.flowerPts, flyPts: cfg.flyPts,
      kongOpenPts: cfg.kongOpenPts, kongClosedPts: cfg.kongClosedPts,
      pointValue: cfg.pointValue || 0.10,
      startedAt: Date.now(),
    };
    const once = { fun: cfg.fun, looks: cfg.looks?.some(Boolean) ? cfg.looks : undefined, handicap: cfg.handicap, revenge: cfg.revenge, tournament: cfg.tournament };   // this match only
    const place = cfg.place || undefined;   // only with this match, never remembered for the next one
    if (!cfg.tournament?.cup) try { localStorage.setItem(LAST_SETTINGS_KEY, JSON.stringify({ ...newSettings, names: cfg.names })); } catch {}   // cup rules are for that match only
    setSettings({ ...newSettings, ...once, place });
    setPreset(null); window.mjSpeak?.('start');
    setPlayers(cfg.names);
    setRounds([]);
    setBackendSessionId(mjNewId());
    setSyncStatus(null);
    setSessionShared(false);
    setView('game');
  }

  function newSession() {
    setConfirm({
      msg: !rounds.length ? t.confirmResetEmpty : authUser ? t.confirmReset : t.confirmResetSignedOut,
      onYes: clearGame,
    });
  }
  function clearGame() {
    if (!keepCurrentGame()) return false;
    setSettings(null); setPlayers([]); setRounds([]);
    setBackendSessionId(null); setSyncStatus(null); setSessionShared(false);
    setShowSummary(false);
    setView('setup');
    try { localStorage.removeItem(STORAGE_KEY); } catch {}
    return true;
  }

  function rematch() {
    // Same players + colors + settings, fresh rounds
    if (!keepCurrentGame()) return;
    setRounds([]);
    setBackendSessionId(mjNewId());
    setSyncStatus(null);
    setSessionShared(false);
    setShowSummary(false);
    setSettings(prev => ({ ...prev, startedAt: Date.now(), done: undefined, guesses: undefined, tournament: undefined, fun: true, shared: false, watchCode: undefined, sessionNotes: undefined }));
  }

  function saveRound(r) {
    if (settings.done) setSettings(s => ({ ...s, done: undefined }));
    const edited = editingIdx != null ? rounds[editingIdx] : null;
    const stamped = { ...r, id: edited ? edited.id : 'r' + Date.now(), ts: edited?.ts || Date.now() };
    if (editingIdx != null) {
      const next = [...rounds]; next[editingIdx] = { ...next[editingIdx], ...stamped }; setRounds(next);
    } else {
      setRounds(prev => [...prev, stamped]);
      // Show undo toast for 4s
      if (undoBuffer?.timer) clearTimeout(undoBuffer.timer);
      const timer = setTimeout(() => setUndoBuffer(null), 4000);
      setUndoBuffer({ round: stamped, timer });
    }
    setShowEntry(false); setEditingIdx(null); setVoicePrefill(null);
  }

  function undoLastRound() {
    if (undoBuffer?.timer) clearTimeout(undoBuffer.timer);
    setRounds(prev => prev.filter(r => r.id !== undoBuffer.round.id));
    setUndoBuffer(null);
  }

  function editRound(idx) {
    setConfirm({
      msg: t.editConfirm,
      onYes: () => { setEditingIdx(idx); setShowEntry(true); },
    });
  }

  function deleteRound(idx) {
    setConfirm({
      msg: t.deleteConfirm,
      onYes: () => setRounds(rounds.filter((_, i) => i !== idx)),
    });
  }

  function openFrom(tab) {
    if (tab === 'me') { setStatsTab('me'); setStatsNotice(''); setShowStats(true); }
    else if (tab === 'feedback') setShowFeedback(true);
    else if (tab === 'admin') setShowAdmin(true);
    else { if (tab === 'news') setUnseenNews(false); setAccountTab(tab); }
  }
  function closeClaim() {
    history.replaceState(null, '', window.location.pathname);
    setClaimToken(null); setAddCode(null); setCupCode(null);
  }
  const openStats = tab => { setStatsTab(tab); setStatsNotice(''); setShowStats(true); };
  const topButtons = (
    <>
      {authUser && (
        <button className="icon-btn" title={t.statsTitle} aria-label={t.statsTitle} onClick={() => openStats(friends?.incoming.length ? 'friends' : 'me')}>
          📊{friends?.incoming.length > 0 && <span className="dot" />}
        </button>
      )}
      {authUser && aiReady && <button className="icon-btn" title={t.aiTitle} aria-label={t.aiTitle} onClick={() => setShowAssistant(true)}>✦</button>}
      <span style={{ position: 'relative' }}><AuthButton authUser={authUser} onClick={() => setShowAuth(true)} />{unseenNews && <span className="dot" />}</span>
    </>
  );
  const overlays = (
    <>
      {claimToken && (
        <ClaimSheet t={t} token={claimToken} authUser={authUser} authToken={authToken}
          onSignIn={() => setShowAuth(true)} onClose={closeClaim}
          onDone={() => { closeClaim(); reloadFriends().catch(() => {}); setStatsTab('me'); setStatsNotice(t.claimDone); setShowStats(true); }} />
      )}
      {addCode && !claimToken && <AddFriendSheet t={t} code={addCode} authUser={authUser} authToken={authToken} onSignIn={() => setShowAuth(true)} onClose={() => { closeClaim(); reloadFriends().catch(() => {}); }} />}
      {showStats && authToken && <StatsView friends={friends} reloadFriends={reloadFriends} t={t} authToken={authToken} initialTab={statsTab} notice={statsNotice} onClose={() => setShowStats(false)} />}
      {accountTab && <AccountView t={t} authToken={authToken} initialTab={accountTab} onClose={() => setAccountTab(null)} />}
      {showAdmin && isAdmin && <AdminView t={t} authToken={authToken} onClose={() => setShowAdmin(false)} />}
      {showAssistant && authToken && <AssistantSheet t={t} authToken={authToken} onClose={() => setShowAssistant(false)} />}
      {showAuth && <AuthModal t={t} isAdmin={isAdmin} authUser={authUser} notice={authNotice} unseenNews={unseenNews} onOpen={openFrom} onLogin={handleLogin} onLogout={handleLogout} onClose={() => { setShowAuth(false); setAuthNotice(''); }} />}
      {showFeedback && <FeedbackSheet t={t} authToken={authToken} onClose={() => setShowFeedback(false)} />}
      {showJoin && <JoinSheet t={t} onJoin={id => { setWatchingSessionId(id); setShowJoin(false); }} onClose={() => setShowJoin(false)} />}
      {cupCode && !claimToken && <CupLink t={t} code={cupCode} authUser={authUser} authToken={authToken} friends={friends} onSignIn={() => setShowAuth(true)} onClose={closeClaim} />}
      {extra === 'tour' && authToken && <Sheet t={t} title={t.tour} onClose={() => setExtra(null)}><Tournaments t={t} authToken={authToken} friends={friends} first="cup" /></Sheet>}
      {!claimToken && !addCode && !cupCode && showOnboarding && <OnboardingModal t={t} onDone={dismissOnboarding} />}
      {!claimToken && !addCode && !cupCode && <IOSInstallBanner t={t} />}
      {!claimToken && !addCode && !cupCode && showAndroidBanner && <AndroidInstallBanner t={t} prompt={androidPrompt} onDismiss={dismissAndroidBanner} />}
      {(extra === 'guide' || extra === 'fx') && <Sheet t={t} title={extra === 'guide' ? t.guideTitle : t.setTitle} onClose={() => setExtra(null)}>{extra === 'guide' ? <FanGuide t={t} mode={settings?.mode} /> : <FxSettings t={t} />}</Sheet>}
      <VersionGate t={t} />
    </>
  );

  const fanAi = { ready: aiReady, token: authToken, signIn: () => setShowAuth(true) };
  const waitingBar = waiting > 0 && (
    <button className="waiting-bar" onClick={() => (authUser ? mjOutbox.drain(authUser.id, authToken) : setShowAuth(true))}>
      ☁ {waiting} {t.waitingUpload} · {authUser ? t.retry : t.waitingSignIn}
    </button>
  );

  // Watch mode — spectator view (URL hash or in-app join by code)
  if (WATCH_ID || watchingSessionId) {
    return <WatchView t={t} sessionId={WATCH_ID || watchingSessionId} lang={lang} setLang={setLang}
      onBack={watchingSessionId ? () => setWatchingSessionId(null) : null} />;
  }

  if (view === 'setup' || !settings) {
    return (
      <div className="app">
        <div className="topbar">
          <div className="brand">
            <div className="brand-mark">麻</div>
            <div>
              <div className="brand-name">{t.appName}</div>
              <div className="brand-tag">{t.appTagline}</div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <LangToggle lang={lang} setLang={setLang} />
            {topButtons}
          </div>
        </div>
        {waitingBar}
        <div className="content">
          <div className="fun-row" style={{ marginBottom: 0 }}><button className="home-cup" onClick={() => (authToken ? setExtra('tour') : setShowAuth(true))}>🏆 {t.cuHome}</button></div>
          <Setup key={(friends ? 'signed-in' : 'guest') + (preset?.key || '')} preset={preset} onCancelPreset={() => setPreset(null)} user={authUser} friends={friends} onAddFriend={() => openStats('friends')} t={t} lang={lang} authToken={authToken} onStart={startSession} initial={(() => { try { const s = localStorage.getItem(LAST_SETTINGS_KEY); return s ? JSON.parse(s) : null; } catch { return null; } })()} />
          <div className="fun-row wrap"><button onClick={() => setExtra('guide')}>📖 {t.guideTitle}</button><button onClick={() => setExtra('fx')}>🔊 {t.setTitle}</button></div>
          <div style={{ textAlign: 'center', paddingBottom: 8 }}>
            <button onClick={() => setShowJoin(true)}
              style={{ background: 'transparent', border: '1px solid var(--felt-line)', color: 'var(--muted)', borderRadius: 20, padding: '8px 20px', fontSize: 13, cursor: 'pointer' }}>
              👁 {t.joinSetupBtn}
            </button>
          </div>
        </div>
        {overlays}
      </div>
    );
  }

  const dealerIdx = MJ.computeDealerIdx(rounds, settings, rounds.length);
  const editingRound = editingIdx != null ? rounds[editingIdx] : null;

  return (
    <div className="app">
      <div className="topbar">
        <div className="brand">
          <div className="brand-mark">麻</div>
          <div>
            <div className="brand-name">{t.appName}</div>
            <div className="brand-tag">{settings.mode === 3 ? t.threePlayer : t.fourPlayer} · {tweaks.simpleMode ? t.modeSimple : t.modeFan}{settings.dealerHold ? ` · ${t.modeHold}` : ''}</div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <LangToggle lang={lang} setLang={setLang} />
          {topButtons}
        </div>
      </div>
      {waitingBar}
      <div className="content">
        <Game
          t={t} settings={settings} players={players} rounds={rounds}
          onAddRound={() => { setEditingIdx(null); setShowEntry(true); }}
          onShowReview={() => setShowReview(true)}
          onShowExport={() => setShowExport(true)}
          onNewSession={newSession}
          lang={lang}
          uploadPhoto={authToken ? uploadPhoto : null}
          sessionId={backendSessionId} onSettings={change => setSettings(s => ({ ...s, ...change }))}
          onPickSeat={i => { setEditingIdx(null); setVoicePrefill({ outcome: 'self', winnerIdx: i }); setShowEntry(true); }}
        />

        {/* Action row: notes + settle + share + finish */}
        {rounds.length > 0 && (
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', paddingBottom: 8, flexWrap: 'wrap' }}>
            <button onClick={() => setSessionNotesOpen(true)}
              style={{ fontSize: 11, padding: '4px 12px', borderRadius: 20, background: 'transparent', border: '1px solid var(--felt-line)', color: settings.sessionNotes ? 'var(--cream-dim)' : 'var(--muted)', cursor: 'pointer' }}>
              📝 {settings.sessionNotes ? settings.sessionNotes.slice(0, 20) + (settings.sessionNotes.length > 20 ? '…' : '') : t.sessionNotesBtn}
            </button>
            <button onClick={() => setShowSettlement(true)}
              style={{ fontSize: 11, padding: '4px 12px', borderRadius: 20, background: 'transparent', border: '1px solid var(--felt-line)', color: 'var(--muted)', cursor: 'pointer' }}>
              💰 {t.settlementBtn}
            </button>
            {authUser && backendSessionId && (
              <button onClick={() => setShowShare(true)}
                style={{ fontSize: 11, padding: '4px 12px', borderRadius: 20, background: sessionShared ? 'rgb(var(--tint) / 0.15)' : 'transparent', border: '1px solid ' + (sessionShared ? 'var(--gold)' : 'var(--felt-line)'), color: sessionShared ? 'var(--gold)' : 'var(--muted)', cursor: 'pointer' }}>
                🔗 {sessionShared ? t.shareDisable : t.shareEnable}
              </button>
            )}
            <button onClick={() => { setShowSummary(true); setSettings(s => ({ ...s, done: true })); window.mjFinal?.({ t, players, rounds, settings }); }}
              style={{ fontSize: 11, padding: '4px 12px', borderRadius: 20, background: 'rgb(var(--tint) / 0.12)', border: '1px solid rgb(var(--tint) / 0.4)', color: 'var(--gold)', cursor: 'pointer', fontWeight: 600 }}>
              🏆 {t.summaryBtn}
            </button>
          </div>
        )}

        {/* Sync status — auto-sync does the work, show status only */}
        {authUser && rounds.length > 0 && (
          <div style={{ textAlign: 'center', paddingBottom: 16 }}>
            {syncing ? (
              <span style={{ fontSize: 11, color: 'var(--muted)' }}>☁ {t.syncNow}…</span>
            ) : syncStatus === 'error' ? (
              <button onClick={syncSession} style={{ fontSize: 11, color: 'var(--red)', background: 'transparent', border: 'none', cursor: 'pointer' }}>
                {t.syncError}
              </button>
            ) : syncStatus === 'deleted' ? (
              <button onClick={saveAgain} style={{ fontSize: 12, color: 'var(--gold)', background: 'transparent', border: 'none', cursor: 'pointer', textDecoration: 'underline' }}>
                {t.syncDeleted}
              </button>
            ) : syncStatus === 'synced' ? (
              <span style={{ fontSize: 11, color: 'var(--gold)', opacity: 0.7 }}>☁ {t.syncDone}</span>
            ) : null}
          </div>
        )}
        {!authUser && rounds.length > 0 && (
          <div style={{ textAlign: 'center', paddingBottom: 16 }}>
            <button onClick={() => setShowAuth(true)}
              style={{ fontSize: 13, color: 'var(--gold)', background: 'transparent', border: 'none', cursor: 'pointer', textDecoration: 'underline', padding: 8 }}>
              {t.syncLoginPrompt}
            </button>
          </div>
        )}
      </div>

      <div className="bottomnav">
        <button className="nav-icon" title={t.review} onClick={() => setShowReview(true)}>☰</button>
        {aiReady && <button className="nav-icon" title={t.vcTitle} aria-label={t.vcTitle} onClick={() => (authToken ? setShowVoice(true) : setShowAuth(true))} style={{ fontSize: 18 }}>🎙</button>}
        <button className="fab" onClick={() => { setVoicePrefill(null); setEditingIdx(null); setShowEntry(true); }}>
          <span aria-hidden="true">+</span>{t.recordRound}
        </button>
        <button className="nav-icon" title={t.fanCounterBtn} onClick={() => setShowFanCounter(true)} style={{ fontSize: 14, fontFamily: 'var(--serif)' }}>番</button>
        <button className="nav-icon" title={t.more} aria-label={t.more} onClick={() => setShowMore(true)}>⋯</button>
      </div>

      {showMore && (
        <div className="sheet-backdrop" onClick={e => { if (e.target === e.currentTarget) setShowMore(false); }}>
          <div className="sheet">
            <div className="sheet-header"><h2>{t.more}</h2><button className="close-btn" aria-label={t.close} onClick={() => setShowMore(false)}>×</button></div>
            <div className="sheet-body" style={{ display: 'grid', gap: 10 }}>
              <div className="memory-grid three" style={{ margin: 0 }}>
                {[['tv', '📺', t.tvTitle], ['replay', '🎬', t.rpTitle], ['news', '📰', t.nwName], ['treat', '🍜', t.trTitle], ['guide', '📖', t.guideTitle], ['fx', '🔊', t.setTitle]].map(([k, icon, label]) => <button key={k} disabled={!rounds.length && ['replay', 'news', 'treat'].includes(k)} onClick={() => { setShowMore(false); setExtra(k); }}><span aria-hidden="true">{icon}</span>{label}</button>)}
              </div>
              <button className="btn btn-secondary btn-block btn-lg" onClick={() => { setShowMore(false); setShowExport(true); }}>↗ {t.export}</button>
              <button className="btn btn-secondary btn-block btn-lg" onClick={() => { setShowMore(false); newSession(); }}>⟲ {t.newSession}</button>
            </div>
          </div>
        </div>
      )}
      {showEntry && (
        <RoundEntry fanAi={fanAi}
          t={t} settings={settings} players={players}
          dealerIdx={editingIdx != null ? MJ.computeDealerIdx(rounds, settings, editingIdx) : dealerIdx}
          initial={editingIdx != null ? editingRound : voicePrefill}
          simpleMode={!!tweaks.simpleMode}
          onSave={saveRound}
          onCancel={() => { setShowEntry(false); setEditingIdx(null); setVoicePrefill(null); }}
        />
      )}
      {showReview && (
        <Review uploadPhoto={authToken ? uploadPhoto : null} t={t} settings={settings} players={players} rounds={rounds}
          onEdit={(idx) => { setShowReview(false); editRound(idx); }}
          onDelete={(idx) => deleteRound(idx)}
          onClose={() => setShowReview(false)}
        />
      )}
      {showExport && (
        <ExportSheet t={t} settings={settings} players={players} rounds={rounds}
          onClose={() => setShowExport(false)}
        />
      )}
      {showSettlement && (
        <SettlementSheet t={t} settings={settings} players={players} rounds={rounds}
          onClose={() => setShowSettlement(false)}
        />
      )}
      {showFanCounter && (
        <FanHelper t={t} settings={settings} standalone={true} ai={fanAi}
          onUse={() => setShowFanCounter(false)}
          onClose={() => setShowFanCounter(false)}
        />
      )}
      {showShare && (
        <ShareSheet t={t} backendSessionId={backendSessionId} authToken={authToken}
          shared={sessionShared} watchCode={settings?.watchCode} onToggle={toggleShare}
          onClose={() => setShowShare(false)}
        />
      )}
      {sessionNotesOpen && (
        <NotesSheet t={t} value={settings.sessionNotes || ''}
          onChange={updateSessionNotes}
          onClose={() => setSessionNotesOpen(false)}
        />
      )}
      {showVoice && (
        <VoiceEntry
          t={t} settings={settings} players={players} dealerIdx={dealerIdx}
          authToken={authToken}
          onParsed={(data) => { setVoicePrefill(data); setShowVoice(false); setEditingIdx(null); setShowEntry(true); }}
          onClose={() => setShowVoice(false)}
        />
      )}
      {confirm && (
        <div className="sheet-backdrop" style={{ alignItems: 'center' }} onClick={(e) => { if (e.target === e.currentTarget) setConfirm(null); }}>
          <div className="confirm">
            <h3>{t.appName}</h3>
            <p>{confirm.msg}</p>
            <div className="confirm-actions">
              <button className="btn btn-secondary" onClick={() => setConfirm(null)}>{t.no}</button>
              <button className="btn btn-primary" onClick={() => { confirm.onYes(); setConfirm(null); }}>{t.yes}</button>
            </div>
          </div>
        </div>
      )}
      <TweaksPanel title="Tweaks">
        <TweakSection title="Mode">
          <TweakRadio
            label="Scoring"
            value={tweaks.simpleMode ? 'simple' : 'detailed'}
            options={[{ value: 'detailed', label: 'Fan-based' }, { value: 'simple', label: 'Simple' }]}
            onChange={(v) => setTweak('simpleMode', v === 'simple')}
          />
        </TweakSection>
      </TweaksPanel>
      {showSummary && (
        <SummarySheet t={t} settings={settings} players={players} rounds={rounds}
          sessionId={backendSessionId} authToken={authToken} onShow={setExtra}
          onRematch={rematch} onClose={() => setShowSummary(false)} />
      )}
      {extra && !['guide', 'fx', 'tour'].includes(extra) && React.createElement({ tv: TvMode, replay: Replay, news: Newspaper, treat: Treat }[extra], { t, settings, players, rounds, sessionId: backendSessionId, authToken, onClose: () => setExtra(null) })}
      {extra !== 'tv' && <EffectLayer authToken={authToken} t={t} settings={settings} players={players} rounds={rounds} sessionId={backendSessionId} />}
      <RecordAlert t={t} authToken={authToken} sessionId={backendSessionId} settings={settings} players={players} rounds={rounds} />
      {undoBuffer && (
        <div className="undo-bar">
          <span>{t.undoRoundAdded}</span>
          <button onClick={undoLastRound}>{t.undo}</button>
        </div>
      )}
      {overlays}
    </div>
  );
}

// ── Join by code sheet ───────────────────────────────────────────────────────
function JoinSheet({ t, onJoin, onClose }) {
  const [chars, setChars] = React.useState(Array(6).fill(''));
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState('');
  const inputRefs = React.useRef([]);

  const code = chars.join('').toUpperCase();

  function handleChange(i, e) {
    const val = e.target.value.replace(/[^a-zA-Z]/g, '').toUpperCase().slice(-1);
    const next = [...chars];
    next[i] = val;
    setChars(next);
    setError('');
    if (val && i < 5) setTimeout(() => inputRefs.current[i + 1]?.focus(), 0);
    if (next.join('').length === 6) setTimeout(() => submit(next.join('')), 50);
  }

  function handleKeyDown(i, e) {
    if (e.key === 'Backspace' && !chars[i] && i > 0) {
      inputRefs.current[i - 1]?.focus();
    }
  }

  function handlePaste(e) {
    const text = e.clipboardData.getData('text').replace(/[^a-zA-Z]/g, '').toUpperCase().slice(0, 6);
    if (text.length === 6) {
      setChars(text.split(''));
      setTimeout(() => submit(text), 50);
    }
  }

  async function submit(c) {
    const finalCode = (c || code).replace(/\s/g, '');
    if (finalCode.length !== 6) return;
    setLoading(true); setError('');
    try {
      const res = await fetch(`${API}/watch/code/${finalCode}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Not found');
      onJoin(data.session.id);
    } catch {
      setError(t.joinError);
      setChars(Array(6).fill(''));
      setTimeout(() => inputRefs.current[0]?.focus(), 0);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="sheet-backdrop" style={{ zIndex: 300 }} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sheet" onClick={e => e.stopPropagation()}>
        <div className="sheet-header">
          <h2>{t.joinTitle}</h2>
          <button className="close-btn" onClick={onClose}>×</button>
        </div>
        <div className="sheet-body" style={{ paddingTop: 8 }}>
          <p style={{ fontSize: 13, color: 'var(--muted)', marginTop: 0, marginBottom: 24, textAlign: 'center' }}>{t.joinHint}</p>

          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginBottom: 24 }} onPaste={handlePaste}>
            {chars.map((c, i) => (
              <input
                key={i}
                ref={el => inputRefs.current[i] = el}
                value={c}
                onChange={e => handleChange(i, e)}
                onKeyDown={e => handleKeyDown(i, e)}
                maxLength={2}
                autoFocus={i === 0}
                style={{
                  width: 44, height: 56, textAlign: 'center', fontSize: 22, fontWeight: 700,
                  textTransform: 'uppercase', letterSpacing: 0, padding: 0,
                  background: c ? 'rgb(var(--tint) / 0.15)' : 'var(--felt-3)',
                  border: '2px solid ' + (error ? 'var(--red)' : c ? 'var(--gold)' : 'var(--felt-line)'),
                  borderRadius: 10, color: 'var(--cream)', outline: 'none',
                  transition: 'border-color 0.15s, background 0.15s',
                }}
              />
            ))}
          </div>

          {error && <div style={{ textAlign: 'center', color: 'var(--red)', fontSize: 13, marginBottom: 16 }}>{error}</div>}

          <button
            className="btn btn-primary btn-block btn-lg"
            onClick={() => submit()}
            disabled={loading || code.length !== 6}
            style={{ opacity: code.length !== 6 ? 0.4 : 1 }}
          >
            {loading ? '...' : t.joinBtn}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Share sheet ─────────────────────────────────────────────────────────────
function ShareSheet({ t, backendSessionId, authToken, shared, watchCode, onToggle, onClose }) {
  const [toast, setToast] = React.useState(null);
  const qrRef = React.useRef(null);
  const watchUrl = `${window.location.origin}${window.location.pathname}#watch/${backendSessionId}`;

  React.useEffect(() => {
    if (!shared || !watchUrl || !qrRef.current || !window.QRCode) return;
    qrRef.current.innerHTML = '';
    new window.QRCode(qrRef.current, {
      text: watchUrl, width: 160, height: 160,
      colorDark: '#1e3028', colorLight: '#f0e8d5',
      correctLevel: window.QRCode.CorrectLevel.M,
    });
  }, [shared, watchUrl]);

  function copyCode() {
    navigator.clipboard.writeText(watchCode).then(() => {
      setToast(t.watchCodeCopied);
      setTimeout(() => setToast(null), 1800);
    });
  }

  function copyLink() {
    navigator.clipboard.writeText(watchUrl).then(() => {
      setToast(t.shareCopied);
      setTimeout(() => setToast(null), 1800);
    });
  }

  const formattedCode = watchCode ? watchCode.slice(0, 3) + ' ' + watchCode.slice(3) : '';

  return (
    <div className="sheet-backdrop" style={{ zIndex: 300 }} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sheet" onClick={e => e.stopPropagation()}>
        <div className="sheet-header">
          <h2>{t.shareTitle}</h2>
          <button className="close-btn" onClick={onClose}>×</button>
        </div>
        <div className="sheet-body">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 24 }}>
            <button className={"btn btn-block " + (shared ? "btn-secondary" : "btn-primary")} onClick={() => onToggle(!shared)}>
              {shared ? t.shareDisable : t.shareEnable}
            </button>
          </div>

          {shared && watchCode && (
            <div>
              <div className="section-title">{t.watchCode}</div>
              <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 12 }}>{t.watchCodeHint}</div>

              {/* Big code display */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20, background: 'rgb(var(--tint) / 0.08)', border: '1px solid rgb(var(--tint) / 0.3)', borderRadius: 14, padding: '16px 18px' }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontFamily: 'var(--mono)', fontSize: 34, fontWeight: 700, color: 'var(--gold)', letterSpacing: '0.18em' }}>
                    {formattedCode}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>
                    {t.joinHint}
                  </div>
                </div>
                <button onClick={copyCode}
                  style={{ background: 'var(--gold)', color: 'var(--felt-1)', border: 'none', borderRadius: 10, padding: '10px 14px', fontWeight: 700, fontSize: 13, cursor: 'pointer', flexShrink: 0 }}>
                  {t.watchCodeCopy}
                </button>
              </div>

              {/* QR Code */}
              <div style={{ display: 'flex', justifyContent: 'center', margin: '16px 0 8px' }}>
                <div ref={qrRef} style={{ background: '#f0e8d5', borderRadius: 10, padding: 8 }} />
              </div>
              <div style={{ textAlign: 'center', fontSize: 11, color: 'var(--muted)', marginBottom: 16 }}>{t.qrScanHint}</div>

              {/* URL fallback */}
              <div className="section-title" style={{ fontSize: 11 }}>{t.shareLink}</div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <div style={{ flex: 1, background: 'rgb(var(--well) / 0.3)', border: '1px solid var(--felt-line)', borderRadius: 8, padding: '8px 12px', fontSize: 10, color: 'var(--muted)', wordBreak: 'break-all', fontFamily: 'var(--mono)' }}>
                  {watchUrl}
                </div>
                <button className="btn btn-secondary" onClick={copyLink} style={{ flexShrink: 0, padding: '8px 12px', fontSize: 12 }}>📋</button>
              </div>
            </div>
          )}
        </div>
      </div>
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

// ── Notes sheet ──────────────────────────────────────────────────────────────
function NotesSheet({ t, value, onChange, onClose }) {
  const [draft, setDraft] = React.useState(value);
  function save() { onChange(draft.trim()); onClose(); }
  return (
    <div className="sheet-backdrop" style={{ zIndex: 300 }} onClick={(e) => { if (e.target === e.currentTarget) { save(); } }}>
      <div className="sheet" onClick={e => e.stopPropagation()}>
        <div className="sheet-header">
          <h2>{t.sessionNotesLabel}</h2>
          <button className="close-btn" onClick={() => { save(); }}>×</button>
        </div>
        <div className="sheet-body">
          <input
            type="text"
            value={draft}
            onChange={e => setDraft(e.target.value)}
            placeholder={t.sessionNotesPh}
            autoFocus
            onKeyDown={e => { if (e.key === 'Enter') save(); }}
            style={{ width: '100%' }}
          />
        </div>
        <div className="sheet-footer">
          <button className="btn btn-primary btn-block" onClick={save}>{t.save}</button>
        </div>
      </div>
    </div>
  );
}

// ── Watch view (spectator) ───────────────────────────────────────────────────
function WatchView({ t, sessionId, lang, setLang, onBack }) {
  const [session, setSession] = React.useState(null);
  const [error, setError] = React.useState('');
  const [lastUpdate, setLastUpdate] = React.useState(null);
  const [floatingEmojis, setFloatingEmojis] = React.useState([]);
  const [tv, setTv] = React.useState(false);
  const seenReactions = React.useRef(new Set());

  async function load() {
    try {
      const res = await fetch(`${API}/watch/${sessionId}`);
      if (!res.ok) throw new Error(mjError((await res.json()).error || 'Not found'));
      const data = await res.json();
      setSession(data.session);
      setLastUpdate(new Date());
      setError('');
      // Trigger floating emoji for new reactions
      if (data.reactions?.length) {
        const newOnes = data.reactions.filter(r => !seenReactions.current.has(r.ts));
        newOnes.forEach(r => {
          seenReactions.current.add(r.ts);
          const id = r.ts + Math.random();
          const x = 20 + Math.random() * 60; // percent
          setFloatingEmojis(prev => [...prev, { id, emoji: r.emoji, x }]);
          setTimeout(() => setFloatingEmojis(prev => prev.filter(e => e.id !== id)), 2200);
        });
      }
    } catch (e) {
      setError(e instanceof TypeError ? mjError('Network error') : e.message);
    }
  }

  async function sendReaction(emoji) {
    try { await fetch(`${API}/watch/${sessionId}/react`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ emoji }) }); } catch {}
    // Show locally immediately
    const id = Date.now() + Math.random();
    const x = 20 + Math.random() * 60;
    setFloatingEmojis(prev => [...prev, { id, emoji, x }]);
    setTimeout(() => setFloatingEmojis(prev => prev.filter(e => e.id !== id)), 2200);
  }

  useEffectA(() => {
    load();
    const iv = setInterval(load, 5000);
    return () => clearInterval(iv);
  }, [sessionId]);

  if (error) return (
    <div className="app" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100dvh' }}>
      <div style={{ textAlign: 'center', color: 'var(--muted)', padding: 40 }}>
        <div style={{ fontSize: 32, marginBottom: 12, fontFamily: 'var(--serif)', color: 'var(--gold-deep)' }}>麻</div>
        <div style={{ color: 'var(--red)', marginBottom: 8 }}>{error}</div>
        <button className="btn btn-secondary" onClick={load}>{t.watchRefresh}</button>
      </div>
    </div>
  );

  if (!session) return (
    <div className="app" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100dvh' }}>
      <div style={{ color: 'var(--muted)' }}>...</div>
    </div>
  );

  const { mode, players, rounds } = session;
  const settings = { ...session.settings, mode };
  const N = mode;
  const totals = MJ.computeTotals(rounds, settings);

  return (
    <div className="app">
      <div className="topbar">
        <div className="brand">
          <div className="brand-mark">麻</div>
          <div>
            <div className="brand-name">{t.appName}</div>
            <div className="brand-tag" style={{ color: 'var(--gold)', fontSize: 10 }}>
              ● {t.watchLive} · {t.watchReadOnly}
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <LangToggle lang={lang} setLang={setLang} />
          {lastUpdate && <span style={{ fontSize: 10, color: 'var(--muted)' }}>{lastUpdate.toLocaleTimeString(mjLocale(), { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>}
          {onBack && <button onClick={onBack} style={{ background: 'transparent', border: '1px solid var(--felt-line)', color: 'var(--muted)', borderRadius: 16, padding: '4px 10px', fontSize: 12, cursor: 'pointer' }}>{t.watchBack}</button>}

        </div>
      </div>
      <div className="content">
        <ScoreArea t={t} settings={settings} players={players} rounds={rounds} />
        {settings.sessionNotes && (
          <div style={{ fontSize: 12, color: 'var(--muted)', fontStyle: 'italic', margin: '0 0 12px', padding: '8px 12px', background: 'rgb(var(--well) / 0.15)', borderRadius: 8, borderLeft: '2px solid var(--felt-line)' }}>
            {settings.sessionNotes}
          </div>
        )}
        {rounds.length > 0 && (
          <div>
            <div className="section-title">{t.reviewTitle}</div>
            <table className="history-table">
              <thead>
                <tr><th>#</th>{players.map((p, i) => <th key={i}>{p}</th>)}</tr>
              </thead>
              <tbody>
                {rounds.map((r, idx) => {
                  const d = MJ.computeDeltas(r, settings, MJ.computeDealerIdx(rounds, settings, idx));
                  return (
                    <tr key={idx}>
                      <td>{idx + 1}</td>
                      {d.map((v, i) => <td key={i} className={v > 0 ? 'delta-pos' : v < 0 ? 'delta-neg' : 'delta-zero'}>{v > 0 ? '+' : ''}{v}</td>)}
                    </tr>
                  );
                })}
                <tr className="totals">
                  <td>{t.total}</td>
                  {totals.map((v, i) => <td key={i} className={v > 0 ? 'delta-pos' : v < 0 ? 'delta-neg' : 'delta-zero'}>{v > 0 ? '+' : ''}{v}</td>)}
                </tr>
              </tbody>
            </table>
          </div>
        )}

        {/* Emoji reaction bar */}
        <div className="emoji-bar">
          {['🀄','🔥','😱','👏','💀'].map(e => (
            <button key={e} className="emoji-btn" onClick={() => sendReaction(e)}>{e}</button>
          ))}
        </div>
      </div>

      {tv ? <TvMode t={t} settings={settings} players={players} rounds={rounds} sessionId={sessionId} onClose={() => setTv(false)} /> : <EffectLayer t={t} settings={settings} players={players} rounds={rounds} sessionId={sessionId} />}

      {/* Floating emoji animations */}
      {floatingEmojis.map(fe => (
        <div key={fe.id} className="emoji-float" style={{ left: `${fe.x}%`, bottom: '20%' }}>{fe.emoji}</div>
      ))}
    </div>
  );
}

// ── Android install banner ──────────────────────────────────────────────────
function AndroidInstallBanner({ t, prompt, onDismiss }) {
  const [installing, setInstalling] = React.useState(false);

  async function install() {
    if (!prompt) return;
    setInstalling(true);
    try {
      prompt.prompt();
      const { outcome } = await prompt.userChoice;
      if (outcome === 'accepted') onDismiss();
    } finally {
      setInstalling(false);
    }
  }

  return (
    <div style={{
      position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 9999,
      background: 'linear-gradient(180deg,var(--felt-2),var(--felt-1))',
      borderTop: '1px solid rgb(var(--tint) / 0.4)',
      padding: '14px 16px calc(16px + env(safe-area-inset-bottom))',
      display: 'flex', alignItems: 'center', gap: 12,
    }}>
      <div style={{ width: 40, height: 40, borderRadius: 10, background: 'linear-gradient(180deg,#f0e8d5,#ddd0b0)', color: '#2a4038', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'var(--serif)', fontWeight: 700, fontSize: 22, flexShrink: 0 }}>麻</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 700, color: 'var(--gold)', fontSize: 14, marginBottom: 2 }}>{t.androidInstallTitle}</div>
        <div style={{ fontSize: 12, color: 'var(--cream-dim)' }}>
          {prompt ? t.androidInstallHint : t.androidInstallManual}
        </div>
      </div>
      {prompt && (
        <button
          onClick={install}
          disabled={installing}
          style={{ background: 'var(--gold)', color: 'var(--felt-1)', border: 'none', borderRadius: 20, padding: '8px 18px', fontWeight: 700, fontSize: 13, cursor: 'pointer', flexShrink: 0 }}>
          {installing ? '...' : t.androidInstallBtn}
        </button>
      )}
      <button onClick={onDismiss} style={{ background: 'transparent', border: 'none', color: 'var(--muted)', fontSize: 22, cursor: 'pointer', padding: '0 2px', lineHeight: 1, flexShrink: 0 }}>×</button>
    </div>
  );
}

// ── iOS install banner ───────────────────────────────────────────────────────
function IOSInstallBanner({ t }) {
  const [visible, setVisible] = React.useState(() => {
    try {
      const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
      const isStandalone = window.navigator.standalone;
      const dismissed = localStorage.getItem('pwa-ios-dismissed');
      const isSafari = isIOS && /WebKit/.test(navigator.userAgent) && !/CriOS|FxiOS|OPiOS/.test(navigator.userAgent);
      return isSafari && !isStandalone && !dismissed;
    } catch { return false; }
  });

  if (!visible) return null;

  function dismiss() {
    setVisible(false);
    try { localStorage.setItem('pwa-ios-dismissed', '1'); } catch {}
  }

  return (
    <div style={{
      position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 9999,
      background: 'linear-gradient(180deg,var(--felt-2),var(--felt-1))',
      borderTop: '1px solid rgb(var(--tint) / 0.4)',
      padding: '14px 16px 32px',
      display: 'flex', alignItems: 'flex-start', gap: 12,
    }}>
      <div style={{ width: 40, height: 40, borderRadius: 10, background: 'linear-gradient(180deg,#f0e8d5,#ddd0b0)', color: '#2a4038', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'var(--serif)', fontWeight: 700, fontSize: 22, flexShrink: 0 }}>麻</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 700, color: 'var(--gold)', fontSize: 14, marginBottom: 4 }}>{t.iosInstallTitle}</div>
        <div style={{ fontSize: 12, color: 'var(--cream-dim)', lineHeight: 1.6 }}>
          {t.iosInstallHint}
        </div>
        <div style={{ marginTop: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ fontSize: 11, color: 'var(--muted)' }}>Safari</span>
          <span style={{ fontSize: 18, color: 'var(--cream-dim)' }}>→</span>
          <span style={{ background: 'rgba(0,122,255,0.2)', border: '1px solid rgba(0,122,255,0.5)', borderRadius: 6, padding: '2px 8px', fontSize: 11, color: 'var(--cream)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <span style={{ fontSize: 14 }}>⬆</span> Share
          </span>
          <span style={{ fontSize: 18, color: 'var(--cream-dim)' }}>→</span>
          <span style={{ background: 'rgb(var(--tint) / 0.15)', border: '1px solid rgb(var(--tint) / 0.35)', borderRadius: 6, padding: '2px 8px', fontSize: 11, color: 'var(--gold)' }}>
            Add to Home Screen
          </span>
        </div>
      </div>
      <button onClick={dismiss} style={{ background: 'transparent', border: 'none', color: 'var(--muted)', fontSize: 22, cursor: 'pointer', padding: '0 2px', lineHeight: 1, flexShrink: 0, marginTop: -2 }}>×</button>
    </div>
  );
}

// ── Onboarding modal ─────────────────────────────────────────────────────────
function OnboardingModal({ t, onDone }) {
  const steps = [
    { icon: '⚙', text: t.onboardStep1 },
    { icon: '+', text: t.onboardStep2 },
    { icon: '💰', text: t.onboardStep3 },
    { icon: '👤', text: t.onboardStep4 },
  ];
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 9998, background: 'rgba(0,0,0,0.8)', display: 'flex', alignItems: 'flex-end' }}>
      <div style={{ width: '100%', background: 'linear-gradient(180deg,var(--felt-2),var(--felt-1))', borderRadius: '20px 20px 0 0', padding: '28px 20px 40px', borderTop: '1px solid rgb(var(--tint) / 0.35)' }}>
        <div style={{ textAlign: 'center', marginBottom: 24 }}>
          <div style={{ fontSize: 36, fontFamily: 'var(--serif)', color: 'var(--gold)', marginBottom: 10 }}>麻</div>
          <h2 style={{ margin: 0, color: 'var(--cream)', fontSize: 19, fontFamily: 'var(--serif)' }}>{t.onboardTitle}</h2>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginBottom: 28 }}>
          {steps.map((s, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
              <div style={{ width: 36, height: 36, borderRadius: '50%', background: 'rgb(var(--tint) / 0.12)', border: '1px solid rgb(var(--tint) / 0.3)', color: 'var(--gold)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, flexShrink: 0 }}>{s.icon}</div>
              <div style={{ fontSize: 13, color: 'var(--cream-dim)', lineHeight: 1.55 }}>{s.text}</div>
            </div>
          ))}
        </div>
        <button className="btn btn-primary btn-block btn-lg" onClick={onDone}>{t.onboardGotIt}</button>
      </div>
    </div>
  );
}

// ── Feedback sheet ───────────────────────────────────────────────────────────
function FeedbackSheet({ t, authToken, onClose }) {
  const [title, setTitle] = React.useState('');
  const [message, setMessage] = React.useState('');
  const [status, setStatus] = React.useState(null); // null | 'sending' | 'ok' | 'error'

  async function submit() {
    if (!title.trim() || !message.trim()) return;
    setStatus('sending');
    try {
      const res = await fetch(`${API}/feedback`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({ title: title.trim(), message: message.trim() }),
      });
      if (!res.ok) throw new Error();
      setStatus('ok');
      setTimeout(onClose, 2000);
    } catch {
      setStatus('error');
    }
  }

  return (
    <div className="sheet-backdrop" style={{ zIndex: 300 }} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sheet" onClick={e => e.stopPropagation()}>
        <div className="sheet-header">
          <h2>{t.feedbackTitle}</h2>
          <button className="close-btn" onClick={onClose}>×</button>
        </div>
        {status === 'ok' ? (
          <div className="sheet-body" style={{ textAlign: 'center', padding: '32px 20px' }}>
            <div style={{ fontSize: 36, marginBottom: 12 }}>🎉</div>
            <div style={{ color: 'var(--gold)', fontWeight: 600 }}>{t.feedbackSuccess}</div>
          </div>
        ) : (
          <>
            <div className="sheet-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {!authToken && (
                <div style={{ fontSize: 12, color: 'var(--muted)', padding: '8px 12px', background: 'rgb(var(--well) / 0.2)', borderRadius: 8, borderLeft: '2px solid var(--felt-line)' }}>
                  {t.syncLoginPrompt}
                </div>
              )}
              <div>
                <div className="section-title">{t.feedbackTitleLabel}</div>
                <input
                  type="text"
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                  placeholder={t.feedbackTitlePh}
                  style={{ width: '100%' }}
                  maxLength={120}
                  autoFocus
                />
              </div>
              <div>
                <div className="section-title">{t.feedbackMessage}</div>
                <textarea
                  value={message}
                  onChange={e => setMessage(e.target.value)}
                  placeholder={t.feedbackMessagePh}
                  rows={5}
                  maxLength={2000}
                  style={{ width: '100%', resize: 'vertical', minHeight: 100, background: 'var(--felt-3)', border: '1px solid var(--felt-line)', borderRadius: 10, color: 'var(--cream)', padding: '10px 12px', fontFamily: 'inherit', fontSize: 14, boxSizing: 'border-box' }}
                />
              </div>
              {status === 'error' && (
                <div style={{ color: 'var(--red)', fontSize: 13 }}>{t.feedbackError}</div>
              )}
            </div>
            <div className="sheet-footer">
              <button
                className="btn btn-primary btn-block"
                onClick={submit}
                disabled={!authToken || !title.trim() || !message.trim() || status === 'sending'}
                style={{ opacity: (!authToken || !title.trim() || !message.trim()) ? 0.5 : 1 }}
              >
                {status === 'sending' ? t.feedbackSubmitting : t.feedbackSubmit}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function LangToggle({ lang, setLang }) {
  return (
    <div className="lang-toggle">
      <button className={lang === 'en' ? 'active' : ''} onClick={() => setLang('en')}>EN</button>
      <button className={lang === 'zh' ? 'active' : ''} onClick={() => setLang('zh')}>中</button>
    </div>
  );
}

function AuthButton({ authUser, onClick }) {
  return (
    <button onClick={onClick} title={authUser ? authUser.name : window.I18N[window.MJ_LANG].authSignIn}
      style={{
        width: 30, height: 30, borderRadius: '50%',
        background: authUser ? 'var(--gold)' : 'var(--felt-2)',
        border: '1px solid ' + (authUser ? 'var(--gold)' : 'var(--felt-line)'),
        color: authUser ? 'var(--felt-1)' : 'var(--muted)',
        fontSize: 13, fontWeight: 700, cursor: 'pointer',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
      {authUser ? authUser.name.charAt(0).toUpperCase() : '👤'}
    </button>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(<App />);
