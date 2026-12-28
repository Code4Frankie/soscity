import { makeApp } from '../helpers/makeApp.js';
import {
  NUMBER, GOOD_PASSWORD, requestCode, customerSignIn, registerProvider, loginAs,
} from '../helpers/flows.js';
import request from 'supertest';

describe('privacy rules for sign-in', () => {
  test('logs and audit entries never hold phones, emails, codes, passwords or tokens', async () => {
    const t = makeApp();
    const email = 'ada.provider@example.com';

    await requestCode(t, NUMBER, 'login');
    const code = t.sms.lastCode('+2348031234567');
    const cust = await customerSignIn(t, NUMBER);
    const prov = await registerProvider(t, { phone: '08051112222', email });
    await loginAs(t, '08051112222', GOOD_PASSWORD);
    await loginAs(t, '08051112222', 'Wrong-Password-1');
    await request(t.app).post('/auth/refresh').send({ refreshToken: prov.body.refreshToken });

    const haystack = `${t.lines.join('\n')}\n${JSON.stringify(t.repos.auditModel.entries)}`;
    const secrets = [
      '8031234567', '8051112222', email, GOOD_PASSWORD, 'Wrong-Password-1', code,
      cust.body.accessToken, cust.body.refreshToken, prov.body.accessToken, prov.body.refreshToken, '127.0.0.1',
    ];
    for (const s of secrets) expect([s, haystack.includes(s)]).toEqual([s, false]);
  });

  test('every state change leaves an audit entry with who, what and a hashed origin', async () => {
    const t = makeApp();
    await customerSignIn(t, NUMBER);
    const prov = await registerProvider(t, { phone: '08051112222' });
    await loginAs(t, '08051112222', 'Wrong-Password-1');
    await request(t.app).post('/auth/password/change').set({ Authorization: `Bearer ${prov.body.accessToken}` })
      .send({ currentPassword: GOOD_PASSWORD, newPassword: 'Brand-New-Pass-77' });

    const entries = t.repos.auditModel.entries;
    const actions = entries.map((e) => e.action);
    for (const a of ['auth.otp_requested', 'user.registered', 'auth.login_failed', 'auth.password_changed']) {
      expect(actions).toContain(a);
    }
    for (const e of entries) {
      expect(e.actorRole).toBeDefined();
      expect(e.requestId).toBeDefined();
      expect(e.ipHash).toMatch(/^[a-f0-9]{64}$/);
    }
  });

  test('error responses never echo passwords or codes that were sent', async () => {
    const t = makeApp();
    const res = await request(t.app).post('/auth/login').send({ identifier: '08051112222', password: 'My-Secret-Password-9' });
    expect(JSON.stringify(res.body)).not.toContain('My-Secret-Password-9');
  });
});
