import fs from 'node:fs';
import request from 'supertest';
import { FULL_PROFILE, REQUEST, LISTING } from '../helpers/samples.js';
import { makeApp } from '../helpers/makeApp.js';
import { customerSignIn, registerProvider, makeAdmin, loginAs, GOOD_PASSWORD, bearer } from '../helpers/flows.js';

const openapi = fs.readFileSync(new URL('../../src/docs/openapi.yaml', import.meta.url), 'utf8');

// Test-only routes, one per access level, so the role rules are exercised even before later phases add real ones.
const testRoutes = (route) => {
  const ok = (req, res) => res.json({ ok: true });
  route('get', '/__t/customer', ['customer'], ok);
  route('get', '/__t/provider', ['provider'], ok);
  route('get', '/__t/admin', ['admin'], ok);
  route('get', '/__t/staff', ['provider', 'admin'], ok);
  route('get', '/__t/any', 'authenticated', ok);
};

function actualRoutes(app) {
  const stack = (app._router ?? app.router)?.stack ?? [];
  return stack.filter((l) => l.route).flatMap((l) => Object.keys(l.route.methods).map((m) => `${m} ${l.route.path}`));
}

describe('access control', () => {
  const t = makeApp({ HELP_REQUEST_LIMIT_PER_MIN: '1000', RATE_LIMIT_PER_MIN: '10000' }, { dbReady: true, extraRoutes: testRoutes });
  const policy = t.app.locals.routePolicy;
  const tokens = {};

  beforeAll(async () => {
    tokens.customer = (await customerSignIn(t)).body.accessToken;
    tokens.provider = (await registerProvider(t)).body.accessToken;
    const admin = await makeAdmin(t);
    tokens.admin = (await loginAs(t, admin.phone, GOOD_PASSWORD)).body.accessToken;
    // Give the provider a profile, so a 404 for them can only mean "wrong role", never "no data yet".
    const saved = await request(t.app).put('/providers/me/profile').set(bearer(tokens.provider)).send(FULL_PROFILE);
    tokens.profileId = saved.body.id;
    // Verified, so public pages and the request inbox have something real behind every :id.
    await t.repos.profileRepo.setStatus(tokens.profileId, 'verified');
    await request(t.app).post('/requests').send(REQUEST);
    [tokens.requestId] = [...t.repos._stores.requests.keys()];
    const customer = (await t.repos.userRepo.findByPhone('+2348031234567')).id;
    const person = (userId) => ({ userId, name: 'Demo', joinedAt: new Date(), checkedInAt: null });
    tokens.circleId = (await t.repos.circleRepo.create({ name: 'Demo', ownerId: customer, members: [person(customer), person('friend')], createdAt: new Date() })).id;
    tokens.alertId = (await t.repos.alertRepo.createIfNone({ userId: 'friend', circleIds: [tokens.circleId], note: '', createdAt: new Date(), purgeAt: new Date() })).created.id;
    tokens.listingId = (await request(t.app).post('/admin/listings').set(bearer(tokens.admin)).send(LISTING)).body.id;
  });

  test('every route that exists is declared with an access level (nothing open by accident)', () => {
    expect(actualRoutes(t.app).sort()).toEqual(policy.map((r) => `${r.method} ${r.path}`).sort());
    for (const r of policy) {
      const valid = r.access === 'public' || r.access === 'authenticated'
        || (Array.isArray(r.access) && r.access.length > 0 && r.access.every((x) => ['customer', 'provider', 'admin'].includes(x)));
      expect(valid).toBe(true);
    }
  });

  test('every real route is documented in OpenAPI', () => {
    for (const r of policy.filter((x) => !x.path.startsWith('/__t/'))) expect(openapi).toContain(`  ${r.path.replace(/:(\w+)/g, '{$1}')}:`);
  });

  test('every route, as every kind of caller, behaves as its access level says', async () => {
    const callers = ['anonymous', 'customer', 'provider', 'admin'];
    const closed = [];
    for (const r of policy) {
      for (const who of callers) {
        const id = r.path.includes('/me/circles/') ? tokens.circleId : r.path.includes('/circle-alerts/') ? tokens.alertId : r.path.includes('/requests/') ? tokens.requestId : r.path.includes('/listings/') ? tokens.listingId : tokens.profileId;
        const path = r.path.replace(':id', id);
        let req = request(t.app)[r.method](path);
        if (who !== 'anonymous') req = req.set(bearer(tokens[who]));
        const res = await (r.method === 'get' ? req : req.send({}));
        const label = `${who} ${r.method.toUpperCase()} ${r.path} -> ${res.status}`;

        if (r.access === 'public') {
          expect([200, 202, 400]).toContain(res.status);
        } else if (who === 'anonymous') {
          expect([label, res.status]).toEqual([label, 401]);
          expect(res.body.errorCode).toBe('UNAUTHENTICATED');
        } else if (r.access === 'authenticated' || r.access.includes(who)) {
          expect([label, [401, 403, 404].includes(res.status)]).toEqual([label, false]);
        } else {
          // outside the role's area: the same 404 as a route that does not exist
          expect([label, res.status]).toEqual([label, 404]);
          expect(res.body).toEqual({ errorCode: 'NOT_FOUND', message: expect.any(String) });
          closed.push(label);
        }
      }
    }
    expect(closed.length).toBeGreaterThan(0);
  });
});
