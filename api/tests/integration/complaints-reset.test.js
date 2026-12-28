import request from 'supertest';
import { makeApp } from '../helpers/makeApp.js';
import { bearer, loginAs, makeAdmin, registerProvider, requestCode, customerSignIn, GOOD_PASSWORD } from '../helpers/flows.js';
import { verifiedProvider } from '../helpers/verified.js';

const PHONE = '08051112222';
const E164 = '+2348051112222';
const NEW_PASSWORD = 'Another-Horse-43';
const reset = (t, body) => request(t.app).post('/auth/password/reset').send({ phone: PHONE, newPassword: NEW_PASSWORD, ...body });

describe('provider password reset', () => {
  test('a code sets a new password, ends old sign-ins, unlocks the account and works once', async () => {
    const t = makeApp();
    const old = (await registerProvider(t, { phone: PHONE, email: 'ada@example.com' })).body;
    for (let i = 0; i < 5; i += 1) await loginAs(t, PHONE, 'wrong-password');
    t.repos._stores.otps.clear(); // skip the resend wait
    await requestCode(t, PHONE, 'reset');
    const code = t.sms.lastCode(E164);
    const done = await reset(t, { code });
    expect(done.status).toBe(200);
    expect(done.body.user.role).toBe('provider');
    expect((await request(t.app).get('/me').set(bearer(done.body.accessToken))).status).toBe(200);
    expect((await request(t.app).post('/auth/refresh').send({ refreshToken: old.refreshToken })).status).toBe(401);
    expect((await loginAs(t, PHONE, GOOD_PASSWORD)).status).toBe(401);
    expect((await loginAs(t, PHONE, NEW_PASSWORD)).status).toBe(200);
    expect((await reset(t, { code })).status).toBe(401);
    await t.idle();
    expect(t.email.messages.map((m) => m.subject)).toEqual(['Your password was changed']);
  });

  test('admins, customers and unknown numbers get the same answer and no code', async () => {
    const t = makeApp();
    await makeAdmin(t, { phone: '+2348099990000' });
    await customerSignIn(t, '08031230000');
    t.repos._stores.otps.clear();
    t.sms.messages.length = 0;
    const answers = [];
    for (const phone of ['08099990000', '08031230000', '08031239999']) {
      const asked = await requestCode(t, phone, 'reset');
      const tried = await reset(t, { phone, code: '123456' });
      answers.push([asked.status, asked.body, tried.status, tried.body.errorCode]);
    }
    await t.idle();
    expect(new Set(answers.map((a) => JSON.stringify(a))).size).toBe(1);
    expect(answers[0][3]).toBe('INVALID_CODE');
    expect(t.sms.messages).toEqual([]);
  });

  test('a sign-up code cannot reset a password, and weak passwords are refused before the code is used up', async () => {
    const t = makeApp();
    await requestCode(t, PHONE, 'register');
    expect((await reset(t, { code: t.sms.lastCode(E164) })).status).toBe(401);
    expect((await reset(t, { code: '123456', newPassword: 'password123' })).status).toBe(400);
  });
});

describe('complaints', () => {
  async function setup(env) {
    const t = makeApp({ HELP_REQUEST_LIMIT_PER_MIN: '1000', ...env });
    const p = await verifiedProvider(t);
    const staff = bearer((await loginAs(t, (await makeAdmin(t)).phone, GOOD_PASSWORD)).body.accessToken);
    const report = (body, id = p.id) => request(t.app).post(`/providers/${id}/report`).send(body);
    return { t, p, staff, report };
  }

  test('anyone can report; staff see it, close it once, and the audit log holds codes only', async () => {
    const { t, p, staff, report } = await setup({ STAFF_ALERT_EMAIL: 'staff@example.com' });
    const sent = await report({ reason: 'did_not_come', details: 'Waited three hours at the bridge', phone: '08037654321' });
    expect([sent.status, sent.body]).toEqual([202, { status: 'received' }]);
    const { items: [c] } = (await request(t.app).get('/admin/complaints').set(staff)).body;
    expect(c).toMatchObject({ reason: 'did_not_come', details: 'Waited three hours at the bridge', phone: '+2348037654321', about: { id: p.id, displayName: 'Ada Rapid Tow', status: 'verified' } });
    const close = () => request(t.app).post(`/admin/complaints/${c.id}/resolve`).set(staff).send({ outcome: 'warned' });
    expect((await close()).body).toMatchObject({ status: 'resolved', outcome: 'warned' });
    expect((await close()).status).toBe(409);
    expect((await request(t.app).get('/admin/complaints').set(staff)).body.items).toEqual([]);
    expect((await request(t.app).get('/admin/complaints?status=resolved').set(staff)).body.items).toHaveLength(1);
    await t.idle();
    expect(t.email.messages.map((m) => m.subject)).toEqual(['A new complaint is waiting']);
    const trail = JSON.stringify(t.repos.auditModel.entries);
    expect(trail).toContain('complaint.received');
    expect(trail + t.lines.join()).not.toMatch(/bridge|8037654321/);
  });

  test('bad input, unknown or never-public entries are refused; a flood on one entry is stopped', async () => {
    const { t, p, report } = await setup();
    expect((await report({ reason: 'rude' })).status).toBe(400);
    expect((await report({ reason: 'other', details: '<script>' })).status).toBe(400);
    expect((await report({ reason: 'other' }, '0'.repeat(24))).status).toBe(404);
    await t.repos.profileRepo.setStatus(p.id, 'draft');
    expect((await report({ reason: 'other' })).status).toBe(404);
    await t.repos.profileRepo.setStatus(p.id, 'suspended');
    for (let i = 0; i < 20; i += 1) expect((await report({ reason: 'other' })).status).toBe(202);
    expect((await report({ reason: 'other' })).status).toBe(429);
  });
});
