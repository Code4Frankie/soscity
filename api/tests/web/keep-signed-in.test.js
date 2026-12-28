import request from 'supertest';
import { bearer, customerSignIn } from '../helpers/flows.js';
import { appFetch, savedSession, text } from './harness.js';
import { adminSession, memoryStorage, newApp, openPage, saveSession, submit, waitFor } from './helpers.js';
import { createApi } from '../../../web/js/api.js';
import { createSessionStore } from '../../../web/js/session.js';

const stores = () => ({ storage: memoryStorage(), lasting: memoryStorage() });
const json = (status, body = {}) => ({ ok: status < 300, status, json: async () => body });

async function signIn(t, s, { search = '', keep } = {}) {
  const page = await openPage('signin.html', { app: t.app, search, ...s });
  if (keep !== undefined) page.$('c-keep').checked = keep;
  page.$('c-phone').value = '08031110001';
  submit(page.$('customer-form'));
  await waitFor(() => /Demo code/.test(page.$('notice').textContent), 'the code');
  page.$('c-code').value = /(\d{6})/.exec(page.$('notice').textContent)[1];
  submit(page.$('customer-form'));
  await waitFor(() => page.navigations.length, 'sign-in');
  return page;
}

describe('keep me signed in', () => {
  test('off by default: closing the tab signs out', async () => {
    const s = stores();
    await signIn(newApp(), s);
    expect(savedSession(s.storage)).toBeTruthy();
    expect(savedSession(s.lasting)).toBeNull();
  });

  test('ticked for BangaSOS: a new tab is still signed in', async () => {
    const t = newApp();
    const s = stores();
    await signIn(t, s, { search: '?next=bangasos.html' });
    const page = await openPage('bangasos.html', { app: t.app, storage: memoryStorage(), lasting: s.lasting });
    expect(page.navigations).toEqual([]);
    expect(page.$('keep-box').hidden).toBe(true);
  });

  test('BangaSOS offers it to someone who is not kept, and signing out clears both places', async () => {
    const t = newApp();
    const s = stores();
    saveSession(s.storage, (await customerSignIn(t)).body);
    const page = await openPage('bangasos.html', { app: t.app, ...s });
    expect(page.$('keep-box').hidden).toBe(false);
    page.$('keep').click();
    expect(savedSession(s.storage)).toBeNull();
    expect(savedSession(s.lasting)).toBeTruthy();
    const account = await openPage('account.html', { app: t.app, ...s });
    account.$('signout').click();
    await waitFor(() => account.navigations.length, 'sign-out');
    expect(savedSession(s.lasting)).toBeNull();
  });

  test('admins are never kept, and signing in without the tick removes an earlier kept sign-in', async () => {
    const t = newApp();
    const s = stores();
    const { session } = await adminSession(t);
    const store = createSessionStore(s.storage, s.lasting);
    store.set((await customerSignIn(t)).body, { keep: true });
    store.set(session, { keep: true });
    expect(savedSession(s.lasting)).toBeNull();
    expect(savedSession(s.storage).user.role).toBe('admin');
  });

  test('sign out everywhere ends other devices, and does not pretend when it could not', async () => {
    const t = newApp();
    const s = stores();
    const mine = (await customerSignIn(t)).body;
    saveSession(s.storage, mine);
    const offline = await openPage('account.html', { app: t.app, ...s, fetchFn: async (url, init) => {
      if (url.endsWith('/logout-all')) throw new Error('offline');
      return appFetch(t.app)(url, init);
    } });
    offline.$('signout-all').click();
    await waitFor(() => !offline.$('notice').hidden, 'the message');
    expect(text(offline.$('notice'))).toContain('could not reach');
    expect(savedSession(s.storage)).toBeTruthy();

    const page = await openPage('account.html', { app: t.app, ...s });
    page.$('signout-all').click();
    await waitFor(() => page.navigations.length, 'sign-out');
    expect((await request(t.app).post('/auth/refresh').send({ refreshToken: mine.refreshToken })).status).toBe(401);
    expect((await request(t.app).get('/me').set(bearer(mine.accessToken))).status).toBe(200); // runs out within 15 minutes, as the page says
  });
});

describe('renewing a sign-in', () => {
  const start = (answer, locks) => {
    const session = createSessionStore(memoryStorage(), memoryStorage());
    session.set({ accessToken: 'old', refreshToken: 'r', user: { role: 'customer' } }, { keep: true });
    const calls = [];
    const fetchFn = async (url, init) => {
      calls.push(url);
      return url === '/auth/refresh' ? answer() : json(init.headers.Authorization === 'Bearer new' ? 200 : 401, { errorCode: 'UNAUTHENTICATED' });
    };
    return { session, calls, api: createApi({ fetchFn, session, locks }) };
  };

  test.each([
    ['no network', () => { throw new Error('offline'); }, 'NETWORK'],
    ['a busy server', () => json(503, { errorCode: 'BUSY', message: 'x' }), 'BUSY'],
    ['a rate limit', () => json(429, { errorCode: 'RATE_LIMITED', message: 'x' }), 'RATE_LIMITED'],
  ])('%s does not sign anyone out', async (_, answer, errorCode) => {
    const { api, session } = start(answer);
    await expect(api.get('/me', { auth: true })).rejects.toMatchObject({ errorCode });
    expect(session.get()).toBeTruthy();
  });

  test('a clear refusal does', async () => {
    const { api, session } = start(() => json(401, {}));
    await expect(api.get('/me', { auth: true })).rejects.toMatchObject({ status: 401 });
    expect(session.get()).toBeNull();
  });

  test('two tabs renew once, and the renewed session stays kept', async () => {
    let queue = Promise.resolve();
    const locks = { request: (_, fn) => { queue = queue.then(fn); return queue; } };
    const next = { accessToken: 'new', refreshToken: 'r2', user: { role: 'customer' } };
    const one = start(() => json(200, next), locks);
    const two = createApi({ session: one.session, locks, fetchFn: async (url, init) => {
      one.calls.push(url);
      return url === '/auth/refresh' ? json(401) : json(init.headers.Authorization === 'Bearer new' ? 200 : 401);
    } });
    await Promise.all([one.api.get('/me', { auth: true }), two.get('/me', { auth: true })]);
    expect(one.calls.filter((u) => u === '/auth/refresh')).toHaveLength(1);
    expect(one.session.kept()).toBe(true);
  });
});
