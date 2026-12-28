import request from 'supertest';
import { makeApp } from '../helpers/makeApp.js';
import { GOOD_PASSWORD, bearer, loginAs, makeAdmin } from '../helpers/flows.js';

const adminOnly = (route) => route('get', '/__t/admin', ['admin'], (req, res) => res.json({ ok: true }));

describe('admin accounts', () => {
  test('a temporary password must be changed before anything else works', async () => {
    const t = makeApp({}, { extraRoutes: adminOnly });
    const { phone } = await makeAdmin(t, { mustChangePassword: true });
    const login = await loginAs(t, phone, GOOD_PASSWORD);
    expect(login.status).toBe(200);
    expect(login.body.user.mustChangePassword).toBe(true);
    const token = login.body.accessToken;

    expect((await request(t.app).get('/me').set(bearer(token))).status).toBe(200);
    const blocked = await request(t.app).get('/__t/admin').set(bearer(token));
    expect(blocked.status).toBe(403);
    expect(blocked.body.errorCode).toBe('PASSWORD_CHANGE_REQUIRED');

    const change = await request(t.app).post('/auth/password/change').set(bearer(token))
      .send({ currentPassword: GOOD_PASSWORD, newPassword: 'Brand-New-Pass-77' });
    expect(change.status).toBe(200);
    expect(change.body.user.mustChangePassword).toBe(false);
    expect((await request(t.app).get('/__t/admin').set(bearer(change.body.accessToken))).status).toBe(200);
  });

  test('there is no public way to become an admin', async () => {
    const t = makeApp();
    const res = await request(t.app).post('/auth/register/provider').send({
      phone: '08051112222', code: '123456', password: GOOD_PASSWORD, accountType: 'artisan', role: 'admin' });
    expect(res.status).toBe(400);
    expect(res.body.errorCode).toBe('VALIDATION_FAILED');
    expect([...t.repos._stores.users.values()].some((u) => u.role === 'admin')).toBe(false);
  });
});
