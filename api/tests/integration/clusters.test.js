import request from 'supertest';
import { makeApp, fakeClock } from '../helpers/makeApp.js';
import { bearer, customerSignIn, registerProvider } from '../helpers/flows.js';

const POINT = { lat: 6.60181, lng: 3.35152 };

async function signIn(t, res) {
  const { accessToken, user } = res.body;
  const call = (method, path, body = {}) => request(t.app)[method](path).set(bearer(accessToken)).send(body);
  return { id: user.id, get: async () => (await request(t.app).get('/me/circles').set(bearer(accessToken))).body, post: (p, b) => call('post', p, b), put: (p, b) => call('put', p, b) };
}
const byPhone = async (t, n) => signIn(t, await customerSignIn(t, `0803111000${n}`));

export async function emailSignIn(t, email) {
  await request(t.app).post('/auth/otp/request').send({ email, purpose: 'login' });
  await t.idle();
  const code = [...t.email.messages].reverse().find((m) => m.to === email && /code is/.test(m.text))?.text.match(/\d{6}/)[0];
  return request(t.app).post('/auth/otp/verify').send({ email, code: code ?? '000000' });
}

async function cluster(t, n) {
  const people = [];
  for (let i = 1; i <= n; i += 1) people.push(await byPhone(t, i));
  const [ada] = people;
  const { id } = (await ada.post('/me/circles', { name: 'Palm Estate', yourName: 'Ada', kind: 'cluster' })).body.circles[0];
  const { code } = (await ada.post(`/me/circles/${id}/invite`)).body;
  const ask = (p, name) => p.post('/me/circles/join', { code, yourName: name });
  const add = async (p, name) => { await ask(p, name); return ada.post(`/me/circles/${id}/approve`, { memberId: p.id }); };
  return { id, code, people, ask, add };
}

describe('clusters', () => {
  test('someone who asked sees nothing until a leader approves them', async () => {
    const t = makeApp();
    const { id, code, people: [ada, bola, chi], ask, add } = await cluster(t, 3);
    await add(chi, 'Chi');
    expect((await bola.post('/me/circles/preview', { code })).body).toEqual({ name: 'Palm Estate', kind: 'cluster' });
    expect((await ask(bola, 'Bola')).body).toMatchObject({ circles: [], waiting: [{ id, name: 'Palm Estate' }] });
    await ada.post('/me/alert', { position: POINT });
    const early = await bola.get();
    expect(early.alerts).toEqual([]);
    expect(JSON.stringify(early)).not.toMatch(/6\.6|Ada|Chi/);
    const { alerts: [a] } = await chi.get();
    expect((await bola.post(`/circle-alerts/${a.id}/respond`, { response: 'seen' })).status).toBe(404);
    // nobody can let themselves in, and an ordinary member cannot let others in
    expect((await bola.post(`/me/circles/${id}/approve`, { memberId: bola.id })).status).toBe(404);
    expect((await chi.post(`/me/circles/${id}/approve`, { memberId: bola.id })).body.errorCode).toBe('NOT_LEADER');
    expect((await chi.get()).circles[0].pending).toBeUndefined();
    expect((await ada.get()).circles[0].pending).toMatchObject([{ name: 'Bola', phone: '+2348031110002', phoneChecked: true }]);
    expect((await ada.post(`/me/circles/${id}/approve`, { memberId: bola.id })).status).toBe(200);
    expect((await bola.get()).alerts[0]).toMatchObject({ name: 'Ada', position: POINT, from: ['Palm Estate'], trusted: false });
  });

  test('every member sees where someone is; other members\' numbers stay private until an alert', async () => {
    const t = makeApp();
    const { people: [ada, bola, chi], add } = await cluster(t, 3);
    await add(bola, 'Bola');
    await add(chi, 'Chi');
    const phones = async () => Object.fromEntries((await bola.get()).circles[0].members.map((m) => [m.name, m.phone]));
    expect(await phones()).toEqual({ Ada: '+2348031110001', Bola: '+2348031110002', Chi: null });
    expect((await ada.get()).circles[0].members.every((m) => m.phone)).toBe(true);
    await chi.post('/me/alert', { position: POINT });
    for (const p of [ada, bola]) expect((await p.get()).alerts[0]).toMatchObject({ name: 'Chi', phone: '+2348031110003', position: POINT });
    expect((await bola.post(`/circle-alerts/${(await bola.get()).alerts[0].id}/respond`, { response: 'called' })).status).toBe(200);
    expect((await chi.get()).myAlert.responses).toMatchObject([{ name: 'Bola', response: 'called' }]);
    await chi.post('/me/alert/safe');
    expect((await bola.get()).alerts).toEqual([]);
  });

  test('leaders: three at most, chosen by the owner; they can remove members but not each other', async () => {
    const t = makeApp();
    const { id, people: [ada, bola, chi, dan, eve], add } = await cluster(t, 5);
    for (const [p, n] of [[bola, 'Bola'], [chi, 'Chi'], [dan, 'Dan'], [eve, 'Eve']]) await add(p, n);
    const lead = (who, p, leader = true) => who.post(`/me/circles/${id}/leaders`, { memberId: p.id, leader });
    expect((await lead(bola, bola)).status).toBe(409);
    expect((await lead(ada, bola)).status).toBe(200);
    expect((await lead(ada, chi)).status).toBe(200);
    expect((await lead(ada, dan)).body.errorCode).toBe('CANNOT_CHANGE_LEADER');
    const remove = (who, p) => who.post(`/me/circles/${id}/remove`, { memberId: p.id });
    for (const [who, p] of [[bola, ada], [bola, chi], [dan, eve]]) expect((await remove(who, p)).status).toBe(409);
    expect((await remove(bola, eve)).status).toBe(200);
    expect((await eve.get()).circles).toEqual([]);
    expect((await dan.post(`/me/circles/${id}/invite`)).status).toBe(409);
    expect((await chi.post(`/me/circles/${id}/invite`)).status).toBe(200);
    await ada.post(`/me/circles/${id}/leave`);
    expect((await bola.get()).circles[0]).toMatchObject({ isOwner: true, isLeader: true });
  });

  test('declining is quiet; someone can stop asking; three clusters at most, waiting ones included', async () => {
    const t = makeApp();
    const { id, people: [ada, bola], ask } = await cluster(t, 2);
    await ask(bola, 'Bola');
    expect((await ask(bola, 'Bola')).body.errorCode).toBe('INVITE_INVALID');
    await ada.post(`/me/circles/${id}/decline`, { memberId: bola.id });
    expect((await bola.get()).waiting).toEqual([]);
    expect((await ada.post(`/me/circles/${id}/approve`, { memberId: bola.id })).body.errorCode).toBe('CANNOT_APPROVE');
    await ask(bola, 'Bola');
    await bola.post(`/me/circles/${id}/leave`);
    expect((await ada.get()).circles[0].pending).toEqual([]);
    await ask(bola, 'Bola');
    for (const name of ['B', 'C']) expect((await bola.post('/me/circles', { name, yourName: 'Bola', kind: 'cluster' })).status).toBe(201);
    expect((await bola.post('/me/circles', { name: 'D', yourName: 'Bola', kind: 'cluster' })).body.errorCode).toBe('TOO_MANY_CIRCLES');
    expect((await bola.post('/me/circles', { name: 'Home', yourName: 'Bola' })).status).toBe(201); // circles are counted apart
  });

  test('cluster links last 14 days; a circle link still lasts 48 hours', async () => {
    const clock = fakeClock();
    const t = makeApp({ REFRESH_TOKEN_TTL_DAYS: '30' }, { clock });
    const { code, people: [, bola] } = await cluster(t, 2);
    clock.advance(10 * 86_400_000);
    const again = await byPhone(t, 2);
    expect(again.id).toBe(bola.id);
    expect((await again.post('/me/circles/preview', { code })).status).toBe(200);
    clock.advance(5 * 86_400_000);
    expect((await (await byPhone(t, 2)).post('/me/circles/preview', { code })).body.errorCode).toBe('INVITE_INVALID');
  });

  test('texts go to circles first, then leaders, then members; nothing secret is logged or audited', async () => {
    const t = makeApp();
    const { people: [ada, bola, chi, dan], add } = await cluster(t, 4);
    await add(bola, 'Bola');
    await add(chi, 'Chi');
    const { id } = (await chi.post('/me/circles', { name: 'Home', yourName: 'Chi' })).body.circles.find((c) => c.kind === 'circle');
    const { code } = (await chi.post(`/me/circles/${id}/invite`)).body;
    await dan.post('/me/circles/join', { code, yourName: 'Dan' });
    await t.idle();
    t.sms.messages.length = 0;
    await chi.post('/me/alert', { position: POINT });
    await t.idle();
    expect(t.sms.messages.map((m) => m.phone)).toEqual(['+2348031110004', '+2348031110001', '+2348031110002']);
    expect((await chi.get()).myAlert.texts).toEqual({ state: 'done', texted: 3, emailed: 0 });
    expect(ada.id).toBeTruthy();
    const trail = JSON.stringify(t.repos.auditModel.entries) + t.lines.join('');
    expect(trail).not.toMatch(/Palm Estate|Bola|8031110|6\.60181/);
  });
});

describe('sign-up by email', () => {
  test('a code by email makes a customer account, and the same address opens it again', async () => {
    const t = makeApp({ SMS_PROVIDER: 'none' });
    expect((await request(t.app).get('/health')).body).toMatchObject({ phoneCodes: false, emailCodes: true });
    const first = await emailSignIn(t, 'ada@example.com');
    expect(first.body.user.role).toBe('customer');
    const t2 = await emailSignIn(t, 'ada@example.com'); // inside the resend wait: no new code, and the old one is used up
    expect(t2.status).toBe(401);
    expect(t.lines.join() + JSON.stringify(t.repos.auditModel.entries)).not.toContain('ada@example.com');
  });

  test('exactly one of phone and email, customers only, and off when email is off', async () => {
    const t = makeApp();
    const ask = (body) => request(t.app).post('/auth/otp/request').send(body);
    expect((await ask({ email: 'a@example.com', phone: '08031110001', purpose: 'login' })).status).toBe(400);
    expect((await ask({ purpose: 'login' })).status).toBe(400);
    expect((await ask({ email: 'a@example.com', purpose: 'reset' })).status).toBe(400);
    expect((await ask({ email: 'a@example.com', purpose: 'register' })).status).toBe(400);
    await registerProvider(t, { email: 'shop@example.com' });
    expect((await emailSignIn(t, 'shop@example.com')).status).toBe(401);
    expect(t.email.messages.filter((m) => m.to === 'shop@example.com' && /code is/.test(m.text))).toEqual([]);
    const off = makeApp({ EMAIL_PROVIDER: 'none' });
    expect((await request(off.app).post('/auth/otp/request').send({ email: 'a@example.com', purpose: 'login' })).body.errorCode).toBe('EMAIL_UNAVAILABLE');
  });

  test('a typed number is needed for clusters, shown as not checked, and never texted; the alert goes by email', async () => {
    const t = makeApp();
    const { id, code, people: [ada] } = await cluster(t, 1);
    const eve = await signIn(t, await emailSignIn(t, 'eve@example.com'));
    expect((await eve.post('/me/circles/join', { code, yourName: 'Eve' })).body.errorCode).toBe('PHONE_NEEDED');
    expect((await eve.put('/me/contact-phone', { phone: '0803 111 0009' })).body).toMatchObject({ phone: null, contactPhone: '+2348031110009' });
    expect((await ada.put('/me/contact-phone', { phone: '08031110009' })).body.errorCode).toBe('PHONE_ALREADY_CHECKED');
    expect((await eve.post('/me/circles/join', { code, yourName: 'Eve' })).status).toBe(200);
    expect((await ada.get()).circles[0].pending).toMatchObject([{ phone: '+2348031110009', phoneChecked: false }]);
    await ada.post(`/me/circles/${id}/approve`, { memberId: eve.id });
    await t.idle();
    t.sms.messages.length = 0;
    t.email.messages.length = 0;
    await ada.post('/me/alert', {});
    await t.idle();
    expect(t.sms.messages).toEqual([]);
    expect(t.email.messages).toMatchObject([{ to: 'eve@example.com', subject: 'SOS from Ada' }]);
    expect((await ada.get()).myAlert.texts).toEqual({ state: 'done', texted: 0, emailed: 1 });
    await ada.post('/me/alert/safe');
    await t.idle();
    expect(t.email.messages[1]).toMatchObject({ to: 'eve@example.com', subject: 'Ada is safe' });
  });
});
