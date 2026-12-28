import request from 'supertest';
import { fakeClock, makeApp } from '../helpers/makeApp.js';
import { customerSignIn, bearer, registerProvider, makeAdmin, loginAs, GOOD_PASSWORD } from '../helpers/flows.js';
import { FULL_PROFILE, REQUEST } from '../helpers/samples.js';
import { verifiedProvider } from '../helpers/verified.js';

const ONE = '08051110001';
const TWO = '08051110002';
const intl = (n) => `+234${n.slice(1)}`;
const inbox = (t) => { const all = t.sms.messages.splice(0); return all.map((m) => [m.phone, m.text]); };
const post = (t, path, body = {}, auth = {}) => request(t.app).post(path).set(auth).send(body);
async function fresh(env, opts) {
  const t = makeApp({ WEB_URL: 'https://sos.example', HELP_REQUEST_LIMIT_PER_MIN: '1000', ...env }, opts);
  return t;
}
async function clear(t) { await t.idle(); t.sms.messages.length = 0; t.email.messages.length = 0; }

describe('help request alerts', () => {
  test('providers are texted, the customer is told who accepted, and nothing private is in the text', async () => {
    const t = await fresh();
    const one = await verifiedProvider(t, { phone: ONE });
    await verifiedProvider(t, { phone: TWO, coverage: [{ city: 'abuja', citywide: true }] });
    await clear(t);
    const { token } = (await post(t, '/requests', REQUEST)).body;
    await t.idle();
    expect(inbox(t)).toEqual([[intl(ONE), 'SOSemergency: new request: Towing & recovery in Ikeja. Be first to accept: https://sos.example/inbox.html']]);
    expect((await post(t, '/requests/track', { token })).body.alerted).toBe(1);

    const [id] = t.repos._stores.requests.keys();
    await post(t, `/providers/me/requests/${id}/accept`, {}, one.auth);
    await t.idle();
    expect(inbox(t)).toEqual([['+2348037654321', 'SOSemergency: Ada Rapid Tow accepted your request and has your number. Call them: 08051112222']]);

    await post(t, `/providers/me/requests/${id}/release`, {}, one.auth);
    await t.idle();
    const texts = inbox(t);
    expect(texts).toHaveLength(1); // the customer only: the provider who gave it back is not asked again
    expect(texts[0][1]).toMatch(/cannot come/);
    expect((await post(t, '/requests/track', { token })).body.alerted).toBe(0);
  });

  test('widening tells the others; providers with an email get that too; nobody asleep is woken while someone is open', async () => {
    const clock = fakeClock('2026-12-20T10:00:00Z');
    const t = await fresh({}, { clock });
    const one = await verifiedProvider(t, { phone: ONE });
    const session = (await registerProvider(t, { phone: TWO, email: 'two@example.com' })).body;
    const saved = await request(t.app).put('/providers/me/profile').set(bearer(session.accessToken)).send(FULL_PROFILE);
    await t.repos.profileRepo.setStatus(saved.body.id, 'verified');
    const closed = await verifiedProvider(t, { phone: '08051110003', availability: { is24Hours: false, hours: [{ day: 1, open: '08:00', close: '09:00' }] } });
    await clear(t);
    const { token } = (await post(t, '/requests', { ...REQUEST, providerId: one.id })).body;
    await t.idle();
    expect(inbox(t).map(([p]) => p)).toEqual([intl(ONE)]);
    await post(t, '/requests/widen', { token });
    await t.idle();
    expect(inbox(t).map(([p]) => p)).toEqual([intl(TWO)]);
    expect(t.email.messages).toMatchObject([{ to: 'two@example.com', subject: 'New help request' }]);
    // Chosen directly, a closed provider is still told.
    await post(t, '/requests', { ...REQUEST, phone: '08037654322', providerId: closed.id });
    await t.idle();
    expect(inbox(t).map(([p]) => p)).toEqual([intl('08051110003')]);
  });

  test('at most ten providers per request, and twenty alerts a day each', async () => {
    const t = await fresh();
    for (let i = 10; i < 22; i += 1) await verifiedProvider(t, { phone: `080511100${i}` });
    await clear(t);
    await post(t, '/requests', REQUEST);
    await t.idle();
    expect(inbox(t)).toHaveLength(10);

    const u = await fresh();
    await verifiedProvider(u, { phone: ONE });
    await clear(u);
    for (let i = 10; i < 35; i += 1) await post(u, '/requests', { ...REQUEST, phone: `080376543${i}` });
    await u.idle();
    expect(inbox(u)).toHaveLength(20);
  });

  test('with SMS and email off everything still works, and the customer is told nobody was alerted', async () => {
    const t = await fresh({ SMS_PROVIDER: 'none', EMAIL_PROVIDER: 'none', DEMO_MODE: 'true' });
    const user = await t.repos.userRepo.create({ phone: intl(ONE), role: 'provider' });
    const p = await t.repos.profileRepo.upsertForUser(user.id, { ...FULL_PROFILE, status: 'verified' });
    expect(p.id).toBeTruthy();
    const made = await post(t, '/requests', REQUEST);
    await t.idle();
    expect(made.status).toBe(201);
    expect((await post(t, '/requests/track', { token: made.body.token })).body.alerted).toBe(0);
    expect(t.lines.filter((l) => l.includes('sending_failed'))).toEqual([]);
  });
});

test('providers hear about review decisions, and staff hear about new profiles', async () => {
  const t = await fresh({ STAFF_ALERT_EMAIL: 'staff@example.com' });
  const session = (await registerProvider(t, { phone: ONE, email: 'one@example.com' })).body;
  const auth = bearer(session.accessToken);
  const { id } = (await request(t.app).put('/providers/me/profile').set(auth).send(FULL_PROFILE)).body;
  await clear(t);
  await post(t, '/providers/me/profile/submit', {}, auth);
  await t.idle();
  expect(t.email.messages.splice(0)).toEqual([{ to: 'staff@example.com', subject: 'A provider profile is waiting for review', text: 'A provider profile is waiting for review. https://sos.example/admin.html' }]);

  const admin = await makeAdmin(t);
  const staff = bearer((await loginAs(t, admin.phone, GOOD_PASSWORD)).body.accessToken);
  await post(t, `/admin/providers/${id}/approve`, { method: 'phone_call' }, staff);
  await post(t, `/admin/providers/${id}/suspend`, { reason: 'fraud_suspected' }, staff);
  await t.idle();
  const texts = inbox(t);
  expect(texts.map(([p]) => p)).toEqual([intl(ONE), intl(ONE)]);
  expect(texts[0][1]).toMatch(/approved/);
  expect(JSON.stringify(texts)).not.toMatch(/fraud/); // the reason is only shown after signing in
  expect(t.email.messages.map((m) => m.to)).toEqual(['one@example.com', 'one@example.com']);
});

describe('BangaSOS texts', () => {
  const PHONES = ['08031110001', '08031110002', '08031110003'];
  async function circle(t) {
    const auth = [];
    for (const p of PHONES) auth.push(bearer((await customerSignIn(t, p)).body.accessToken));
    const { id } = (await post(t, '/me/circles', { name: 'Home', yourName: 'Adé' }, auth[0])).body.circles[0];
    const { code } = (await post(t, `/me/circles/${id}/invite`, {}, auth[0])).body;
    for (const a of auth.slice(1)) await post(t, '/me/circles/join', { code, yourName: 'Friend' }, a);
    await clear(t);
    return auth;
  }
  const mine = async (t, auth) => (await request(t.app).get('/me/circles').set(auth)).body.myAlert;

  test('everyone else in the circle is texted once, with no location, and told when it is over', async () => {
    const t = await fresh();
    const [ada] = await circle(t);
    await post(t, '/me/alert', { position: { lat: 6.60181, lng: 3.35152 } }, ada);
    await post(t, '/me/alert', {}, ada); // pressed again
    await t.idle();
    const texts = inbox(t);
    expect(texts).toEqual([PHONES[1], PHONES[2]].map((p) => [intl(p),
      'SOS from Ade. They need help now. Call 08031110001. See where they are: https://sos.example/bangasos.html']));
    expect((await mine(t, ada)).texts).toEqual({ state: 'done', texted: 2, emailed: 0 });
    await post(t, '/me/alert/safe', {}, ada);
    await t.idle();
    expect(inbox(t).map(([p, m]) => [p, m])).toEqual([PHONES[1], PHONES[2]].map((p) => [intl(p), 'SOSemergency: Ade has ended their SOS alert and says they are safe.']));
  });

  test('five texted alerts a day; after that the alert still works and the page is told nobody was texted', async () => {
    const t = await fresh();
    const [ada] = await circle(t);
    for (let i = 0; i < 6; i += 1) {
      await post(t, '/me/alert', {}, ada);
      await t.idle();
      expect((await mine(t, ada)).texts).toEqual({ state: 'done', texted: i < 5 ? 2 : 0, emailed: 0 });
      await post(t, '/me/alert/safe', {}, ada);
      await t.idle();
    }
    expect(inbox(t)).toHaveLength(5 * 4);
  });

  test('if sending breaks the alert is still live and the page is told; safe pressed during sending still reaches people', async () => {
    const t = await fresh();
    const [ada] = await circle(t);
    const { send } = t.sms;
    t.sms.send = async () => { throw Object.assign(new Error('down'), { code: 'http_500' }); };
    expect((await post(t, '/me/alert', {}, ada)).status).toBe(200);
    await t.idle();
    expect((await mine(t, ada)).texts).toEqual({ state: 'done', texted: 0, emailed: 0 });
    await post(t, '/me/alert/safe', {}, ada);

    let release;
    const gate = new Promise((r) => { release = r; });
    t.sms.send = async (...args) => { await gate; return send(...args); };
    await post(t, '/me/alert', {}, ada);
    expect((await mine(t, ada)).texts).toEqual({ state: 'sending', texted: 0, emailed: 0 });
    await post(t, '/me/alert/safe', {}, ada);
    release();
    await t.idle();
    expect(inbox(t).map(([, m]) => m.includes('safe'))).toEqual([false, false, true, true]);
  });
});
