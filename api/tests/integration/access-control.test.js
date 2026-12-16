import fs from 'node:fs';
import request from 'supertest';
import { makeApp } from '../helpers/makeApp.js';

const openapi = fs.readFileSync(new URL('../../src/docs/openapi.yaml', import.meta.url), 'utf8');

// Extend this table in every phase. As roles arrive, add tokens per role and
// assert 401/404 for anyone outside a route's access level.
const ROLES = ['anonymous'];

function actualRoutes(app) {
  const stack = (app._router ?? app.router)?.stack ?? [];
  return stack.filter((l) => l.route).flatMap((l) =>
    Object.keys(l.route.methods).map((m) => `${m} ${l.route.path}`));
}

describe('access control', () => {
  const { app } = makeApp({}, { dbReady: true });
  const policy = app.locals.routePolicy;

  test('every route that exists is declared with an access level (nothing open by accident)', () => {
    const declared = policy.map((r) => `${r.method} ${r.path}`).sort();
    expect(actualRoutes(app).sort()).toEqual(declared);
    for (const r of policy) expect(['public', 'customer', 'provider', 'admin']).toContain(r.access);
  });

  test('every route is documented in OpenAPI', () => {
    for (const r of policy) expect(openapi).toContain(`  ${r.path}:`);
  });

  test.each(ROLES)('as %s: public routes answer and non-public routes are closed', async () => {
    for (const r of policy) {
      const res = await request(app)[r.method](r.path);
      if (r.access === 'public') expect([200, 503]).toContain(res.status);
      else expect([401, 404]).toContain(res.status);
    }
  });
});
