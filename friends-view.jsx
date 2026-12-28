// Friends: my code, requests, list. Plus the screen for someone opening a friend link.
const { useState: useStateFR, useEffect: useEffectFR, useRef: useRefFR } = React;

function QR({ url }) {
  const box = useRefFR(null);
  useEffectFR(() => {
    if (!box.current || !window.QRCode) return;
    box.current.innerHTML = '';
    new window.QRCode(box.current, { text: url, width: 148, height: 148, colorDark: '#1e3028', colorLight: '#f0e8d5' });
  }, [url]);
  return <div ref={box} style={{ background: '#f0e8d5', borderRadius: 10, padding: 8, width: 164, height: 164, margin: '12px auto' }} />;
}

function FriendsTab({ t, authToken, data, reload }) {
  const [code, setCode] = useStateFR('');
  const [busy, setBusy] = useStateFR(false);
  const [error, setError] = useStateFR('');
  const [notice, setNotice] = useStateFR('');
  const [remove, setRemove] = useStateFR(null);
  const [copied, setCopied] = useStateFR(false);
  useEffectFR(() => { reload().catch(e => setError(e.message)); }, []);

  async function run(fn) {
    setBusy(true); setError(''); setNotice('');
    try { await fn(); await reload(); } catch (e) { setError(e.message); } finally { setBusy(false); setRemove(null); }
  }
  const add = e => { e.preventDefault(); run(async () => {
    const r = await mjApi('/friends', { token: authToken, method: 'POST', body: { code } });
    setCode(''); setNotice((r.status === 'friends' ? t.frNow : t.frSent).replace('{name}', () => r.name));
  }); };
  const del = id => run(() => mjApi(`/friends/${id}`, { token: authToken, method: 'DELETE' }));

  if (!data) return error ? <LoadError t={t} message={error} onRetry={() => { setError(''); reload().catch(e => setError(e.message)); }} /> : <Skeleton rows={4} />;
  const url = `${window.location.origin}/#add/${data.code}`;
  async function copy() { try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch {} }

  return (
    <div>
      {data.incoming.length > 0 && <div className="section-title">{t.frIncoming}</div>}
      {data.incoming.map(f => (
        <div key={f.id} className="pv-row" style={{ border: '1px solid var(--gold)' }}>
          <div className="pv-name">{f.name}</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-secondary" disabled={busy} onClick={() => del(f.id)}>{t.frDecline}</button>
            <button className="btn btn-primary" disabled={busy} onClick={() => run(() => mjApi(`/friends/${f.id}/accept`, { token: authToken, method: 'POST' }))}>{t.frAccept}</button>
          </div>
        </div>
      ))}

      <form onSubmit={add} style={{ marginBottom: 20 }}>
        <div className="section-title">{t.frAddTitle}</div>
        <div style={{ display: 'flex', gap: 8 }}>
          <input type="text" aria-label={t.frAddPh} placeholder={t.frAddPh} value={code} maxLength={12} autoCapitalize="characters" autoComplete="off" onChange={e => setCode(e.target.value.toUpperCase())} style={{ flex: 1, minWidth: 0 }} />
          <button className="btn btn-primary" disabled={busy || code.replace(/[^A-Z0-9]/g, '').length !== 8}>{t.frAdd}</button>
        </div>
        {error && <div role="alert" style={{ color: 'var(--red)', fontSize: 13, marginTop: 8 }}>{error}</div>}
        {notice && <div role="status" style={{ color: 'var(--gold)', fontSize: 13, marginTop: 8 }}>{notice}</div>}
      </form>

      <div className="section-title">{t.tabFriends}</div>
      {data.friends.length + data.outgoing.length === 0 && <p className="pv-hint">{t.frNone}</p>}
      {data.friends.map(f => (
        <div key={f.id} className="pv-row"><div className="pv-name">{f.name}</div><button className="pv-link" onClick={() => setRemove(f)}>{t.frRemove}</button></div>
      ))}
      {data.outgoing.map(f => (
        <div key={f.id} className="pv-row"><div><div className="pv-name">{f.name}</div><div className="pv-sub">{t.frWaiting}</div></div><button className="pv-link" disabled={busy} onClick={() => del(f.id)}>{t.frCancel}</button></div>
      ))}

      <div className="pv-card" style={{ textAlign: 'center', marginTop: 20 }}>
        <div className="pv-sub">{t.frMyCode}</div>
        <div style={{ fontFamily: 'var(--mono)', fontSize: 24, fontWeight: 700, color: 'var(--gold)', letterSpacing: '0.08em' }}>{data.code.slice(0, 4)} {data.code.slice(4)}</div>
        <QR url={url} />
        <p className="pv-hint">{t.frMyHint}</p>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-secondary btn-block" onClick={copy}>{copied ? t.plLinkCopied : t.copyLink}</button>
          {navigator.share && <button className="btn btn-primary btn-block" onClick={() => navigator.share({ text: t.frShareText, url }).catch(() => {})}>{t.shareLinkBtn}</button>}
        </div>
      </div>
      {remove && <ConfirmBox t={t} msg={t.frRemoveConfirm} yes={t.frRemove} danger onClose={() => setRemove(null)} onYes={() => del(remove.id)} />}
    </div>
  );
}

function AddFriendSheet({ t, code, authUser, authToken, onSignIn, onClose }) {
  const [name, setName] = useStateFR(null);
  const [error, setError] = useStateFR('');
  const [done, setDone] = useStateFR('');
  const [busy, setBusy] = useStateFR(false);
  useEffectFR(() => {
    setName(null); setError('');
    mjApi(`/friends/code/${code}`).then(r => setName(r.name)).catch(e => setError(e.status === 404 ? t.frBad : e.message));
  }, [code]);
  async function ask() {
    setBusy(true); setError('');
    try {
      const r = await mjApi('/friends', { token: authToken, method: 'POST', body: { code } });
      setDone((r.status === 'friends' ? t.frNow : t.frSent).replace('{name}', () => r.name));
    } catch (e) { setError(e.code === 'own_code' ? t.frOwn : e.message); } finally { setBusy(false); }
  }
  return (
    <div className="sheet-backdrop" style={{ zIndex: 300 }}>
      <div className="sheet">
        <div className="sheet-header"><h2>{t.frAddTitle}</h2><button className="close-btn" aria-label={t.close} onClick={onClose}>×</button></div>
        <div className="sheet-body" style={{ textAlign: 'center' }}>
          {!name && !error && <Skeleton rows={2} />}
          {name && <div style={{ fontFamily: 'var(--serif)', fontSize: 32, color: 'var(--gold)', overflowWrap: 'anywhere' }}>{name}</div>}
          {name && !done && <p style={{ margin: '4px 0 10px' }}>{t.frInviteTitle}</p>}
          {name && !done && <p className="pv-hint">{t.frInviteHint}</p>}
          {error && <div role="alert" style={{ color: 'var(--red)', fontSize: 14, margin: '12px 0' }}>{error}</div>}
          {done && <div role="status" style={{ margin: '12px 0 20px' }}>{done}</div>}
          {done ? <button className="btn btn-primary btn-block btn-lg" onClick={onClose}>{t.frDone}</button>
            : name && (authUser
              ? <button className="btn btn-primary btn-block btn-lg" disabled={busy} onClick={ask}>{t.frSendReq}</button>
              : <button className="btn btn-primary btn-block btn-lg" onClick={onSignIn}>{t.claimSignIn}</button>)}
          {name && authUser && !done && <div className="pv-sub" style={{ marginTop: 10 }}>{t.claimAs} {authUser.name}</div>}
        </div>
      </div>
    </div>
  );
}

Object.assign(window, { FriendsTab, AddFriendSheet, QR });
