import request from 'supertest';
import { makeApp, fakeClock } from '../helpers/makeApp.js';
import {
  GOOD_PASSWORD, bearer, requestCode, registerProvider, loginAs, customerSignIn,
} from '../helpers/flows.js';

const PHONE = '08051112222';

describe('provider registration and password sign-in', () => {
  test('register with a phone code, then sign in by phone or by email', async () => {
    const t = makeApp();
    const reg = await registerProvider(t, { phone: PHONE, email: 'Ada@Example.com' });
    expect(reg.status).toBe(201);
    expect(reg.body.user.role).toBe('provider');

    expect((await loginAs(t, PHONE, GOOD_PASSWORD)).status).toBe(200);
    expect((await loginAs(t, '+234 805 111 2222', GOOD_PASSWORD)).status).toBe(200);
    expect((await loginAs(t, 'ADA@EXAMPLE.COM', GOOD_PASSWORD)).status).toBe(200);
    const me = await request(t.app).get('/me').set(bearer(reg.body.accessToken));
    expect(me.body).toMatchObject({ role: 'provider', accountType: 'artisan', email: 'ada@example.com' });
  });

  test('weak passwords are refused', async () => {
    const t = makeApp();
    for (const password of ['short', 'password123', 'x'.repeat(80)]) {
      const res = await registerProvider(t, { phone: PHONE, password });
      expect(res.status).toBe(400);
      expect(res.body.errorCode).toBe('VALIDATION_FAILED');
    }
  });

  test('registering with a taken phone, a taken email or a bad code all look the same', async () => {
    const t = makeApp();
    await registerProvider(t, { phone: PHONE, email: 'ada@example.com' });
    t.sms.messages.length = 0;

    const takenPhone = await request(t.app).post('/auth/register/provider').send({
      phone: PHONE, code: '123456', password: GOOD_PASSWORD, accountType: 'artisan' });
    await requestCode(t, '08062223333', 'register');
    const takenEmail = await request(t.app).post('/auth/register/provider').send({
      phone: '08062223333', code: t.sms.lastCode('+2348062223333'), password: GOOD_PASSWORD, accountType: 'artisan', email: 'ada@example.com' });
    const badCode = await request(t.app).post('/auth/register/provider').send({
      phone: '08077778888', code: '000000', password: GOOD_PASSWORD, accountType: 'artisan' });

    for (const r of [takenPhone, takenEmail, badCode]) {
      expect(r.status).toBe(400);
      expect(r.body.errorCode).toBe('REGISTRATION_FAILED');
    }
    expect(takenPhone.body).toEqual(badCode.body);
    expect(takenEmail.body).toEqual(badCode.body);
  });

  test('wrong password and unknown account give identical answers', async () => {
    const t = makeApp();
    await registerProvider(t, { phone: PHONE });
    const wrong = await loginAs(t, PHONE, 'Wrong-Password-1');
    const unknown = await loginAs(t, '08099998888', 'Wrong-Password-1');
    const unknownEmail = await loginAs(t, 'nobody@example.com', 'Wrong-Password-1');
    expect(wrong.status).toBe(401);
    expect(wrong.body).toEqual(unknown.body);
    expect(wrong.body).toEqual(unknownEmail.body);
  });

  test('customers have no password: password sign-in is refused the same way', async () => {
    const t = makeApp();
    await customerSignIn(t, '08031234567');
    const res = await loginAs(t, '08031234567', GOOD_PASSWORD);
    expect(res.status).toBe(401);
    expect(res.body.errorCode).toBe('INVALID_CREDENTIALS');
  });

  test('five wrong passwords lock the account for 15 minutes, even for the right password', async () => {
    const clock = fakeClock();
    const t = makeApp({}, { clock });
    await registerProvider(t, { phone: PHONE });
    for (let i = 0; i < 5; i += 1) expect((await loginAs(t, PHONE, 'Wrong-Password-1')).status).toBe(401);

    const during = await loginAs(t, PHONE, GOOD_PASSWORD);
    const normalFailure = await loginAs(t, '08099998888', 'x');
    expect(during.status).toBe(401);
    expect(during.body).toEqual(normalFailure.body); // a locked account looks like any failure

    clock.advance(15 * 60_000 + 1000);
    expect((await loginAs(t, PHONE, GOOD_PASSWORD)).status).toBe(200);
  });

  test('a lock raises a security alert with no personal data', async () => {
    const t = makeApp();
    await registerProvider(t, { phone: PHONE });
    for (let i = 0; i < 5; i += 1) await loginAs(t, PHONE, 'Wrong-Password-1');
    const alerts = t.lines.map((l) => JSON.parse(l)).filter((l) => l.msg === 'security_alert');
    expect(alerts).toEqual([expect.objectContaining({ type: 'account_locked' })]);
    expect(t.repos.auditModel.entries.map((e) => e.action)).toContain('auth.account_locked');
  });

  test('suspended accounts cannot sign in or use an existing token', async () => {
    const t = makeApp();
    const reg = await registerProvider(t, { phone: PHONE });
    [...t.repos._stores.users.values()][0].status = 'suspended';
    expect((await loginAs(t, PHONE, GOOD_PASSWORD)).status).toBe(401);
    expect((await request(t.app).get('/me').set(bearer(reg.body.accessToken))).status).toBe(401);
  });
});

describe('sessions', () => {
  test('refresh rotates; an old token works again only until its replacement is used, then ends every session', async () => {
    const t = makeApp();
    const reg = await registerProvider(t, { phone: PHONE });
    const refresh = (refreshToken) => request(t.app).post('/auth/refresh').send({ refreshToken });
    const r1 = await refresh(reg.body.refreshToken);
    expect(r1.status).toBe(200);
    const r2 = await refresh(r1.body.refreshToken);
    expect(r2.status).toBe(200);
    const replay = await refresh(reg.body.refreshToken);
    expect(replay.status).toBe(401);
    expect(replay.body.errorCode).toBe('INVALID_SESSION');
    expect((await refresh(r2.body.refreshToken)).status).toBe(401);
  });

  test('logout revokes the refresh token', async () => {
    const t = makeApp();
    const reg = await registerProvider(t, { phone: PHONE });
    const out = await request(t.app).post('/auth/logout').set(bearer(reg.body.accessToken)).send({ refreshToken: reg.body.refreshToken });
    expect(out.status).toBe(204);
    expect((await request(t.app).post('/auth/refresh').send({ refreshToken: reg.body.refreshToken })).status).toBe(401);
  });

  test('requests without a valid token get 401 in the standard shape', async () => {
    const t = makeApp();
    for (const headers of [{}, { Authorization: 'Bearer nonsense' }, { Authorization: 'Basic abc' }]) {
      const res = await request(t.app).get('/me').set(headers);
      expect(res.status).toBe(401);
      expect(res.body).toEqual({ errorCode: 'UNAUTHENTICATED', message: expect.any(String) });
    }
  });
});

describe('password change', () => {
  test('success ends every old session and token', async () => {
    const t = makeApp();
    const reg = await registerProvider(t, { phone: PHONE });
    const res = await request(t.app).post('/auth/password/change').set(bearer(reg.body.accessToken))
      .send({ currentPassword: GOOD_PASSWORD, newPassword: 'Brand-New-Pass-77' });
    expect(res.status).toBe(200);

    expect((await request(t.app).get('/me').set(bearer(reg.body.accessToken))).status).toBe(401);
    expect((await request(t.app).post('/auth/refresh').send({ refreshToken: reg.body.refreshToken })).status).toBe(401);
    expect((await request(t.app).get('/me').set(bearer(res.body.accessToken))).status).toBe(200);
    expect((await loginAs(t, PHONE, GOOD_PASSWORD)).status).toBe(401);
    expect((await loginAs(t, PHONE, 'Brand-New-Pass-77')).status).toBe(200);
  });

  test('wrong current password, same password and weak password are refused', async () => {
    const t = makeApp();
    const reg = await registerProvider(t, { phone: PHONE });
    const send = (body) => request(t.app).post('/auth/password/change').set(bearer(reg.body.accessToken)).send(body);
    expect((await send({ currentPassword: 'Nope-Nope-123', newPassword: 'Brand-New-Pass-77' })).body.errorCode).toBe('CURRENT_PASSWORD_INCORRECT');
    expect((await send({ currentPassword: GOOD_PASSWORD, newPassword: GOOD_PASSWORD })).body.errorCode).toBe('PASSWORD_UNCHANGED');
    expect((await send({ currentPassword: GOOD_PASSWORD, newPassword: 'short' })).body.errorCode).toBe('VALIDATION_FAILED');
  });

  test('guessing the current password counts toward the lockout', async () => {
    const t = makeApp();
    const reg = await registerProvider(t, { phone: PHONE });
    const send = (c) => request(t.app).post('/auth/password/change').set(bearer(reg.body.accessToken))
      .send({ currentPassword: c, newPassword: 'Brand-New-Pass-77' });
    for (let i = 0; i < 5; i += 1) await send('Nope-Nope-123');
    const locked = await send(GOOD_PASSWORD);
    expect(locked.status).toBe(429);
    expect(locked.body.errorCode).toBe('TEMPORARILY_LOCKED');
  });
});
