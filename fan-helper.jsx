// Fan calculator helper — tap combinations to tally fan count
const { useState: useStateFH, useMemo: useMemoFH } = React;

function getFanCategories(N, t) {
  return [
    {
      title: t.fhCatHand,
      items: [
        { key: 'selfDraw',     label: t.fhSelfDraw,     fan: 1 },
        { key: 'allSeq',       label: t.fhAllSeq,        fan: 1 },
        { key: 'allTrip',      label: t.fhAllTrip,       fan: 2 },
        { key: 'sevenPairs',   label: t.fhSevenPairs,    fan: 1 },
        { key: 'mixFlush',     label: t.fhMixFlush,      fan: 1 },
        { key: 'pureFlush',    label: t.fhPureFlush,     fan: 3 },
        { key: 'smallDragons', label: t.fhSmallDragons,  fan: 3 },
      ],
    },
    {
      title: t.fhCatHonor,
      items: [
        { key: 'dragonRed',   label: t.fhDragonRed,   fan: 1 },
        { key: 'dragonGreen', label: t.fhDragonGreen, fan: 1 },
        { key: 'dragonWhite', label: t.fhDragonWhite, fan: 1 },
        { key: 'seatWind',    label: t.fhSeatWind,    fan: 1 },
      ],
    },
    {
      title: t.fhCatWin,
      items: [
        { key: 'winByKong',    label: t.fhWinByKong,    fan: 1 },
        { key: 'robbingKong',  label: t.fhRobbingKong,  fan: 1 },
        { key: 'lastTile',     label: t.fhLastTile,     fan: 1 },
      ],
    },
    {
      title: t.fhCatLimit,
      items: [
        { key: 'bigDragons',        label: t.fhBigDragons,        fan: 'limit' },
        { key: 'smallWinds',        label: t.fhSmallWinds,        fan: 'limit' },
        { key: 'bigWinds',          label: t.fhBigWinds,          fan: 'limit' },
        { key: 'allHonors',         label: t.fhAllHonors,         fan: 'limit' },
        { key: 'fourKongs',         label: t.fhFourKongs,         fan: 'limit' },
        { key: 'thirteenOrphans',   label: t.fhThirteenOrphans,   fan: 'limit' },
        { key: 'nineGates',         label: t.fhNineGates,         fan: 'limit' },
        { key: 'heavenly',          label: t.fhHeavenly,          fan: 'limit' },
        { key: 'earthly',           label: t.fhEarthly,           fan: 'limit' },
        ...(N === 3 ? [{ key: 'noFlowers', label: t.fhNoFlowers, fan: 'limit' }, { key: 'fourFlies', label: t.fhFourFlies, fan: 'limit' }] : []),
      ],
    },
  ];
}

// Shrinks the photo on the phone before sending it
async function photoToJpeg(file, size = 1600, quality = 0.85) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise((ok, fail) => { img.onload = ok; img.onerror = () => fail(new Error('image')); img.src = url; });
    const scale = Math.min(1, size / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale); canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', quality).split(',')[1];
  } finally { URL.revokeObjectURL(url); }
}

// Flowers, as played in Malaysian 3-player mahjong: https://www.sloperama.com/mahjongg/malaysian.html
// Own number = 1 fan (seat 1 East, 2 South, 3 West). With 3 players nobody sits 4th, so number 4 counts for everyone.
// Each animal and face = 1. A complete set of four = 1 more. Someone else's flower = 0.
const FLOWER_SETS = [
  { key: 'season', tiles: ['spring', 'summer', 'autumn', 'winter'], numbered: true },
  { key: 'plant', tiles: ['plum', 'orchid', 'chrys', 'bamboo'], numbered: true },
  { key: 'animal', tiles: ['cat', 'rat', 'rooster', 'centipede'] },
  { key: 'face', tiles: ['face1', 'face2', 'face3', 'face4'] },
];
function flowerFan(picked, seat, mode) {
  let fan = 0, all = true;
  for (const set of FLOWER_SETS) {
    const have = set.tiles.map(x => !!picked[x]);
    have.forEach((on, i) => { if (on && (!set.numbered || i + 1 === seat || (mode === 3 && i === 3))) fan++; });
    if (have.every(Boolean)) fan++; else all = false;
  }
  return { fan, all };
}

function FanHelper({ t, settings, ai, seat: startSeat, onUse, onClose, standalone }) {
  const [flowers, setFlowers] = useStateFH({});
  const [flyFlowers, setFlyFlowers] = useStateFH(0);   // a fly may be used as a flower, 1 fan each
  const [seat, setSeat] = useStateFH(startSeat || 1);
  const [reading, setReading] = useStateFH(false);
  const [photo, setPhoto] = useStateFH(null);   // what the AI read
  const [photoError, setPhotoError] = useStateFH('');
  const fileRef = React.useRef(null);
  const [selected, setSelected] = useStateFH({});
  const [manualMax, setManualMax] = useStateFH(false);
  const N = settings.mode;
  const categories = getFanCategories(N, t);

  const { total, isLimit } = useMemoFH(() => {
    if (manualMax) return { total: settings.maxFan, isLimit: true };
    const fromFlowers = flowerFan(flowers, seat, N);
    let sum = fromFlowers.fan + flyFlowers;
    let limit = fromFlowers.all;
    for (const cat of categories) {
      for (const item of cat.items) {
        if (selected[item.key]) {
          if (item.fan === 'limit') limit = true;
          else sum += item.fan;
        }
      }
    }
    if (sum >= settings.maxFan) limit = true;
    return { total: limit ? settings.maxFan : sum, isLimit: limit };
  }, [selected, manualMax, flowers, flyFlowers, seat, settings.maxFan]);

  async function readPhoto(e) {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setReading(true); setPhotoError(''); setPhoto(null);
    try {
      const image = await photoToJpeg(file).catch(() => { throw new Error(t.fpFailed); });
      const r = await mjApi('/ai/fan-photo', { token: ai.token, method: 'POST', body: { image, mode: N }, signal: AbortSignal.timeout(50000) });
      setPhoto(r); setManualMax(false);
      setSelected(Object.fromEntries(r.keys.map(k => [k, true])));
    } catch (err) { setPhotoError(['TimeoutError', 'AbortError'].includes(err.name) ? t.fpFailed : err.message); }
    finally { setReading(false); }
  }
  const tileName = c => (c === 'X' ? t.flies : /^\d/.test(c) ? c[0] + t['tile_' + c[1]] : t['tile_' + c]);

  function toggleFlower(x) {
    setManualMax(false);
    setSelected(prev => ({ ...prev, noFlowers: false }));
    setFlowers(prev => ({ ...prev, [x]: !prev[x] }));
  }
  function toggle(key) {
    setManualMax(false);
    if (key === 'noFlowers') { setFlowers({}); setFlyFlowers(0); }
    setSelected(prev => ({ ...prev, [key]: !prev[key] }));
  }

  return (
    <div className="sheet-backdrop" style={{ zIndex: 300 }} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sheet" onClick={e => e.stopPropagation()}>
        <div className="sheet-header">
          <h2>{t.fhTitle}</h2>
          <button className="close-btn" onClick={onClose}>×</button>
        </div>
        <div className="sheet-body">

          {/* Running total */}
          <div style={{ marginBottom: 18, padding: '14px 12px', background: 'var(--felt-2)', borderRadius: 12, display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ flex: 1, textAlign: 'center' }}>
              <div style={{ color: 'var(--muted)', fontSize: 11, marginBottom: 4, textTransform: 'uppercase', letterSpacing: '0.08em' }}>{t.fanCount}</div>
              <div style={{ fontSize: 40, fontWeight: 700, lineHeight: 1, color: isLimit ? 'var(--red)' : 'var(--cream)', fontFamily: 'JetBrains Mono, monospace' }}>
                {isLimit ? '爆' : total}
              </div>
              {isLimit && (
                <div style={{ color: 'var(--red)', fontSize: 11, marginTop: 6, fontWeight: 600 }}>{settings.maxFan} {t.fanShort} · {t.limitHandNote.split('·')[0].trim()}</div>
              )}
              {!isLimit && total > 0 && total < settings.minFan && (
                <div style={{ color: 'var(--red)', fontSize: 11, marginTop: 4 }}>{t.minFanWarn}</div>
              )}
              {!isLimit && total >= settings.minFan && total > 0 && (
                <div style={{ color: 'var(--muted)', fontSize: 11, marginTop: 4 }}>{t.minFan} {settings.minFan} · {t.maxFan} {settings.maxFan}</div>
              )}
            </div>
            <button
              onClick={() => setManualMax(m => !m)}
              style={{
                background: manualMax ? 'var(--red)' : 'var(--red-dim)',
                border: '1px solid var(--red)',
                color: 'white',
                borderRadius: 10,
                padding: '10px 14px',
                cursor: 'pointer',
                fontSize: 20,
                fontWeight: 700,
                lineHeight: 1,
                flexShrink: 0,
                opacity: manualMax ? 1 : 0.7,
              }}
            >
              爆
            </button>
          </div>

          {ai?.ready && (
            <div style={{ marginBottom: 18 }}>
              <input ref={fileRef} type="file" accept="image/*" hidden onChange={readPhoto} />
              <button className="btn btn-secondary btn-block" disabled={reading} onClick={() => (ai.token ? fileRef.current.click() : ai.signIn())}>
                📷 {reading ? t.fpReading : photo ? t.fpAgain : t.fpButton}
              </button>
              {!photo && !photoError && <p className="pv-hint" style={{ marginTop: 8 }}>{t.fpHint}</p>}
              {photoError && <p role="alert" style={{ color: 'var(--red)', fontSize: 13, margin: '8px 0 0' }}>{photoError}</p>}
              {photo && (
                <div role="status" className="photo-result">
                  <b>✦ {photo.complete ? t.fpDone : `${t.fpIncomplete} (${photo.tileCount})`}</b>
                  <div className="tile-groups">{photo.groups.map((g, i) => <span key={i}>{g.map(tileName).join(' ')}</span>)}</div>
                  {photo.complete && <div>{t.fpCheck}</div>}
                </div>
              )}
            </div>
          )}

          <div style={{ marginBottom: 18 }}>
            <div className="section-title">{t.flowers} · +{flowerFan(flowers, seat, N).fan + flyFlowers} {t.fanShort}</div>
            <div className="flower-row">
              <span>{t.flSeat}</span>
              {[t.east, t.south, t.west, t.north].slice(0, N).map((label, i) => (
                <button key={i} className={'seat-pick' + (seat === i + 1 ? ' active' : '')} aria-pressed={seat === i + 1} onClick={() => setSeat(i + 1)}>{label} {i + 1}</button>
              ))}
            </div>
            {FLOWER_SETS.map(set => (
              <div key={set.key} className="flower-set">
                {set.tiles.map((x, i) => (
                  <button key={x} className={flowers[x] ? 'active' : ''} aria-pressed={!!flowers[x]} onClick={() => toggleFlower(x)}>{t['fl_' + x]}{set.numbered && <sup>{i + 1}</sup>}</button>
                ))}
              </div>
            ))}
            {N === 3 && (
              <div className="flower-row">
                <span>{t.flFly}</span>
                <button aria-label={t.flFly + ' −'} disabled={flyFlowers === 0} onClick={() => { setManualMax(false); setFlyFlowers(flyFlowers - 1); }}>−</button>
                <b aria-live="polite">{flyFlowers}</b>
                <button aria-label={t.flFly + ' +'} disabled={flyFlowers >= 4} onClick={() => { setManualMax(false); setSelected(prev => ({ ...prev, noFlowers: false })); setFlyFlowers(flyFlowers + 1); }}>+</button>
              </div>
            )}
            <p className="pv-hint" style={{ margin: '8px 0 0' }}>{N === 3 ? t.flHint3 : t.flHint4}</p>
          </div>

          {categories.map(cat => (
            <div key={cat.title} style={{ marginBottom: 18 }}>
              <div className="section-title">{cat.title}</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {cat.items.map(item => {
                  const on = !!selected[item.key];
                  return (
                    <button
                      key={item.key}
                      onClick={() => toggle(item.key)}
                      style={{
                        padding: '6px 12px',
                        borderRadius: 20,
                        border: '1px solid',
                        borderColor: on ? (item.fan === 'limit' ? 'var(--red)' : 'var(--gold)') : 'var(--felt-line)',
                        background: on ? (item.fan === 'limit' ? 'var(--red-dim)' : 'var(--gold)') : 'var(--felt-2)',
                        color: on ? (item.fan === 'limit' ? 'white' : 'var(--felt-1)') : 'var(--cream)',
                        fontSize: 12,
                        fontWeight: on ? 600 : 400,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 5,
                        transition: 'all 0.15s',
                      }}
                    >
                      <span>{item.label}</span>
                      <span style={{
                        fontSize: 10,
                        fontWeight: 700,
                        color: on ? (item.fan === 'limit' ? 'rgba(255,255,255,0.8)' : 'var(--felt-2)') : 'var(--muted)',
                        fontFamily: 'JetBrains Mono, monospace',
                      }}>
                        {item.fan === 'limit' ? t.fhLimit : `+${item.fan}`}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        <div className="sheet-footer">
          {standalone ? (
            <button className="btn btn-primary btn-block" onClick={onClose}>
              {total > 0 ? `${t.fanCounterGotIt} · ${total} ${t.fanShort}` : t.fanCounterGotIt}
            </button>
          ) : (
            <>
              <button className="btn btn-secondary" onClick={onClose}>{t.cancel}</button>
              <button
                className="btn btn-primary btn-block"
                onClick={() => onUse(total, Object.keys(selected).filter(k => selected[k]))}
                disabled={total === 0}
                style={{ opacity: total > 0 ? 1 : 0.5 }}
              >
                {t.fhUse} {total} {t.fanShort}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

Object.assign(window, { FanHelper, getFanCategories, photoToJpeg });
