// Transport to the Worker. Thin on purpose — the interesting part is the clock.

/**
 * The client must never trust its own clock for game maths. A device an hour
 * fast would render plants as ripe that the server still considers growing, and
 * every action would snap back. So each reply carries the server's `now`, and we
 * keep the offset to translate local time into server time for prediction.
 */
let clockOffset = 0;
let lastRoundTrip = 0;

export const serverNow = () => Date.now() + clockOffset;
export const clockInfo = () => ({ offset: clockOffset, rtt: lastRoundTrip });

function absorbClock(payload, sentAt) {
  if (!Number.isFinite(payload?.serverNow)) return;
  const rtt = Date.now() - sentAt;
  lastRoundTrip = rtt;
  // Assume the reply was generated halfway through the round trip.
  clockOffset = payload.serverNow + rtt / 2 - Date.now();
}

async function call(path, init) {
  const sentAt = Date.now();
  const res = await fetch(path, {
    credentials: 'same-origin',
    ...init,
    headers: { 'content-type': 'application/json', ...(init?.headers || {}) },
  });

  let payload;
  try {
    payload = await res.json();
  } catch {
    throw new Error(`伺服器回應無法解析 (${res.status})`);
  }
  if (!res.ok) throw new Error(payload?.msg || `伺服器錯誤 ${res.status}`);
  absorbClock(payload, sentAt);
  return payload;
}

const API_BASE = '/admin/plugins/tcm-ville/api';

export const fetchState = () => call(`${API_BASE}/state`, { method: 'GET' });

export const sendActions = (actions) =>
  call(`${API_BASE}/action`, {
    method: 'POST',
    body: JSON.stringify({ actions }),
  });

// Keep the small transport helper for console users and any older callers.
export const sendAction = (action) => sendActions([action]);

export const resetFarm = () => call(`${API_BASE}/reset`, { method: 'POST' });
