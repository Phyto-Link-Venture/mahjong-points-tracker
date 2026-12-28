// Setup screen: configure game mode, players, rules
const { useState } = React;

function CollapsibleSection({ title, children, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="section" style={{ marginBottom: 16 }}>
      <button
        onClick={() => setOpen(o => !o)}
        style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          width: '100%', background: 'transparent', border: 0, padding: 0, cursor: 'pointer',
          color: 'var(--gold)', marginBottom: open ? 12 : 0,
        }}
      >
        <span className="section-title" style={{ margin: 0 }}>{title}</span>
        <span style={{ fontSize: 16, color: 'var(--gold)', transition: 'transform 0.2s', display: 'inline-block', transform: open ? 'rotate(180deg)' : 'rotate(0deg)' }}>▾</span>
      </button>
      {open && children}
    </div>
  );
}

// Optional. The phone's position is read once, only after a tap, and rounded to about 1 km before it leaves the phone.
function PlaceField({ t, authToken, place, setPlace }) {
  const [saved, setSaved] = useState([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  React.useEffect(() => { if (authToken) mjApi('/places', { token: authToken }).then(r => setSaved(r.places)).catch(() => {}); }, [authToken]);
  function locate() {
    if (!navigator.geolocation) return setNote(t.plFail);
    setBusy(true); setNote('');
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      setBusy(false);
      const lat = Math.round(coords.latitude * 100) / 100, lng = Math.round(coords.longitude * 100) / 100;
      const near = saved.find(p => p.lat !== undefined && Math.abs(p.lat - lat) <= 0.015 && Math.abs(p.lng - lng) <= 0.015);
      setPlace(p => ({ name: p.name || near?.name || '', lat, lng }));
      setNote(near ? t.plFound.replace('{name}', near.name) : t.plName);
    }, e => { setBusy(false); setNote(e.code === 1 ? t.plDenied : t.plFail); }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 });
  }
  return (
    <div className="section">
      <div className="section-title">{t.plTitle}</div>
      {saved.length > 0 && <div className="chips">{saved.slice(0, 6).map(p => <button key={p.name} className={place.name === p.name ? 'active' : ''} aria-pressed={place.name === p.name} onClick={() => setPlace(place.name === p.name ? { name: '' } : p)}>{p.name}</button>)}</div>}
      <div className="place-row">
        <input type="text" maxLength={40} aria-label={t.plTitle} placeholder={t.plPlaceholder} value={place.name} onChange={e => { const name = e.target.value; setPlace(p => ({ ...p, name })); }} />
        <button className="btn btn-secondary" disabled={busy} onClick={locate}>{busy ? '…' : t.plUse}</button>
      </div>
      {note && <p className="pv-hint" role="status" style={{ color: 'var(--gold)', margin: '8px 0 0' }}>{note}</p>}
      <p className="pv-hint" style={{ margin: '8px 0 0' }}>{t.plPrivacy}</p>
    </div>
  );
}

function Setup({ t, lang, onStart, initial, friends, onAddFriend, authToken, user, preset, onCancelPreset }) {
  const [place, setPlace] = useState({ name: '' });
  const base = preset?.rules || initial;   // a cup brings its own rules
  const [mode, setMode] = useState(preset?.mode || initial?.mode || 4);
  const [handicap, setHandicap] = useState([0, 0, 0, 0]), [useHandicap, setUseHandicap] = useState(false), [fun, setFun] = useState(true);
  const seatLabels = (m) => m === 3 ? [t.east, t.south, t.west] : [t.east, t.south, t.west, t.north];
  // With friends to tap, seats start empty: names left from the last match would block the taps
  const tapToSeat = friends?.friends.length > 0;
  const [names, setNames] = useState((preset && [...preset.names, '', '', ''].slice(0, 4)) || (!tapToSeat && initial?.names) || ["", "", "", ""]);
  const [ids, setIds] = useState(() => [0, 1, 2, 3].map(i => {   // account per seat, when picked
    if (preset?.ids?.[i]) return preset.ids[i];
    const key = v => (v || '').replace(/\s+/g, '').toLowerCase(), all = friends ? [friends.me, ...friends.friends] : [];
    return (preset?.names[i] && all.find(p => key(p.seatName) === key(preset.names[i]) || key(p.name) === key(preset.names[i]))?.userId) || null;
  }));
  const [playerColors, setPlayerColors] = useState(initial?.playerColors || MJ.PLAYER_COLORS.slice(0, 4));
  const [minFan, setMinFan] = useState(base?.minFan ?? 5);
  const [maxFan, setMaxFan] = useState(base?.maxFan ?? 10);
  const [basePoint, setBasePoint] = useState(base?.basePoint ?? 1);
  const [pairwiseLoser, setPairwiseLoser] = useState(base?.pairwiseLoser ?? true);
  const [discardShare, setDiscardShare] = useState(base?.discardShare ?? 'shooter_solo');
  const [flowerPts, setFlowerPts] = useState(base?.flowerPts ?? 1);
  const [flyPts, setFlyPts] = useState(base?.flyPts ?? 1);
  const [kongOpenPts, setKongOpenPts] = useState(base?.kongOpenPts ?? 1);
  const [kongClosedPts, setKongClosedPts] = useState(base?.kongClosedPts ?? 2);
  const [dealerHold, setDealerHold] = useState(base?.dealerHold ?? false);
  const [pointValue, setPointValue] = useState(initial?.pointValue ?? 0.10);

  const seats = seatLabels(mode);
  const lookOfSeat = i => { const p = friends && [friends.me, ...friends.friends].find(x => x.userId === ids[i]); return p?.look || null; };

  const people = friends ? [{ ...friends.me, me: true }, ...friends.friends] : [];
  const seatOf = p => ids.slice(0, mode).indexOf(p.userId);
  const known = i => people.some(p => p.userId === ids[i]);

  function setSeat(i, name, id) {
    setNames(n => Object.assign([...n], { [i]: name }));
    setIds(v => Object.assign([...v], { [i]: id }));
  }
  function togglePerson(p) {
    const at = seatOf(p);
    if (at >= 0) return setSeat(at, '', null);
    // A typed name that matches becomes that person's seat; otherwise use the first empty seat
    const key = v => (v || '').replace(/\s+/g, '').toLowerCase();
    let i = seats.findIndex((_, s) => !ids[s] && key(names[s]) === key(p.seatName));
    if (i < 0) i = seats.findIndex((_, s) => !names[s]?.trim());
    if (i < 0) i = seats.findIndex((_, s) => !ids[s]);   // full: take the place of a typed name
    if (i >= 0) {
      setSeat(i, p.seatName, p.userId);
      if (p.look?.color) setPlayerColors(c => { const next = [...c], other = next.indexOf(p.look.color); if (other >= 0 && other !== i) next[other] = next[i]; next[i] = p.look.color; return next; });
    }
  }

  const missing = tapToSeat ? seats.filter((_, i) => !names[i]?.trim()).length : 0;

  function start() {
    const playerNames = seats.map((s, i) => names[i]?.trim() || s);
    onStart({
      mode, names: playerNames,
      fun, looks: seats.map((_, i) => lookOfSeat(i)), revenge: preset?.revenge && mode >= 3 ? preset.revenge : undefined, tournament: preset?.tournament,
      handicap: useHandicap && handicap.slice(0, mode).some(Boolean) ? handicap.slice(0, mode) : undefined,
      place: place.name.trim() ? { ...place, name: place.name.trim() } : null,
      playerIds: seats.map((_, i) => (known(i) ? ids[i] : null)),
      playerColors: playerColors.slice(0, mode),
      minFan: Number(minFan), maxFan: Number(maxFan),
      basePoint: Number(basePoint),
      pairwiseLoser, discardShare, dealerHold,
      flowerPts: Number(flowerPts), flyPts: Number(flyPts),
      kongOpenPts: Number(kongOpenPts), kongClosedPts: Number(kongClosedPts),
      pointValue: Number(pointValue) || 0.10,
    });
  }

  return (
    <div>
      <div className="setup-hero">
        <h1>{t.setupTitle}</h1>
        <p>{t.setupSubtitle}</p>
      </div>
      <Festival t={t} />
      {preset ? <div className="revenge-bar"><span aria-hidden="true">{preset.revenge ? '⚔️' : '🏆'}</span><b>{preset.revenge ? putText(t.rvgBar, { a: names[0] || '?', b: names[1] || '?' }) : `${preset.tournament.name}: ${t.suFor}`}</b><button className="pv-link" onClick={onCancelPreset}>{t.suCancel}</button></div> : <FortuneCard t={t} user={user} />}

      <div className="section">
        <div className="section-title">{t.gameMode}</div>
        <div className="mode-grid">
          <button className={"mode-card " + (mode === 3 ? "active" : "")} onClick={() => setMode(3)}>
            <h3>{t.threePlayer}</h3>
            <p>{t.threeDesc}</p>
          </button>
          <button className={"mode-card " + (mode === 4 ? "active" : "")} onClick={() => setMode(4)}>
            <h3>{t.fourPlayer}</h3>
            <p>{t.fourDesc}</p>
          </button>
        </div>
      </div>

      <div className="section">
        <div className="section-title">{t.players}</div>
        {friends && (
          <div style={{ marginBottom: 16 }}>
            <div style={{ marginBottom: 10, fontSize: 14, color: 'var(--cream)' }}>{t.suPick}</div>
            <div className="chips seat-chips">
              {people.map(p => {
                const on = seatOf(p) >= 0;
                const full = !on && seats.every((_, i) => ids[i]);
                return <button key={p.userId} aria-pressed={on} disabled={full} className={on ? 'active' : ''} onClick={() => togglePerson(p)}>{p.seatName}{p.me ? ` (${t.suYou})` : ''}</button>;
              })}
              <button onClick={onAddFriend}>{t.suAddFriend}</button>
            </div>
          </div>
        )}
        {seats.map((s, i) => (
          <div key={i} style={{ marginBottom: 10 }}>
            <div className="player-input-row" style={{ marginBottom: 6 }}>
              <div className="seat-badge" style={{ borderBottom: `3px solid ${playerColors[i] || MJ.PLAYER_COLORS[i]}` }}>{s}</div>
              <div style={{ position: 'relative' }}>
                <input
                  type="text" style={{ width: '100%', paddingRight: known(i) ? 72 : undefined }} maxLength={40}
                  placeholder={`${t.playerName} ${i + 1}`}
                  value={names[i] || ""}
                  onChange={(e) => setSeat(i, e.target.value, null)}
                />
                {known(i) && <span className="seat-linked">✓ {t.suLinked}</span>}
              </div>
            </div>
            <div className="color-row">
              {MJ.PLAYER_COLORS.map((c, ci) => (
                <button key={ci} className={"color-dot" + (playerColors[i] === c ? " selected" : "")}
                  style={{ background: c }}
                  onClick={() => { const nc = [...playerColors]; nc[i] = c; setPlayerColors(nc); }}
                />
              ))}
            </div>
          </div>
        ))}
      </div>

      <CollapsibleSection title={`${t.haTitle} · ${t.miTitle}`}>
        <div className="field-row"><div><div className="label">{t.suFun}</div><div className="hint">{t.suFunHint}</div></div><button className={'toggle ' + (fun ? 'on' : '')} aria-label={t.suFun} aria-pressed={fun} onClick={() => setFun(!fun)} /></div>
        <div className="field-row"><div><div className="label">{t.haOn}</div><div className="hint">{t.haSetup}</div></div><button className={'toggle ' + (useHandicap ? 'on' : '')} aria-label={t.haOn} aria-pressed={useHandicap} onClick={() => setUseHandicap(!useHandicap)} /></div>
        {useHandicap && seats.map((s, i) => <div key={i} className="field-row"><div className="label">{names[i] || s}</div><input className="num-input" type="number" aria-label={`${t.haTitle} ${names[i] || s}`} value={handicap[i]} onChange={e => setHandicap(handicap.map((v, k) => (k === i ? Math.max(-999, Math.min(999, Math.round(Number(e.target.value)) || 0)) : v)))} /></div>)}
      </CollapsibleSection>

      <PlaceField t={t} authToken={authToken} place={place} setPlace={setPlace} />

      <CollapsibleSection title={t.rules}>
        <div className="field-row">
          <div>
            <div className="label">{t.minFan}</div>
          </div>
          <input className="num-input" type="number" value={minFan} onChange={e => setMinFan(e.target.value)} min="1" />
        </div>
        <div className="field-row">
          <div>
            <div className="label">{t.maxFan}</div>
          </div>
          <input className="num-input" type="number" value={maxFan} onChange={e => setMaxFan(e.target.value)} min="1" />
        </div>
        <div className="field-row">
          <div>
            <div className="label">{t.basePoint}</div>
            <div className="hint">{t.basePointHint}{basePoint} {t.pointsLabel}/{t.fan}</div>
          </div>
          <input className="num-input" type="number" value={basePoint} onChange={e => setBasePoint(e.target.value)} min="1" />
        </div>
        <div className="field-row">
          <div>
            <div className="label">{t.pairwiseLoser}</div>
            <div className="hint">{t.pairwiseLoserHint}</div>
          </div>
          <button className={"toggle " + (pairwiseLoser ? "on" : "")} onClick={() => setPairwiseLoser(!pairwiseLoser)} />
        </div>
        <div className="field-row">
          <div>
            <div className="label">{mode === 3 ? t.suWinnerDeals : t.dealerHold}</div>
            <div className="hint">{mode === 3 ? t.suWinnerDealsHint : t.dealerHoldHint}</div>
          </div>
          {mode === 4 && <button className={"toggle " + (dealerHold ? "on" : "")} onClick={() => setDealerHold(!dealerHold)} />}
        </div>
        <div className="field-row">
          <div>
            <div className="label">{t.pointValue}</div>
            <div className="hint">{t.pointValueHint}</div>
          </div>
          <input className="num-input" type="number" value={pointValue} onChange={e => setPointValue(e.target.value)} min="0" step="0.01" />
        </div>
      </CollapsibleSection>

      <CollapsibleSection title={t.discardShare}>
        <div className="hint" style={{ color: 'var(--muted)', fontSize: 11, marginBottom: 10 }}>{t.discardShareHint}</div>
        {[
          { k: 'standard', label: t.shareStandard, desc: t.shareStandardDesc },
          { k: 'shooter_solo', label: t.shareShooter15, desc: t.shareShooter15Desc },
        ].map(o => (
          <button
            key={o.k}
            className={"mode-card " + (discardShare === o.k ? "active" : "")}
            onClick={() => setDiscardShare(o.k)}
            style={{ width: '100%', marginBottom: 8 }}
          >
            <h3 style={{ fontSize: 15 }}>{o.label}</h3>
            <p>{o.desc}</p>
          </button>
        ))}
      </CollapsibleSection>

      <CollapsibleSection title={t.bonuses}>
        <div className="field-row">
          <div className="label">{t.flowerOwn}</div>
          <input className="num-input" type="number" value={flowerPts} onChange={e => setFlowerPts(e.target.value)} min="0" />
        </div>
        {mode === 3 && (
          <div className="field-row">
            <div className="label">{t.fly}</div>
            <input className="num-input" type="number" value={flyPts} onChange={e => setFlyPts(e.target.value)} min="0" />
          </div>
        )}
        <div className="field-row">
          <div className="label">{t.kongOpen}</div>
          <input className="num-input" type="number" value={kongOpenPts} onChange={e => setKongOpenPts(e.target.value)} min="0" />
        </div>
        <div className="field-row">
          <div className="label">{t.kongClosed}</div>
          <input className="num-input" type="number" value={kongClosedPts} onChange={e => setKongClosedPts(e.target.value)} min="0" />
        </div>
      </CollapsibleSection>

      <button className="btn btn-primary btn-block btn-lg" onClick={start} disabled={missing > 0}>{missing > 0 ? `${t.suMissing} ${missing}` : <>{t.startSession} →</>}</button>
    </div>
  );
}

window.Setup = Setup;
