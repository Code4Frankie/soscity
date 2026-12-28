import request from 'supertest';
import { makeApp, fakeClock } from '../helpers/makeApp.js';
import { customerSignIn, bearer } from '../helpers/flows.js';
import { REQUEST, LISTING } from '../helpers/samples.js';
import { verifiedProvider } from '../helpers/verified.js';

const app = (opts) => makeApp({ HELP_REQUEST_LIMIT_PER_MIN: '1000' }, opts);
const ask = (t, over = {}) => request(t.app).post('/requests').send({ ...REQUEST, ...over });
const post = (t, path, body, auth = {}) => request(t.app).post(path).set(auth).send(body);
const inbox = async (t, p) => (await request(t.app).get('/providers/me/requests').set(p.auth)).body;
const act = (t, p, id, what) => post(t, `/providers/me/requests/${id}/${what}`, {}, p.auth);
const track = async (t, token) => (await post(t, '/requests/track', { token })).body;

describe('help requests', () => {
  test('a guest asks, a provider accepts and finishes, the guest follows along', async () => {
    const t = app();
    const p = await verifiedProvider(t);
    const sent = await ask(t, { position: { lat: 6.6018, lng: 3.3515 } });
    expect(sent.status).toBe(201);
    expect(sent.body).toMatchObject({ matched: 1, openNow: 1, request: { status: 'open', provider: null } });

    const [job] = (await inbox(t, p)).open;
    expect(Object.keys(job).sort()).toEqual(['area', 'category', 'chosenForYou', 'city', 'createdAt', 'details', 'id', 'status']);
    expect(JSON.stringify(job)).not.toMatch(/8037654321|Bola|bridge|6\.60/); // no contact or exact place before accepting

    const taken = await act(t, p, job.id, 'accept');
    expect(taken.body.customer).toEqual({ name: 'Bola', phone: '+2348037654321', landmark: 'Under the bridge', position: { lat: 6.6018, lng: 3.3515 } });
    expect(await track(t, sent.body.token)).toMatchObject({ status: 'accepted', provider: { displayName: 'Ada Rapid Tow', contactPhones: ['+2348051112222'] } });

    const done = await act(t, p, job.id, 'complete');
    expect(done.body).toMatchObject({ status: 'completed', customer: null });
    expect((await inbox(t, p)).closed[0].customer).toBeNull();
    expect((await act(t, p, job.id, 'complete')).status).toBe(409);
    expect((await track(t, sent.body.token)).status).toBe('completed');
  });

  test('two providers cannot both take it, and one outside the area or service never sees it', async () => {
    const t = app();
    const a = await verifiedProvider(t);
    const b = await verifiedProvider(t, { phone: '08051113333' });
    const elsewhere = await verifiedProvider(t, { phone: '08051114444', coverage: [{ city: 'lagos', areas: ['epe'] }] });
    const other = await verifiedProvider(t, { phone: '08051115555', categories: ['plumber'] });
    await ask(t);
    const { id } = (await inbox(t, a)).open[0];
    for (const p of [elsewhere, other]) {
      expect((await inbox(t, p)).open).toEqual([]);
      expect((await act(t, p, id, 'accept')).status).toBe(404);
    }
    const results = await Promise.all([act(t, a, id, 'accept'), act(t, b, id, 'accept')]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const loser = results[0].status === 200 ? b : a;
    expect((await act(t, loser, id, 'complete')).status).toBe(404);
    expect((await act(t, loser, id, 'release')).status).toBe(404);
  });

  test('a provider who cannot come gives it back: others see it, they do not, and the customer is open again', async () => {
    const t = app();
    const a = await verifiedProvider(t);
    const b = await verifiedProvider(t, { phone: '08051113333' });
    const { token } = (await ask(t, { providerId: a.id })).body;
    expect((await inbox(t, b)).open).toEqual([]);
    const { id } = (await inbox(t, a)).open[0];
    await act(t, a, id, 'accept');
    expect((await act(t, a, id, 'release')).body).toEqual({ id, status: 'released' });
    expect((await inbox(t, a)).open).toEqual([]);
    expect((await inbox(t, b)).open).toHaveLength(1);
    expect(await track(t, token)).toMatchObject({ status: 'open', provider: null });
  });

  test('sent to one provider, then offered to all', async () => {
    const t = app();
    const a = await verifiedProvider(t);
    const b = await verifiedProvider(t, { phone: '08051113333' });
    const { token } = (await ask(t, { providerId: a.id })).body;
    const { id } = (await inbox(t, a)).open[0];
    expect((await act(t, b, id, 'accept')).status).toBe(404);
    expect((await post(t, '/requests/widen', { token })).body.sentToOne).toBe(false);
    expect((await act(t, b, id, 'accept')).status).toBe(200);
    expect((await post(t, '/requests/widen', { token })).status).toBe(409);
  });

  test('nobody covers it: says so and keeps nothing; a listing does not count, as it cannot reply', async () => {
    const t = app();
    const res = await ask(t);
    expect([res.status, res.body.errorCode]).toEqual([409, 'NO_PROVIDER']);
    expect(res.body.message).toContain('112');
    await t.repos.profileRepo.upsertForUser('listing-1', { ...LISTING, kind: 'listing', categories: ['towing-recovery'], status: 'verified' });
    expect((await ask(t)).status).toBe(409);
    expect(t.repos._stores.requests.size).toBe(0);
  });

  test('cancel works while open or accepted, once, and hides the customer from the provider', async () => {
    const t = app();
    const p = await verifiedProvider(t);
    const { token } = (await ask(t)).body;
    const { id } = (await inbox(t, p)).open[0];
    await act(t, p, id, 'accept');
    expect((await post(t, '/requests/cancel', { token })).body.status).toBe('cancelled');
    expect((await post(t, '/requests/cancel', { token })).status).toBe(409);
    expect((await inbox(t, p)).closed[0]).toMatchObject({ status: 'cancelled', customer: null });
    expect((await act(t, p, id, 'complete')).status).toBe(409);
  });

  test('an unanswered request closes itself after two hours', async () => {
    const clock = fakeClock();
    const t = app({ clock });
    const p = await verifiedProvider(t);
    const { token } = (await ask(t)).body;
    const { id } = (await inbox(t, p)).open[0];
    clock.advance(2 * 3600_000);
    expect((await track(t, token)).status).toBe('expired');
    // the provider's 15-minute token has run out too, so go straight to the service rule
    expect(await t.repos.requestRepo.accept(id, { profileId: p.id, since: new Date(clock() - 2 * 3600_000), now: clock() })).toBeNull();
  });

  test('a suspended provider loses access to the customer, and the customer is told', async () => {
    const t = app();
    const p = await verifiedProvider(t);
    const { token } = (await ask(t)).body;
    const { id } = (await inbox(t, p)).open[0];
    await act(t, p, id, 'accept');
    await t.repos.profileRepo.setStatus(p.id, 'suspended');
    expect(await inbox(t, p)).toEqual({ receiving: false, open: [], accepted: [], closed: [] });
    expect((await act(t, p, id, 'complete')).status).toBe(404);
    expect(await track(t, token)).toMatchObject({ provider: null, providerUnavailable: true });
  });

  test('a signed-in customer sees their own requests; a broken sign-in still gets help', async () => {
    const t = app();
    await verifiedProvider(t);
    const auth = bearer((await customerSignIn(t)).body.accessToken);
    expect((await post(t, '/requests', REQUEST, auth)).status).toBe(201);
    expect((await post(t, '/requests', REQUEST, bearer('rubbish'))).status).toBe(201);
    const mine = (await request(t.app).get('/me/requests').set(auth)).body.items;
    expect(mine).toHaveLength(1);
    expect(mine[0]).not.toHaveProperty('token');
  });

  test('limits: three open requests per number, and a cap per address', async () => {
    const t = app();
    await verifiedProvider(t);
    for (let i = 0; i < 3; i += 1) expect((await ask(t)).status).toBe(201);
    expect((await ask(t)).body.errorCode).toBe('TOO_MANY_OPEN');
    expect((await ask(t, { phone: '08030000009' })).status).toBe(201);

    const strict = makeApp({ HELP_REQUEST_LIMIT_PER_MIN: '2' });
    await verifiedProvider(strict);
    const codes = [];
    for (let i = 0; i < 3; i += 1) codes.push((await ask(strict)).status);
    expect(codes).toEqual([201, 201, 429]);
  });

  test('privacy: the tracking code is not stored, and logs and audit hold no personal details', async () => {
    const t = app();
    await verifiedProvider(t);
    const { token } = (await ask(t)).body;
    const [stored] = [...t.repos._stores.requests.values()];
    expect(JSON.stringify(stored)).not.toContain(token);
    expect(stored.purgeAt - stored.createdAt).toBe(30 * 86_400_000);
    const trail = JSON.stringify(t.repos.auditModel.entries) + t.lines.join('');
    for (const secret of ['8037654321', 'Bola', 'bridge', 'will not start', token]) expect(trail).not.toContain(secret);
  });

  test.each([
    ['phone', { phone: '12345' }], ['area', { area: 'wuse' }], ['category', { category: 'medical' }], ['details', { details: '<b>x</b>' }],
    ['position', { position: { lat: 200, lng: 0 } }], ['unexpected fields', { status: 'accepted' }],
  ])('refuses a bad %s and names the field', async (field, over) => {
    const res = await ask(app(), over);
    expect(res.status).toBe(400);
    expect(res.body.message).toContain(field);
  });

  test('an unknown tracking code is a plain 404', async () => {
    expect((await post(app(), '/requests/track', { token: 'a'.repeat(43) })).status).toBe(404);
  });
});
