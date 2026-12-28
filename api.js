// One place for API calls: adds the token, reads errors, and reports an expired sign-in.
window.mjApi = async function (path, { token, method = 'GET', body, signal } = {}) {
  let res;
  try { res = await fetch('/api' + path, {
    method, signal,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  }); } catch (e) {
    if (e.name === 'AbortError' || e.name === 'TimeoutError') throw e;
    throw new Error(window.mjError('Network error'));
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && token) window.dispatchEvent(new CustomEvent('mj-signed-out', { detail: { token } }));
    throw Object.assign(new Error(window.mjError(data.error || `Error ${res.status}`)), { status: res.status, code: data.code });
  }
  return data;
};
window.mjNewId = () => (crypto.randomUUID ? crypto.randomUUID() : 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 12));

// Games finished while offline wait here until they reach the server.
window.mjOutbox = (function () {
  const KEY = 'mahjong-outbox-v1';
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } };
  const write = items => { try { localStorage.setItem(KEY, JSON.stringify(items)); } catch {} };
  let draining = false;
  return {
    add(userId, session) { write([...read().filter(i => i.session.id !== session.id), { userId, session }]); },
    async drain(userId, token) {
      if (draining) return;
      draining = true;
      try {
        for (const item of read().filter(i => i.userId === userId)) {
          try { await window.mjApi('/sessions', { token, method: 'POST', body: item.session }); }
          catch (e) { if (![400, 409, 410, 413].includes(e.status)) return; }   // keep it and retry later
          write(read().filter(i => i.session.id !== item.session.id));
        }
      } finally { draining = false; }
    },
  };
})();
