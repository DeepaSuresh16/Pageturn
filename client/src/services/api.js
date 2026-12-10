let refreshing;
let sessionEpoch = 0;
const expire = () => window.dispatchEvent(new Event('pageturn:expired'));

async function parse(response) {
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.success) {
    throw Object.assign(new Error(payload?.message || 'PageTurn could not reach the server.'), {
      status: response.status, code: payload?.code,
    });
  }
  return payload.data;
}

export function refreshSession() {
  if (!refreshing) {
    const send = () => fetch('/api/auth/refresh', {
      method: 'POST', credentials: 'same-origin', headers: { 'X-PageTurn': '1' },
    }).then(parse);
    refreshing = (navigator.locks ? navigator.locks.request('pageturn-session', send) : send())
      .then(result => { sessionEpoch++; return result; }).finally(() => { refreshing = null; });
  }
  return refreshing;
}

export async function api(path, { method = 'GET', body, signal, keepalive, session = true } = {}) {
  const headers = { 'X-PageTurn': '1' };
  if (body !== undefined && !(body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(body);
  }
  const request = () => fetch('/api' + path, { method, body, headers, signal, keepalive, credentials: 'same-origin' });
  const epoch = sessionEpoch;
  let response = await request();
  if (response.status === 401 && session) {
    try {
      if (epoch === sessionEpoch) await refreshSession();
    } catch (error) {
      if (error.status === 401) expire();
      throw error;
    }
    response = await request();
    if (response.status === 401) expire();
  }
  return parse(response);
}

export function query(params) {
  const entries = Object.entries(params).filter(([, value]) => value !== '' && value != null);
  return '?' + new URLSearchParams(entries);
}
