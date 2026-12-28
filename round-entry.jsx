// Round entry sheet
const { useState: useStateRE, useMemo: useMemoRE } = React;

function migrateBonuses(bonuses, N) {
  const base = Array(N).fill(null).map(() => ({ flowers: 0, flies: 0, openKongs: 0, fedKongFeeders: {}, closedKongs: 0 }));
  if (!bonuses) return base;
  return bonuses.map((b, i) => {
    if (!b) return base[i];
    // Migrate old single-feeder format to per-feeder map
    let fedKongFeeders = b.fedKongFeeders ? { ...b.fedKongFeeders } : {};
    if (Object.keys(fedKongFeeders).length === 0 && b.fedKongFeeder != null && (b.fedKongs || 0) > 0) {
      fedKongFeeders[b.fedKongFeeder] = b.fedKongs;
    }
    return { flowers: b.flowers || 0, flies: b.flies || 0, openKongs: b.openKongs || 0, fedKongFeeders, closedKongs: b.closedKongs || 0 };
  });
}

function RoundEntry({ fanAi, t, settings, players, dealerIdx, initial, onSave, onCancel, simpleMode }) {
  const N = settings.mode;
  const [outcome, setOutcome] = useStateRE(initial?.outcome || 'self');
  const [winnerIdx, setWinnerIdx] = useStateRE(initial?.winnerIdx ?? null);
  const [discarderIdx, setDiscarderIdx] = useStateRE(initial?.discarderIdx ?? null);
  const [fan, setFan] = useStateRE(initial?.fan ?? settings.minFan);
  const [loserFans, setLoserFans] = useStateRE(initial?.loserFans || {});
  const [bonuses, setBonuses] = useStateRE(() => migrateBonuses(initial?.bonuses, N));
  const [penaltyIdx, setPenaltyIdx] = useStateRE(initial?.penaltyIdx ?? null);
  const [penaltyPoints, setPenaltyPoints] = useStateRE(initial?.penaltyPoints ?? 10);
  const [notes, setNotes] = useStateRE(initial?.notes || "");
  const [simplePays, setSimplePays] = useStateRE(initial?.simple?.winnerPays || {});
  const [hand, setHand] = useStateRE(initial?.hand || []);   // for the hand collection, never used for points
  const cupHands = settings.tournament?.hands || [], [cupHand, setCupHand] = useStateRE(initial?.cupHand || null);
  const limitHand = !simpleMode && ['self', 'discard'].includes(outcome) && Number(fan) >= settings.maxFan ? cupHands.find(h => h.key === cupHand) : null;
  const [showFanHelper, setShowFanHelper] = useStateRE(false);
  const [openLoserPicker, setOpenLoserPicker] = useStateRE(null);

  const seatLabels = players.map((_, i) => [t.east, t.south, t.west, t.north][MJ.seatWind(i, dealerIdx, N)]);
  const [nextDealerIdx, setNextDealerIdx] = useStateRE(initial?.nextDealerIdx ?? null);   // 3-player draw: who drew the last tile

  function bonusStep(i, key, delta) {
    const next = bonuses.map(b => ({ ...b }));
    next[i][key] = Math.max(0, (next[i][key] || 0) + delta);
    setBonuses(next);
  }
  function setBonusField(i, key, value) {
    const next = bonuses.map(b => ({ ...b }));
    next[i][key] = value;
    setBonuses(next);
  }
  function fedKongFeederStep(playerIdx, feederIdx, delta) {
    const next = bonuses.map(b => ({ ...b, fedKongFeeders: { ...(b.fedKongFeeders || {}) } }));
    const current = next[playerIdx].fedKongFeeders[feederIdx] || 0;
    const nv = Math.max(0, current + delta);
    if (nv === 0) delete next[playerIdx].fedKongFeeders[feederIdx];
    else next[playerIdx].fedKongFeeders[feederIdx] = nv;
    setBonuses(next);
  }
  function getFedKongsTotal(i) {
    return Object.values(bonuses[i]?.fedKongFeeders || {}).reduce((a, c) => a + c, 0);
  }

  const previewDeltas = useMemoRE(() => {
    const round = {
      outcome, winnerIdx, discarderIdx, fan: Number(fan),
      loserFans, bonuses,
      penaltyIdx, penaltyPoints: Number(penaltyPoints),
      simpleMode, simple: { winnerPays: simplePays }, limitPoints: limitHand?.points,
    };
    return MJ.computeDeltas(round, settings, dealerIdx);
  }, [outcome, winnerIdx, discarderIdx, fan, loserFans, bonuses, penaltyIdx, penaltyPoints, simpleMode, simplePays, settings, dealerIdx, limitHand]);

  const canSave = (() => {
    if (outcome === 'draw') return true;
    if (outcome === 'penalty') return penaltyIdx != null;
    if (winnerIdx == null) return false;
    if (outcome === 'discard' && discarderIdx == null) return false;
    return true;
  })();

  function save() {
    onSave({
      outcome,
      winnerIdx: outcome === 'draw' || outcome === 'penalty' ? null : winnerIdx,
      discarderIdx: outcome === 'discard' ? discarderIdx : null,
      fan: Number(fan),
      loserFans,
      bonuses: bonuses.map(b => ({
        ...b,
        fedKongs: Object.values(b.fedKongFeeders || {}).reduce((a, c) => a + c, 0),
      })),
      penaltyIdx: outcome === 'penalty' ? penaltyIdx : null,
      penaltyPoints: Number(penaltyPoints),
      ...(outcome === 'draw' && N === 3 ? { nextDealerIdx } : {}),
      hand: outcome === 'self' || outcome === 'discard' ? hand : [],
      simpleMode,
      simple: simpleMode ? { winnerPays: simplePays } : null,
      notes,
      ...(limitHand ? { cupHand: limitHand.key, cupHandName: limitHand.name, limitPoints: limitHand.points } : {}),
    });
  }

  return (
    <div className="sheet-backdrop" onClick={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
      <div className="sheet" onClick={e => e.stopPropagation()}>
        <div className="sheet-header">
          <h2>{t.recordRound}</h2>
          <button className="close-btn" onClick={onCancel}>×</button>
        </div>
        <div className="sheet-body">
          {/* Outcome */}
          <div className="section-title">{t.outcome}</div>
          <div className="outcome-grid" style={{ marginBottom: 18 }}>
            {[
              { k: 'self', label: t.selfDraw },
              { k: 'discard', label: t.discard },
              { k: 'draw', label: t.drawHand },
              { k: 'penalty', label: t.penalty },
            ].map(o => (
              <button key={o.k} className={"outcome-btn " + (outcome === o.k ? "active" : "")} onClick={() => setOutcome(o.k)}>
                {o.label}
              </button>
            ))}
          </div>

          {outcome === 'draw' && N === 3 && (
            <div style={{ marginBottom: 18 }}>
              <div className="section-title">{t.reLastDraw}</div>
              <div className={"player-pick n" + N}>
                {players.map((p, i) => (
                  <button key={i} className={nextDealerIdx === i ? "active" : ""} aria-pressed={nextDealerIdx === i} onClick={() => setNextDealerIdx(nextDealerIdx === i ? null : i)}>
                    <span className="seat-mini">{seatLabels[i]}{i === dealerIdx ? " · " + t.dealer : ""}</span>
                    <span>{p}</span>
                  </button>
                ))}
              </div>
              <p className="pv-hint" style={{ margin: '8px 0 0' }}>{t.reLastDrawHint}</p>
            </div>
          )}

          {/* Winner */}
          {(outcome === 'self' || outcome === 'discard') && (
            <div style={{ marginBottom: 18 }}>
              <div className="section-title">{t.winner}</div>
              <div className={"player-pick n" + N}>
                {players.map((p, i) => (
                  <button
                    key={i}
                    className={winnerIdx === i ? "active" : ""}
                    onClick={() => setWinnerIdx(i)}
                  >
                    <span className="seat-mini">{seatLabels[i]}{i === dealerIdx ? " · " + t.dealer : ""}</span>
                    <span>{p}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Discarder */}
          {outcome === 'discard' && (
            <div style={{ marginBottom: 18 }}>
              <div className="section-title">{t.discarder}</div>
              <div className={"player-pick n" + N}>
                {players.map((p, i) => (
                  <button
                    key={i}
                    disabled={i === winnerIdx}
                    className={(discarderIdx === i ? "active " : "") + (i === winnerIdx ? "disabled" : "")}
                    onClick={() => i !== winnerIdx && setDiscarderIdx(i)}
                  >
                    <span className="seat-mini">{seatLabels[i]}</span>
                    <span>{p}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Fan / simple winner pays */}
          {(outcome === 'self' || outcome === 'discard') && !simpleMode && (
            <div style={{ marginBottom: 18 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <div className="section-title" style={{ margin: 0 }}>{t.fanCount}</div>
                <button
                  onClick={() => setShowFanHelper(true)}
                  style={{ fontSize: 11, color: 'var(--gold)', background: 'transparent', border: '1px solid var(--gold)', borderRadius: 12, padding: '3px 10px', cursor: 'pointer' }}
                >
                  {t.fhTitle} ↗
                </button>
              </div>
              <div className="fan-btn-grid">
                {Array.from({ length: settings.maxFan - settings.minFan }, (_, i) => i + settings.minFan).map(v => (
                  <button
                    key={v}
                    className={"fan-btn " + (Number(fan) === v ? "active" : "")}
                    onClick={() => setFan(v)}
                  >
                    {v}
                  </button>
                ))}
                <button
                  className={"fan-btn fan-btn-bao " + (Number(fan) >= settings.maxFan ? "active" : "")}
                  onClick={() => setFan(settings.maxFan)}
                >
                  爆
                </button>
              </div>
              {Number(fan) > 0 && Number(fan) < settings.minFan && <span className="fan-warn">{t.minFanWarn}</span>}
              {settings.pairwiseLoser && (
                <div style={{ marginTop: 12 }}>
                  <div className="hint" style={{ color: 'var(--muted)', fontSize: 11, marginBottom: 6 }}>
                    {t.pairwiseLoserHint}
                  </div>
                  {Number(fan) >= settings.maxFan ? (
                    <div className="hint" style={{ color: 'var(--gold)', fontSize: 11, fontStyle: 'italic' }}>
                      {t.limitHandNote}
                    </div>
                  ) : (
                    players.map((p, i) => {
                      if (i === winnerIdx) return null;
                      const lf = loserFans[i] || 0;
                      const tooLow = lf > 0 && lf < settings.minFan;
                      const isOpen = openLoserPicker === i;
                      return (
                        <div key={i} style={{ marginBottom: 6 }}>
                          <div
                            className="field-row loser-fan-row"
                            onClick={() => setOpenLoserPicker(isOpen ? null : i)}
                            style={{ cursor: 'pointer', userSelect: 'none' }}
                          >
                            <div className="label">
                              {p} <span style={{ color: 'var(--muted)', fontSize: 11 }}>({seatLabels[i]})</span>
                              {tooLow && <span style={{ color: 'var(--red)', fontSize: 10, marginLeft: 6 }}>· {t.minFanWarn}</span>}
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <span style={{
                                fontFamily: 'var(--mono)', fontWeight: 700, fontSize: 16,
                                color: lf >= settings.maxFan ? 'var(--red)' : lf > 0 ? 'var(--gold)' : 'var(--muted)',
                                minWidth: 28, textAlign: 'center',
                              }}>
                                {lf >= settings.maxFan ? '爆' : lf > 0 ? lf : '—'}
                              </span>
                              <span style={{ color: 'var(--muted)', fontSize: 12 }}>{isOpen ? '▴' : '▾'}</span>
                            </div>
                          </div>
                          {isOpen && (
                            <div className="fan-btn-grid" style={{ marginTop: 6, marginBottom: 2 }}>
                              <button
                                className={"fan-btn " + (lf === 0 ? "active" : "")}
                                style={{ color: lf === 0 ? 'var(--gold)' : 'var(--muted)', fontSize: 13 }}
                                onClick={() => { setLoserFans({ ...loserFans, [i]: 0 }); setOpenLoserPicker(null); }}
                              >—</button>
                              {Array.from({ length: settings.maxFan - settings.minFan }, (_, k) => k + settings.minFan).map(v => (
                                <button
                                  key={v}
                                  className={"fan-btn " + (lf === v ? "active" : "")}
                                  onClick={() => { setLoserFans({ ...loserFans, [i]: v }); setOpenLoserPicker(null); }}
                                >{v}</button>
                              ))}
                              <button
                                className={"fan-btn fan-btn-bao " + (lf >= settings.maxFan ? "active" : "")}
                                onClick={() => { setLoserFans({ ...loserFans, [i]: settings.maxFan }); setOpenLoserPicker(null); }}
                              >爆</button>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          )}

          {cupHands.length > 0 && !simpleMode && ['self', 'discard'].includes(outcome) && Number(fan) >= settings.maxFan && <CupHandPicker t={t} hands={cupHands} value={cupHand} onPick={h => { setCupHand(h?.key || null); if (h && HAND_ART[h.key]) setHand([h.key]); }} />}

          {/* Simple-mode: winner pays direct */}
          {(outcome === 'self' || outcome === 'discard') && simpleMode && winnerIdx != null && (
            <div style={{ marginBottom: 18 }}>
              <div className="section-title">{t.pointsLabel} ({t.winner})</div>
              {players.map((p, i) => i === winnerIdx ? null : (
                <div key={i} className="field-row">
                  <div className="label">{p} <span style={{ color: 'var(--muted)', fontSize: 11 }}>({seatLabels[i]})</span></div>
                  <input
                    className="num-input"
                    type="number"
                    value={simplePays[i] ?? 0}
                    onChange={e => setSimplePays({ ...simplePays, [i]: Number(e.target.value) })}
                  />
                </div>
              ))}
            </div>
          )}

          {/* Penalty */}
          {outcome === 'penalty' && (
            <div style={{ marginBottom: 18 }}>
              <div className="section-title">{t.penaltyOn}</div>
              <div className={"player-pick n" + N} style={{ marginBottom: 12 }}>
                {players.map((p, i) => (
                  <button key={i} className={penaltyIdx === i ? "active" : ""} onClick={() => setPenaltyIdx(i)}>
                    <span className="seat-mini">{seatLabels[i]}</span>
                    <span>{p}</span>
                  </button>
                ))}
              </div>
              <div className="field-row">
                <div className="label">{t.pointsLabel}</div>
                <input className="num-input" type="number" value={penaltyPoints} onChange={e => setPenaltyPoints(e.target.value)} />
              </div>
            </div>
          )}

          {(outcome === 'self' || outcome === 'discard') && winnerIdx != null && <HandPicker t={t} mode={N} hand={hand} setHand={setHand} />}
          {/* Bonuses (also on draw — flies, kongs etc are in-game value) */}
          {outcome !== 'penalty' && (
            <div style={{ marginBottom: 18 }}>
              <div className="section-title">{t.bonuses}</div>
              <table className="bonus-table">
                <thead>
                  <tr>
                    <th></th>
                    <th>{t.flowers}</th>
                    {N === 3 && <th>{t.flies}</th>}
                    <th>{t.openKongs}</th>
                    <th>{t.closedKongs}</th>
                  </tr>
                </thead>
                <tbody>
                  {players.map((p, i) => (
                    <React.Fragment key={i}>
                      <tr>
                        <td>{p}</td>
                        {['flowers', N === 3 ? 'flies' : null, 'openKongs', 'closedKongs'].filter(Boolean).map(k => (
                          <td key={k}>
                            <div className="bonus-stepper">
                              <button onClick={() => bonusStep(i, k, -1)}>−</button>
                              <span className="v">{bonuses[i]?.[k] || 0}</span>
                              <button onClick={() => bonusStep(i, k, +1)}>+</button>
                            </div>
                          </td>
                        ))}
                      </tr>
                      {/* Per-feeder fed kong steppers */}
                      <tr>
                        <td colSpan={N === 3 ? 5 : 4} style={{ paddingTop: 0, paddingBottom: 8 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', paddingTop: 2 }}>
                            <span style={{ color: 'var(--muted)', fontSize: 11, whiteSpace: 'nowrap' }}>↳ {t.fedKongsHint2}:</span>
                            {players.map((pp, j) => j === i ? null : (
                              <div key={j} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                                <span style={{ fontSize: 11, color: 'var(--cream-dim)', maxWidth: 60, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{pp}</span>
                                <div className="bonus-stepper">
                                  <button onClick={() => fedKongFeederStep(i, j, -1)}>−</button>
                                  <span className="v">{bonuses[i]?.fedKongFeeders?.[j] || 0}</span>
                                  <button onClick={() => fedKongFeederStep(i, j, +1)}>+</button>
                                </div>
                              </div>
                            ))}
                          </div>
                        </td>
                      </tr>
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Notes */}
          <div className="field" style={{ marginBottom: 0 }}>
            <label>{t.notes}</label>
            <input type="text" placeholder={t.notesPh} value={notes} onChange={e => setNotes(e.target.value)} />
          </div>

          {/* Preview */}
          <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--felt-line)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
              <span className="section-title" style={{ margin: 0 }}>{t.delta}</span>
              {(outcome === 'self' || outcome === 'discard') && !simpleMode && Number(fan) >= settings.maxFan && (
                <span style={{ background: 'var(--red-dim)', color: 'white', fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 999, letterSpacing: '0.06em' }}>
                  {t.limitHandNote.split('·')[0].trim()} ×2
                </span>
              )}
            </div>
            <div className="round-card-deltas">
              {players.map((p, i) => {
                const v = previewDeltas[i];
                const cls = v > 0 ? 'delta-pos' : v < 0 ? 'delta-neg' : 'delta-zero';
                return (
                  <span key={i} className="delta-chip">
                    <span className="name">{p}</span>
                    <span className={cls}>{v > 0 ? '+' : ''}{v}</span>
                  </span>
                );
              })}
            </div>
          </div>
        </div>
        <div className="sheet-footer">
          <button className="btn btn-secondary" onClick={onCancel}>{t.cancel}</button>
          <button className="btn btn-primary btn-block" onClick={save} disabled={!canSave} style={{ opacity: canSave ? 1 : 0.5 }}>
            {t.save}
          </button>
        </div>
      </div>

      {showFanHelper && (
        <FanHelper
          ai={fanAi}
          seat={winnerIdx != null ? MJ.seatWind(winnerIdx, dealerIdx, N) + 1 : 1}
          t={t}
          settings={settings}
          onUse={(f, keys) => { setFan(f); if (keys.length) setHand(keys); setShowFanHelper(false); }}
          onClose={() => setShowFanHelper(false)}
        />
      )}
    </div>
  );
}

window.RoundEntry = RoundEntry;
