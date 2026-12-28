// One place for API calls: adds the token, reads errors, and reports an expired sign-in.
window.mjApi = async function (path, { token, method = 'GET', body, signal } = {}) {
  // A phone waking from sleep can leave a request hanging forever, which would block every later save
  const limit = signal ? null : new AbortController();
  const timer = limit && setTimeout(() => limit.abort(), 20000);
  let res;
  try { res = await fetch('/api' + path, {
    method, cache: 'no-store', signal: signal || limit.signal,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  }); } catch (e) {
    if (signal && (e.name === 'AbortError' || e.name === 'TimeoutError')) throw e;
    throw new Error(window.mjError('Network error'));
  } finally { clearTimeout(timer); }
  const renewed = res.headers.get('X-Renewed-Token');
  if (renewed && token) window.dispatchEvent(new CustomEvent('mj-renewed', { detail: { old: token, token: renewed } }));
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && token) window.dispatchEvent(new CustomEvent('mj-signed-out', { detail: { token } }));
    throw Object.assign(new Error(window.mjError(data.error || `Error ${res.status}`)), { status: res.status, code: data.code });
  }
  return data;
};
window.mjNewId = () => (crypto.randomUUID ? crypto.randomUUID() : 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 12));

// Finished games wait here until the server has them: offline, signed out, or after a failed sync.
// userId null = played while signed out; the next account to sign in on this phone takes those games.
window.mjOutbox = (function () {
  const KEY = 'mahjong-outbox-v1';
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } };
  const write = items => {
    try { localStorage.setItem(KEY, JSON.stringify(items)); } catch { return false; }
    window.dispatchEvent(new Event('mj-outbox'));
    return true;
  };
  let draining = false;
  return {
    count: () => read().length,
    // false = the phone could not store it, so the caller must not clear the game
    add(userId, session) { return write([...read().filter(i => i.session.id !== session.id), { userId, session }]); },
    adopt(userId) { if (read().some(i => i.userId === null)) write(read().map(i => (i.userId === null ? { ...i, userId } : i))); },
    async drain(userId, token) {
      if (draining) return;
      draining = true;
      try {
        for (const item of read().filter(i => i.userId === userId)) {
          const id = item.session.id;
          try { await window.mjApi('/sessions', { token, method: 'POST', body: item.session }); }
          catch (e) {
            if (e.code === 'other_account') {   // that id belongs to someone else's copy: send this one under a new id next time
              write(read().map(i => (i.session.id === id ? { ...i, session: { ...i.session, id: window.mjNewId() } } : i)));
              continue;
            }
            if (e.status === 400 || e.status === 413) continue;   // refused by the server: keep it, but let the others through
            if (e.status !== 410) return;                         // 410: the player deleted this game on purpose
          }
          write(read().filter(i => i.session.id !== id));
        }
      } finally { draining = false; }
    },
  };
})();
