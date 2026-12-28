// Clubs (belt, ranking, monthly goals, teams), tournaments, looks, revenge matches and handicap
const { useState: useStateCO, useEffect: useEffectCO } = React;
const put = (text, values) => text.replace(/\{(\w+)\}/g, (all, k) => values[k] ?? all);
const sign = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v);
const shade = v => (v > 0 ? 'var(--green-pos)' : v < 0 ? 'var(--red)' : 'var(--muted)');
const dateOf = d => new Date(d).toLocaleDateString(mjLocale(), { year: 'numeric', month: 'short', day: 'numeric' });
const zone = () => encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kuala_Lumpur');
const startWith = preset => window.dispatchEvent(new CustomEvent('mj-setup', { detail: preset }));
const Alert = ({ children }) => (children ? <p role="alert" style={{ color: 'var(--red)', fontSize: 13 }}>{children}</p> : null);

// ---------- Entry tiles ----------
function PlayTogether({ t, authToken, friends }) {
  const [open, setOpen] = useStateCO(null);
  const View = { clubs: Clubs, tour: Tournaments, look: LookEditor }[open];
  return (
    <div>
      <div className="section-title">{t.plTogether}</div>
      <div className="memory-grid three" style={{ marginTop: 0 }}>
        {[['clubs', '🏯', t.clubs], ['tour', '🏆', t.tour], ['look', '🦁', t.myLook]].map(([k, icon, label]) => <button key={k} onClick={() => setOpen(k)}><span aria-hidden="true">{icon}</span>{label}</button>)}
      </div>
      {open && <Sheet t={t} title={{ clubs: t.clubs, tour: t.tour, look: t.myLook }[open]} onClose={() => setOpen(null)}><View t={t} authToken={authToken} friends={friends} /></Sheet>}
    </div>
  );
}

// ---------- Clubs ----------
const ICONS = ['🀄', '🐉', '🐯', '🦁', '🔥', '🍜', '🍻', '🌙'];
function Clubs({ t, authToken, friends }) {
  const [groups, setGroups] = useStateCO(null);
  const [open, setOpen] = useStateCO(null);
  const [name, setName] = useStateCO(''), [icon, setIcon] = useStateCO(ICONS[0]), [code, setCode] = useStateCO('');
  const [error, setError] = useStateCO(''), [busy, setBusy] = useStateCO(false);
  const load = () => mjApi('/groups', { token: authToken }).then(r => setGroups(r.groups)).catch(e => setError(e.message));
  useEffectCO(() => { load(); }, []);
  async function go(path, body) {
    setBusy(true); setError('');
    try { const r = await mjApi(path, { token: authToken, method: 'POST', body }); setName(''); setCode(''); await load(); setOpen(r.id); } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  if (open) return <Club t={t} authToken={authToken} friends={friends} id={open} onBack={() => { setOpen(null); load(); }} />;
  return (
    <div>
      <Alert>{error}</Alert>
      {!groups && !error && <Skeleton rows={2} />}
      {groups?.length === 0 && <p className="pv-hint">{t.clNone}</p>}
      {groups?.map(g => <button key={g.id} className="pv-row club-row" onClick={() => setOpen(g.id)}><span aria-hidden="true">{g.icon}</span><div style={{ flex: 1 }}><div className="pv-name">{g.name}</div><div className="pv-sub">{put(t.clMembers, { n: g.members })}</div></div>›</button>)}
      <form className="pv-card" onSubmit={e => { e.preventDefault(); go('/groups', { name, icon }); }}>
        <div className="section-title">{t.clNew}</div>
        <div className="icon-pick" role="radiogroup" aria-label={t.clNew}>{ICONS.map(i => <button type="button" key={i} role="radio" aria-checked={i === icon} onClick={() => setIcon(i)}>{i}</button>)}</div>
        <div className="place-row"><input type="text" aria-label={t.clName} placeholder={t.clName} maxLength={20} value={name} onChange={e => setName(e.target.value)} /><button className="btn btn-primary" disabled={busy || !name.trim()}>{t.clCreate}</button></div>
      </form>
      <form className="pv-card" onSubmit={e => { e.preventDefault(); go('/groups/join', { code }); }}>
        <div className="section-title">{t.clJoin}</div>
        <div className="place-row"><input type="text" aria-label={t.clCode} placeholder={t.clCode} maxLength={8} autoCapitalize="characters" value={code} onChange={e => setCode(e.target.value.toUpperCase())} /><button className="btn btn-primary" disabled={busy || code.length !== 8}>{t.clJoin}</button></div>
      </form>
      <p className="pv-hint">{t.clCounts}</p>
    </div>
  );
}

function Club({ t, authToken, friends, id, onBack }) {
  const thisYear = new Date().getFullYear();
  const [d, setD] = useStateCO(null), [tab, setTab] = useStateCO('belt'), [year, setYear] = useStateCO(thisYear);
  const [error, setError] = useStateCO(''), [ask, setAsk] = useStateCO(null), [busy, setBusy] = useStateCO(false);
  const load = async () => { try { setD(await mjApi(`/groups/${id}?tz=${zone()}&season=${year}`, { token: authToken })); setError(''); } catch (e) { setError(e.message); } };
  useEffectCO(() => { load(); }, [id, year]);
  async function act(method, path, body, after = load) { setBusy(true); try { await mjApi(`/groups/${id}${path}`, { token: authToken, method, body }); await after(); } catch (e) { setError(e.message); } finally { setBusy(false); setAsk(null); } }
  if (!d) return error ? <LoadError t={t} message={error} onRetry={load} /> : <Skeleton rows={5} />;
  const { group, board, members } = d, person = uid => members.find(m => m.userId === uid), nameOf = uid => person(uid)?.name || '—';
  const worn = uid => d.titles.filter(x => x.userId === uid && x.votes >= 2).sort((a, b) => b.votes - a.votes)[0]?.text;
  const Reward = ({ kind }) => { const r = d.rewards.find(x => x.kind === kind); return r ? <button className="btn btn-primary btn-block" disabled={busy || r.taken} onClick={() => act('POST', '/claim', { kind, tz: decodeURIComponent(zone()) })}>{r.taken ? `✓ ${t.rwTaken}` : `🎁 ${put(t.rwTake, { n: r.points })}`}</button> : null; };
  const holder = board.belt.holder, c = board.challenge, boss = board.boss;
  return (
    <div>
      <button className="pv-link" style={{ paddingLeft: 0 }} onClick={onBack}>← {t.back}</button>
      <h3 className="club-name"><span aria-hidden="true">{group.icon}</span> {group.name}</h3>
      <div className="chips">{['belt', 'rank', 'month', 'team', 'people'].map(k => <button key={k} className={tab === k ? 'active' : ''} aria-pressed={tab === k} onClick={() => setTab(k)}>{t['cs_' + k]}</button>)}</div>
      <Alert>{error}</Alert>

      {tab === 'belt' && <>
        <div className="belt">
          <svg viewBox="0 0 300 110" aria-hidden="true"><path d="M0 36H92V74H0ZM208 36H300V74H208Z" fill="#6d1713"/><path d="M0 41H92M0 69H92M208 41H300M208 69H300" stroke="#ffd766" strokeWidth="2" strokeDasharray="6 4"/><path d="M80 24H112V86H80ZM188 24H220V86H188Z" fill="#c98f1c"/><circle cx="150" cy="55" r="52" fill="#a8720f"/><circle cx="150" cy="53" r="50" fill="#ffc93c"/><circle cx="150" cy="53" r="41" fill="#8f1813" stroke="#a8720f" strokeWidth="2"/><text x="150" y="70" textAnchor="middle" fontSize="46" fontWeight="700" fontFamily="var(--serif)" fill="#ffd766">擂</text></svg>
          {holder ? <><small>{t.beHolder}</small><b>{nameOf(holder.userId)}</b>{worn(holder.userId) && <em>{worn(holder.userId)}</em>}<span>{put(t.beSince, { d: dateOf(holder.from), n: holder.defences })}</span></> : <span>{t.beEmpty}</span>}
        </div>
        <p className="pv-hint">{t.beRule}</p>
        {board.belt.history.length > 1 && <div className="section-title">{t.beHistory}</div>}
        {board.belt.history.slice(1).map((h, i) => <div key={i} className="pv-row"><div style={{ minWidth: 0 }}><div className="pv-name">{nameOf(h.userId)}</div><div className="pv-sub">{dateOf(h.from)} – {dateOf(h.to)}{h.beat ? ` · ${put(t.beBeat, { name: nameOf(h.beat) })}` : ''}</div></div><span className="pv-sub">{put(t.beDef, { n: h.defences })}</span></div>)}
        {board.belt.longest?.defences > 0 && <p className="pv-hint">{put(t.beLong, { name: nameOf(board.belt.longest.userId), n: board.belt.longest.defences })}</p>}
      </>}

      {tab === 'rank' && <>
        <div className="chips">{[thisYear, thisYear - 1].map(y => <button key={y} className={y === year ? 'active' : ''} aria-pressed={y === year} onClick={() => setYear(y)}>{y}</button>)}</div>
        {board.table.map((r, i) => <div key={r.userId} className={'pv-row rank-row' + (i === 0 && r.games ? ' first' : '')}><span className="rank-medal">{r.games ? ['🥇', '🥈', '🥉'][i] || i + 1 : '–'}</span><div style={{ flex: 1, minWidth: 0 }}><div className="pv-name">{nameOf(r.userId)}{worn(r.userId) && <em className="worn">{worn(r.userId)}</em>}</div><div className="pv-sub">{r.games} {t.statsGamesSuffix} · {t.statsWinRate} {r.winRate}% · {t.meFirst} {r.firsts}</div></div><b style={{ font: '700 18px var(--mono)', color: shade(r.points) }}>{sign(r.points)}</b></div>)}
        <p className="pv-hint">{t.clCounts}</p>
      </>}

      {tab === 'month' && <>
        <div className="season">
          <div className="season-top"><span aria-hidden="true">🎯</span><div style={{ flex: 1 }}><b>{t.chTitle}</b><div className="pv-sub">{put(t['ch_' + c.key], { n: c.goal })}</div></div></div>
          <div className="season-bar"><i style={{ width: Math.min(100, c.value / c.goal * 100) + '%' }} /></div>
          <div className="season-note"><span>{c.done ? t.chDone : put(t.chLeft, { n: c.goal - c.value })}</span><span>{c.value}/{c.goal}</span></div>
          {c.people.length > 0 && <p className="pv-sub" style={{ margin: '8px 0' }}>{c.people.map(p => `${nameOf(p.userId)} ${p.value}`).join(' · ')}</p>}
          <Reward kind="challenge" />
        </div>
        <div className="season boss">
          <div className="season-top"><span aria-hidden="true">👹</span><div style={{ flex: 1 }}><b>{t.boTitle}{boss ? ` · ${nameOf(boss.userId)}` : ''}</b><div className="pv-sub">{boss ? put(t.boPoints, { n: boss.points }) : t.boNone}</div></div></div>
          {boss && <p style={{ margin: '10px 0', fontSize: 14 }}>{boss.beaten.length ? put(t.boBeaten, { names: boss.beaten.map(nameOf).join('、') }) : t.boSafe}</p>}
          <Reward kind="boss" />
          <p className="pv-hint" style={{ margin: '8px 0 0' }}>{t.boHow}</p>
        </div>
      </>}

      {tab === 'team' && <>
        <Reward kind="team" />
        <div className="rival-pair" style={{ marginTop: 10 }}>{board.teams.map(s => (
          <div key={s.team} className="rival"><span aria-hidden="true">{['🐲', '🐯'][s.team]}</span><b>{t['tm' + s.team]}</b><em style={{ color: 'var(--gold)' }}>{s.score}</em>
            {s.members.map(uid => <div key={uid} className="team-member">{nameOf(uid)}{group.owner && <button className="pv-link" disabled={busy} onClick={() => act('PATCH', '', { team: { userId: uid, side: 1 - s.team } })}>{t.tmMove}</button>}</div>)}
          </div>
        ))}</div>
        <p className="pv-hint" style={{ marginTop: 12 }}>{t.tmHow}</p>
      </>}

      {tab === 'people' && <>
        <div className="pv-card" style={{ textAlign: 'center' }}><div className="club-code">{group.code}</div><p className="pv-hint" style={{ margin: 0 }}>{t.pmShare}</p></div>
        {members.map(m => <MemberRow key={m.userId} t={t} m={m} worn={worn(m.userId)} group={group} titles={d.titles.filter(x => x.userId === m.userId)} busy={busy} act={act} onRemove={() => setAsk({ msg: `${t.pmRemove}: ${m.name}?`, yes: t.pmRemove, go: () => act('DELETE', `/members/${m.userId}`) })} />)}
        <p className="pv-hint">{t.ttHow}</p>
        {friends?.friends.some(f => !person(f.userId)) && <><div className="section-title">{t.pmAdd}</div><div className="chips">{friends.friends.filter(f => !person(f.userId)).map(f => <button key={f.userId} disabled={busy} onClick={() => act('POST', '/members', { userId: f.userId })}>+ {f.name}</button>)}</div></>}
        <div className="pv-actions">
          <button className="btn btn-secondary" onClick={() => setAsk({ msg: t.pmLeaveAsk, yes: t.pmLeave, go: () => act('DELETE', `/members/${group.me}`, undefined, onBack) })}>{t.pmLeave}</button>
          {group.owner && <button className="btn btn-danger" onClick={() => setAsk({ msg: t.pmCloseAsk, yes: t.pmClose, go: () => act('DELETE', '', undefined, onBack) })}>{t.pmClose}</button>}
        </div>
      </>}
      {ask && <ConfirmBox t={t} danger msg={ask.msg} yes={ask.yes} onYes={ask.go} onClose={() => setAsk(null)} />}
    </div>
  );
}
function MemberRow({ t, m, worn, group, titles, busy, act, onRemove }) {
  const [open, setOpen] = useStateCO(false), [text, setText] = useStateCO('');
  return (
    <div className="pv-row" style={{ display: 'block' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <div className="pv-name" style={{ flex: 1 }}>{m.name}{m.owner && <span className="pv-sub"> · {t.pmOwner}</span>}{worn && <em className="worn">{worn}</em>}</div>
        <button className="pv-link" aria-expanded={open} onClick={() => setOpen(!open)}>{t.ttAdd}</button>
        {group.owner && m.userId !== group.me && <button className="pv-link" onClick={onRemove}>{t.pmRemove}</button>}
      </div>
      {open && <div style={{ marginTop: 8 }}>
        {titles.length > 0 && <div className="chips" style={{ marginBottom: 8 }}>{titles.map(x => <span key={x.id} className="title-vote"><button className={x.voted ? 'active' : ''} aria-pressed={x.voted} disabled={busy} onClick={() => act('POST', `/titles/${x.id}/vote`)}>👍 {x.votes} {x.text}</button>{x.canDelete && <button aria-label={`${t.delete} ${x.text}`} disabled={busy} onClick={() => act('DELETE', `/titles/${x.id}`)}>×</button>}</span>)}</div>}
        <form className="place-row" onSubmit={e => { e.preventDefault(); act('POST', '/titles', { userId: m.userId, text }); setText(''); }}><input type="text" aria-label={t.ttAdd} placeholder={t.ttPh} maxLength={10} value={text} onChange={e => setText(e.target.value)} /><button className="btn btn-secondary" disabled={busy || !text.trim()}>{t.toAdd}</button></form>
      </div>}
    </div>
  );
}

// ---------- Tournament night ----------
function Tournaments({ t, authToken, friends, first = 'night' }) {
  const [kind, setKind] = useStateCO(first);
  const [rows, setRows] = useStateCO(null), [open, setOpen] = useStateCO(null), [error, setError] = useStateCO('');
  const load = () => mjApi('/tournaments', { token: authToken }).then(r => setRows(r.tournaments)).catch(e => setError(e.message));
  useEffectCO(() => { load(); }, []);
  if (kind === 'cup' && open) return open === 'new' ? <CupForm t={t} authToken={authToken} onBack={() => setOpen(null)} onDone={c => setOpen(c.id)} /> : <Cup t={t} authToken={authToken} friends={friends} id={open} onBack={() => setOpen(null)} />;
  if (open === 'new') return <NewTournament t={t} authToken={authToken} friends={friends} onBack={() => setOpen(null)} onDone={id => { setOpen(id); load(); }} />;
  if (open) return <Tournament t={t} authToken={authToken} id={open} onBack={() => { setOpen(null); load(); }} />;
  return (
    <div>
      <div className="chips">{['night', 'cup'].map(k => <button key={k} className={kind === k ? 'active' : ''} aria-pressed={kind === k} onClick={() => setKind(k)}>{t['cuK_' + k]}</button>)}</div>
      {kind === 'cup' ? <Cups t={t} authToken={authToken} friends={friends} onOpen={setOpen} /> : <>
      <Alert>{error}</Alert>
      <p className="pv-hint">{t.toHow}</p>
      <button className="btn btn-primary btn-block btn-lg" onClick={() => setOpen('new')}>{t.toNew}</button>
      <div style={{ height: 14 }} />
      {!rows && !error && <Skeleton rows={2} />}
      {rows?.map(r => <button key={r.id} className="pv-row club-row" onClick={() => setOpen(r.id)}><span aria-hidden="true">{r.done ? '🏆' : '🀄'}</span><div style={{ flex: 1, minWidth: 0 }}><div className="pv-name">{r.name}</div><div className="pv-sub">{dateOf(r.createdAt)} · {put(t.clMembers, { n: r.players })}{r.winner ? ` · ${put(t.toChampion, { name: r.winner })}` : ''}</div></div>›</button>)}
      </>}
    </div>
  );
}
function NewTournament({ t, authToken, friends, onBack, onDone }) {
  const [name, setName] = useStateCO(''), [players, setPlayers] = useStateCO([]), [guest, setGuest] = useStateCO('');
  const [sittings, setSittings] = useStateCO(3), [prefer, setPrefer] = useStateCO(3), [error, setError] = useStateCO(''), [busy, setBusy] = useStateCO(false);
  const people = friends ? [{ userId: friends.me.userId, name: friends.me.seatName }, ...friends.friends.map(f => ({ userId: f.userId, name: f.seatName }))] : [];
  const has = p => players.some(x => x.userId && x.userId === p.userId);
  const add = p => players.length < 12 && setPlayers([...players, p]);
  async function start() {
    setBusy(true); setError('');
    try { onDone((await mjApi('/tournaments', { token: authToken, method: 'POST', body: { name: name.trim() || t.toNamePh, players, sittings, prefer } })).tournament.id); } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  return (
    <div>
      <button className="pv-link" style={{ paddingLeft: 0 }} onClick={onBack}>← {t.back}</button>
      <div className="section-title">{t.toName}</div>
      <input type="text" className="pv-select" aria-label={t.toName} placeholder={t.toNamePh} maxLength={30} value={name} onChange={e => setName(e.target.value)} />
      <div className="section-title">{put(t.toPlayers, { n: players.length })}</div>
      <div className="chips">
        {people.map(p => <button key={p.userId} className={has(p) ? 'active' : ''} aria-pressed={has(p)} onClick={() => (has(p) ? setPlayers(players.filter(x => x.userId !== p.userId)) : add(p))}>{p.name}</button>)}
        {players.filter(p => !p.userId).map(p => <button key={p.name} className="active" onClick={() => setPlayers(players.filter(x => x !== p))}>{p.name} ×</button>)}
      </div>
      <form className="place-row" onSubmit={e => { e.preventDefault(); if (guest.trim()) { add({ name: guest.trim(), userId: null }); setGuest(''); } }}><input type="text" aria-label={t.toGuest} placeholder={t.toGuest} maxLength={20} value={guest} onChange={e => setGuest(e.target.value)} /><button className="btn btn-secondary" disabled={!guest.trim() || players.length >= 12}>{t.toAdd}</button></form>
      <div className="section-title" style={{ marginTop: 18 }}>{t.toSit}</div>
      <div className="chips">{[1, 2, 3, 4, 5, 6].map(n => <button key={n} className={n === sittings ? 'active' : ''} aria-pressed={n === sittings} onClick={() => setSittings(n)}>{n}</button>)}</div>
      <div className="section-title">{t.toPrefer}</div>
      <div className="chips">{[3, 4].map(n => <button key={n} className={n === prefer ? 'active' : ''} aria-pressed={n === prefer} onClick={() => setPrefer(n)}>{t['to' + n]}</button>)}</div>
      <Alert>{error}</Alert>
      <button className="btn btn-primary btn-block btn-lg" disabled={busy || players.length < 6} onClick={start}>{players.length < 6 ? put(t.toNeed, { n: 6 - players.length }) : t.toStart}</button>
    </div>
  );
}
function Tournament({ t, authToken, id, onBack }) {
  const [x, setX] = useStateCO(null), [error, setError] = useStateCO(''), [edit, setEdit] = useStateCO(null), [ask, setAsk] = useStateCO(false);
  const load = () => mjApi('/tournaments/' + id, { token: authToken }).then(r => { setX(r.tournament); setError(''); }).catch(e => setError(e.message));
  useEffectCO(() => { load(); }, [id]);
  async function save() {
    try { const r = await mjApi(`/tournaments/${id}/result`, { token: authToken, method: 'PUT', body: { sitting: edit.s, table: edit.t, scores: edit.scores.map(v => Math.round(Number(v)) || 0) } }); setX(r.tournament); setEdit(null); setError(''); } catch (e) { setError(e.message); }
  }
  if (!x) return error ? <LoadError t={t} message={error} onRetry={load} /> : <Skeleton rows={5} />;
  const current = x.sittings.findIndex(s => s.some(c => !c.scores));
  return (
    <div>
      <button className="pv-link" style={{ paddingLeft: 0 }} onClick={onBack}>← {t.back}</button>
      <h3 className="club-name">🏆 {x.name}</h3>
      {x.done && <div className="season" style={{ textAlign: 'center' }}><b style={{ font: '700 24px var(--serif)', color: 'var(--gold)' }}>🎉 {put(t.toChampion, { name: x.standings[0].name })}</b></div>}
      <div className="section-title" style={{ marginTop: 14 }}>{t.toStand}</div>
      <table className="history-table tour-stand"><thead><tr><th>#</th><th>{t.players}</th><th>{t.toScore}</th><th>{t.pointsLabel}</th></tr></thead><tbody>{x.standings.map((r, i) => <tr key={r.i}><td>{i + 1}</td><td>{r.name}</td><td><b>{r.score}</b></td><td style={{ color: shade(r.points) }}>{sign(r.points)}</td></tr>)}</tbody></table>
      <p className="pv-hint" style={{ marginTop: 8 }}>{t.toRule}</p>
      <Alert>{error}</Alert>
      {x.sittings.map((tables, s) => (
        <div key={s} className="pv-card">
          <div className="section-title" style={s === current ? {} : { color: 'var(--muted)' }}>{put(t.toRound, { n: s + 1 })}</div>
          {tables.map((c, k) => {
            const editing = edit?.s === s && edit?.t === k;
            return (
              <div key={k} className="tour-table">
                <div className="pv-sub">{put(t.toTable, { n: k + 1 })}</div>
                {c.seats.map((p, i) => <div key={p} className="pv-line"><span className="pv-name" style={{ flex: 1 }}>{x.players[p].name}</span>{editing ? <input type="number" className="num-input" aria-label={x.players[p].name} value={edit.scores[i]} onChange={e => setEdit({ ...edit, scores: edit.scores.map((v, j) => (j === i ? e.target.value : v)) })} /> : c.scores && <b style={{ fontFamily: 'var(--mono)', color: shade(c.scores[i]) }}>{sign(c.scores[i])}</b>}</div>)}
                <div className="pv-actions">
                  {editing ? <button className="btn btn-primary" onClick={save}>{t.toSave}</button> : <>
                    {!c.scores && <button className="btn btn-primary" onClick={() => startWith({ mode: c.seats.length, names: c.seats.map(p => x.players[p].name), ids: c.seats.map(p => x.players[p].userId), tournament: { id: x.id, name: x.name, sitting: s, table: k } })}>{t.toPlay}</button>}
                    <button className="btn btn-secondary" onClick={() => setEdit({ s, t: k, scores: c.scores || c.seats.map(() => '') })}>{c.scores ? t.toFix : t.toEnter}</button></>}
                </div>
              </div>
            );
          })}
        </div>
      ))}
      {x.owner && <button className="pv-link" onClick={() => setAsk(true)}>{t.delete}</button>}
      {ask && <ConfirmBox t={t} danger msg={t.toDelete} yes={t.delete} onYes={() => mjApi('/tournaments/' + id, { token: authToken, method: 'DELETE' }).then(onBack).catch(e => { setAsk(false); setError(e.message); })} onClose={() => setAsk(false)} />}
    </div>
  );
}
// At the end of a tournament match: one tap sends the totals
function TournamentResult({ t, authToken, settings, players, rounds }) {
  const [state, setState] = useStateCO('');
  const x = settings.tournament;
  if (!x || !authToken) return null;
  async function send() {
    const scores = MJ.computeTotals(rounds, settings);
    try { await mjApi(x.cup ? `/cups/${x.id}/result` : `/tournaments/${x.id}/result`, { token: authToken, method: 'PUT', body: x.cup ? { stage: x.stage, table: x.table, scores } : { sitting: x.sitting, table: x.table, scores } }); setState('sent'); } catch (e) { setState(e.message); }
  }
  return <div className="pv-card"><div className="pv-sub">🏆 {x.name} · {x.cup ? cupStageName(t, Array(x.stages).fill(0), x.stage) : put(t.toRound, { n: x.sitting + 1 })} · {put(t.toTable, { n: x.table + 1 })}</div><button className="btn btn-primary btn-block" style={{ marginTop: 8 }} disabled={state === 'sent' || !rounds.length} onClick={send}>{state === 'sent' ? `✓ ${t.toSent}` : t.toSend}</button>{state && state !== 'sent' && <Alert>{state}</Alert>}</div>;
}

// ---------- My look ----------
function LookEditor({ t, authToken }) {
  const [d, setD] = useStateCO(null), [look, setLook] = useStateCO(null), [error, setError] = useStateCO(''), [saved, setSaved] = useStateCO(false);
  useEffectCO(() => { mjApi('/look?tz=' + zone(), { token: authToken }).then(r => { setD(r); setLook(r.look); }).catch(e => setError(e.message)); }, []);
  if (!look) return error ? <Alert>{error}</Alert> : <Skeleton rows={4} />;
  const change = v => { setLook({ ...look, ...v }); setSaved(false); };
  async function save() { try { const r = await mjApi('/look?tz=' + zone(), { token: authToken, method: 'PUT', body: look }); setLook(r.look); setSaved(true); setError(''); window.dispatchEvent(new Event('mj-look')); } catch (e) { setError(e.message); } }
  const shown = { ...look, tier: d.tier }, level = n => t.seLevels.split(' ')[n];
  return (
    <div>
      <div className="look-preview">{['dragon', 'lion', 'masks'].map(id => <ScenePreview key={id} id={id} t={t} look={shown} />)}</div>
      <div className="section-title">{t.loColor}</div>
      <div className="color-row" style={{ marginBottom: 16 }}>
        <button className={'color-dot none' + (!look.color ? ' selected' : '')} aria-label={t.loNone} aria-pressed={!look.color} onClick={() => change({ color: null })}>–</button>
        {MJ.PLAYER_COLORS.map(c => <button key={c} className={'color-dot' + (look.color === c ? ' selected' : '')} aria-label={c} aria-pressed={look.color === c} style={{ background: c }} onClick={() => change({ color: c })} />)}
      </div>
      <div className="look-fields">
        <label><span>{t.loFlag}</span><input type="text" maxLength={2} placeholder="龙" value={look.flag} onChange={e => change({ flag: [...e.target.value].slice(-1).join('') })} /></label>
        <label><span>{t.loName}</span><input type="text" maxLength={8} placeholder={t.loNamePh} value={look.name} onChange={e => change({ name: e.target.value })} /></label>
      </div>
      <WinSoundField t={t} value={look.sound} onChange={sound => change({ sound })} authToken={authToken} />
      <div className="section-title" style={{ marginTop: 18 }}>{t.loUnlock}</div>
      {['lion', 'boat', 'mask'].map(k => <div key={k} className="pv-row"><span className="rank-medal" aria-hidden="true">{d.tier[k] ? { lion: '🦁', boat: '🐲', mask: '🎭' }[k] : '🔒'}</span><div className="pv-name" style={{ flex: 1 }}>{t['lo_' + k]}</div><span className="pv-sub">{d.tier[k] ? t.loHave : put(t.loNeed, { level: level(d.needs[k]) })}</span></div>)}
      <div className="field-row"><div className="label">{t.loGold}</div><button className={'toggle ' + (look.gold ? 'on' : '')} aria-label={t.loGold} aria-pressed={look.gold} onClick={() => change({ gold: !look.gold })} /></div>
      <p className="pv-hint">{t.loHow}</p>
      <Alert>{error}</Alert>
      <button className="btn btn-primary btn-block btn-lg" onClick={save}>{saved ? `✓ ${t.loSaved}` : t.loSave}</button>
    </div>
  );
}

// ---------- On the score screen ----------
function MatchExtras({ t, settings, players, rounds }) {
  const totals = MJ.computeTotals(rounds, settings), r = settings.revenge, h = settings.handicap;
  const gap = r ? totals[r.from] - totals[r.to] : 0;
  return <>
    {settings.tournament?.cup && <CupBar t={t} settings={settings} players={players} rounds={rounds} />}
    {r && <div className="revenge-bar"><span aria-hidden="true">⚔️</span><b>{put(t.rvgBar, { a: players[r.from], b: players[r.to] })}</b><em>{gap === 0 ? '0' : put(gap > 0 ? t.rvgLead : t.rvgBehind, { n: Math.abs(gap) })}</em></div>}
    {h?.some(Boolean) && <div className="pv-card handicap"><div className="section-title">{t.haTable} <small>{t.haReal}</small></div>{totals.map((v, i) => ({ i, v: v + (h[i] || 0) })).sort((a, b) => b.v - a.v).map(p => <div key={p.i} className="pv-line"><span style={{ flex: 1 }}>{players[p.i]}{h[p.i] ? <span className="pv-sub"> ({sign(h[p.i])})</span> : ''}</span><b style={{ fontFamily: 'var(--mono)' }}>{sign(p.v)}</b></div>)}</div>}
  </>;
}
function RevengeResult({ t, authToken, sessionId, settings, players, rounds }) {
  const r = settings.revenge, [state, setState] = useStateCO('');
  if (!r || rounds.length < 4) return null;
  const totals = MJ.computeTotals(rounds, settings), gap = totals[r.from] - totals[r.to], names = { a: players[r.from], b: players[r.to] };
  async function claim() { try { const x = await mjApi('/look/revenge?tz=' + zone(), { token: authToken, method: 'POST', body: { sessionId } }); setState(x.given ? 'given' : 'taken'); } catch (e) { setState(e.message); } }
  return <div className="season" style={{ textAlign: 'center' }}><b style={{ font: '700 19px var(--serif)', color: 'var(--gold)' }}>{gap > 0 ? '⚔️ ' : ''}{put(gap > 0 ? t.rvgWin : gap < 0 ? t.rvgLose : t.rvgTie, names)}</b>{gap > 0 && authToken && <button className="btn btn-primary btn-block" style={{ marginTop: 10 }} disabled={['given', 'taken'].includes(state)} onClick={claim}>{['given', 'taken'].includes(state) ? `✓ ${t.rwTaken}` : `🎁 ${put(t.rwTake, { n: 30 })}`}</button>}{state && !['given', 'taken'].includes(state) && <Alert>{state}</Alert>}</div>;
}
Object.assign(window, { Tournaments, PlayTogether, MatchExtras, RevengeResult, TournamentResult, startWith, Alert, putText: put });
