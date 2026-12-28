import request from 'supertest';
import { makeApp, fakeClock } from '../helpers/makeApp.js';
import {
  NUMBER, E164, bearer, requestCode, customerSignIn, registerProvider,
} from '../helpers/flows.js';

describe('customer sign-in with a phone code', () => {
  test('request, verify, then use the token', async () => {
    const t = makeApp();
    const r1 = await requestCode(t);
    expect(r1.status).toBe(202);
    expect(r1.body.demoCode).toBeUndefined();
    expect(t.sms.messages).toHaveLength(1);

    const res = await customerSignIn(t, '08031234567');
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ role: 'customer', mustChangePassword: false });
    expect(res.body.tokenType).toBe('Bearer');

    const me = await request(t.app).get('/me').set(bearer(res.body.accessToken));
    expect(me.status).toBe(200);
    expect(me.body).toMatchObject({ role: 'customer', phone: E164 });
    expect(me.body.passwordHash).toBeUndefined();
  });

  test('the same phone always maps to the same account', async () => {
    const clock = fakeClock();
    const t = makeApp({}, { clock });
    const a = await customerSignIn(t);
    clock.advance(61_000); // past the resend cooldown
    const b = await customerSignIn(t);
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(b.body.user.id).toBe(a.body.user.id);
    expect([...t.repos._stores.users.values()]).toHaveLength(1);
  });

  test('wrong, missing and reused codes all give the same answer', async () => {
    const t = makeApp();
    await requestCode(t);
    const code = t.sms.lastCode(E164);
    const wrong = code === '123456' ? '654321' : '123456';
    const a = await request(t.app).post('/auth/otp/verify').send({ phone: NUMBER, code: wrong });
    const b = await request(t.app).post('/auth/otp/verify').send({ phone: '08090000000', code: '123456' });
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(a.body).toEqual(b.body);
    expect(a.body.errorCode).toBe('INVALID_CODE');
    const ok = await request(t.app).post('/auth/otp/verify').send({ phone: NUMBER, code });
    expect(ok.status).toBe(200);
    const reuse = await request(t.app).post('/auth/otp/verify').send({ phone: NUMBER, code });
    expect(reuse.body).toEqual(a.body);
  });

  test('asking for a code looks the same whether or not the number has an account', async () => {
    const t = makeApp();
    await registerProvider(t, { phone: '08051112222' }); // existing provider
    t.sms.messages.length = 0;
    const existing = await requestCode(t, '08051112222', 'login');
    const fresh = await requestCode(t, '08063334444', 'login');
    expect(existing.status).toBe(fresh.status);
    expect(existing.body).toEqual(fresh.body);
    expect(t.sms.messages.map((m) => m.phone)).toEqual(['+2348063334444']); // nothing sent to the provider's number
  });

  test('a provider or admin phone cannot be turned into a customer session', async () => {
    const t = makeApp();
    await registerProvider(t, { phone: '08051112222' });
    const res = await request(t.app).post('/auth/otp/verify').send({ phone: '08051112222', code: '123456' });
    expect(res.status).toBe(401);
    expect(res.body.errorCode).toBe('INVALID_CODE');
  });

  test('phone codes off: 503 with a plain message', async () => {
    const t = makeApp({ SMS_PROVIDER: 'none' });
    const res = await requestCode(t);
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ errorCode: 'SMS_UNAVAILABLE', message: expect.any(String) });
  });

  test('demo mode shows the code on screen and marks records as test data', async () => {
    const t = makeApp({ SMS_PROVIDER: 'none', DEMO_MODE: 'true' });
    const r = await requestCode(t);
    expect(r.status).toBe(202);
    expect(r.body.demoCode).toMatch(/^\d{6}$/);
    const v = await request(t.app).post('/auth/otp/verify').send({ phone: NUMBER, code: r.body.demoCode });
    expect(v.status).toBe(200);
    expect([...t.repos._stores.users.values()][0].isTestData).toBe(true);
    expect(t.repos.auditModel.entries.every((e) => e.isTestData)).toBe(true);
  });

  test('bad input is refused in plain language without echoing it', async () => {
    const t = makeApp();
    const bad = await request(t.app).post('/auth/otp/request').send({ phone: 'not-a-phone-SECRET', purpose: 'login' });
    expect(bad.status).toBe(400);
    expect(bad.body.errorCode).toBe('VALIDATION_FAILED');
    expect(JSON.stringify(bad.body)).not.toContain('SECRET');
    const extra = await request(t.app).post('/auth/otp/request').send({ phone: NUMBER, purpose: 'login', isAdmin: true });
    expect(extra.status).toBe(400);
    expect(JSON.stringify(extra.body)).not.toContain('isAdmin');
  });

  test('auth routes have their own, tighter rate limit', async () => {
    const t = makeApp({ AUTH_RATE_LIMIT_PER_MIN: '2' });
    await requestCode(t); await requestCode(t);
    const third = await requestCode(t);
    expect(third.status).toBe(429);
    expect(third.body.errorCode).toBe('RATE_LIMITED');
  });
});
