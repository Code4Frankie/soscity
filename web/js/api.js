export class ApiError extends Error {
  constructor(status, errorCode, message) {
    super(message);
    this.status = status;
    this.errorCode = errorCode;
  }
}

/** Small client for the SOSemergency API. Adds the token, refreshes it once on a 401, and turns every failure into an ApiError. */
export function createApi({ base = '', fetchFn, session, locks = null }) {
  let refreshing = null;

  const send = (method, path, body, token) => {
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;
    return fetchFn(`${base}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  };

  const parse = async (res) => {
    if (res.status === 204) return null;
    try { return await res.json(); } catch { return null; }
  };

  const unreachable = () => new ApiError(0, 'NETWORK', 'We could not reach SOSemergency. Check your connection and try again.');
  const failure = (res, data) => new ApiError(res.status, data?.errorCode ?? 'UNKNOWN', data?.message ?? 'Something went wrong. Please try again.');

  /**
   * Swaps the refresh token for a new session. Only a clear "no" from the server ends the sign-in: a weak network,
   * a busy server or a rate limit is reported as that, so nobody is signed out for having a bad connection.
   */
  async function renew(usedToken) {
    const current = session.get();
    if (!current?.refreshToken) return false;
    if (current.accessToken !== usedToken) return true; // another tab has just done it
    let res;
    try { res = await send('POST', '/auth/refresh', { refreshToken: current.refreshToken }); } catch { throw unreachable(); }
    const data = await parse(res);
    if (res.ok && data) { session.set(data); return true; }
    if (res.status !== 401 && res.status !== 400) throw failure(res, data);
    session.clear();
    return false;
  }
  function refresh(usedToken) {
    // One renewal at a time, across every open tab where the browser can do that.
    refreshing ??= (locks ? locks.request('soscity.refresh', () => renew(usedToken)) : renew(usedToken)).finally(() => { refreshing = null; });
    return refreshing;
  }

  async function request(method, path, { body, auth = false } = {}) {
    const token = auth ? session.get()?.accessToken : undefined;
    const attempt = async (t) => { try { return await send(method, path, body, t); } catch { throw unreachable(); } };
    let res = await attempt(token);
    if (res.status === 401 && auth && await refresh(token)) res = await attempt(session.get()?.accessToken);
    const data = await parse(res);
    if (!res.ok) throw failure(res, data);
    return data;
  }

  return {
    get: (path, opts) => request('GET', path, opts),
    post: (path, body, opts) => request('POST', path, { ...opts, body }),
    put: (path, body, opts) => request('PUT', path, { ...opts, body }),
  };
}
