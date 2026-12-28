import request from 'supertest';
import { makeApp, fakeClock } from '../helpers/makeApp.js';
import {
  bearer, customerSignIn, registerProvider, makeAdmin, loginAs, GOOD_PASSWORD,
} from '../helpers/flows.js';

const PROFILE = {
  displayName: 'Ada Rapid Tow', description: 'We tow cars across Lagos at any hour.', categories: ['towing-recovery'],
  coverage: [{ city: 'lagos', areas: ['ikeja'] }], contactPhones: ['08031234567'], availability: { is24Hours: true },
};

async function setup(opts = {}) {
  const t = makeApp({}, opts);
  const admin = await makeAdmin(t);
  const adminToken = (await loginAs(t, admin.phone, GOOD_PASSWORD)).body.accessToken;
  const prov = await registerProvider(t, { phone: '08051112222' });
  const providerToken = prov.body.accessToken;
  const saved = await request(t.app).put('/providers/me/profile').set(bearer(providerToken)).send(PROFILE);
  await request(t.app).post('/providers/me/profile/submit').set(bearer(providerToken)).send({});
  const id = saved.body.id;
  const A = (method, path, body) => {
    const r = request(t.app)[method](path).set(bearer(adminToken));
    return body === undefined ? r : r.send(body);
  };
  const P = (method, path, body) => {
    const r = request(t.app)[method](path).set(bearer(providerToken));
    return body === undefined ? r : r.send(body);
  };
  return { t, admin, adminToken, providerToken, id, A, P };
}

describe('admin: reviewing providers', () => {
  test('the queue shows submitted profiles; the detail shows the private login phone for the verification call', async () => {
    const { A, id } = await setup();
    const queue = await A('get', '/admin/providers');
    expect(queue.status).toBe(200);
    expect(queue.body.items).toEqual([expect.objectContaining({ id, displayName: 'Ada Rapid Tow', status: 'pending_review', cities: ['lagos'] })]);
    expect(queue.body.nextCursor).toBeNull();
    expect(JSON.stringify(queue.body)).not.toContain('8051112222'); // the list never shows phones

    const detail = await A('get', `/admin/providers/${id}`);
    expect(detail.status).toBe(200);
    expect(detail.body).toMatchObject({ id, status: 'pending_review', loginPhone: '+2348051112222', contactPhones: ['+2348031234567'] });
  });

  test('approve: becomes verified, records who and how; the provider sees it', async () => {
    const { A, P, id, admin, t } = await setup();
    const res = await A('post', `/admin/providers/${id}/approve`, { method: 'phone_call' });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('verified');
    expect(res.body.verifiedAt).toBeTruthy();
    expect((await P('get', '/providers/me/profile')).body.status).toBe('verified');
    const stored = [...t.repos._stores.profiles.values()][0];
    expect(stored).toMatchObject({ verifiedBy: admin.user.id, verificationMethod: 'phone_call' });
    expect((await A('get', '/admin/providers')).body.items).toEqual([]); // leaves the queue
    expect((await A('get', '/admin/providers?status=verified')).body.items).toHaveLength(1);
  });

  test('reject: back to draft with a reason the provider can read, then they fix it and resubmit', async () => {
    const { A, P, id } = await setup();
    const res = await A('post', `/admin/providers/${id}/reject`, { reason: 'cannot_verify' });
    expect(res.body.status).toBe('draft');
    const own = (await P('get', '/providers/me/profile')).body;
    expect(own).toMatchObject({ status: 'draft', reviewReason: 'cannot_verify' });
    expect(own.reviewMessage).toContain('could not verify');

    expect((await P('post', '/providers/me/profile/submit', {})).body.status).toBe('pending_review');
    expect((await P('get', '/providers/me/profile')).body.reviewReason).toBeNull();
  });

  test('suspend blocks the provider; reinstate sends the profile back to review', async () => {
    const { A, P, id } = await setup();
    await A('post', `/admin/providers/${id}/approve`, { method: 'cac_checked' });
    expect((await A('post', `/admin/providers/${id}/suspend`, { reason: 'complaint' })).body.status).toBe('suspended');
    const blocked = await P('put', '/providers/me/profile', PROFILE);
    expect(blocked.status).toBe(403);
    expect(blocked.body.errorCode).toBe('PROFILE_SUSPENDED');
    expect((await P('get', '/providers/me/profile')).body.reviewMessage).toContain('complaint');

    const back = await A('post', `/admin/providers/${id}/reinstate`, {});
    expect(back.body.status).toBe('pending_review');
    expect((await P('put', '/providers/me/profile', PROFILE)).status).toBe(200);
  });

  test('moves that do not fit the current state are refused with a plain 409', async () => {
    const { A, id } = await setup();
    await A('post', `/admin/providers/${id}/approve`, { method: 'phone_call' });
    for (const [action, body] of [['approve', { method: 'phone_call' }], ['reject', { reason: 'incomplete' }], ['reinstate', {}]]) {
      const res = await A('post', `/admin/providers/${id}/${action}`, body);
      expect([action, res.status, res.body.errorCode]).toEqual([action, 409, 'INVALID_STATE']);
    }
  });

  test('the full state table: a profile can only be moved from the states each action allows', async () => {
    const { t, A, id } = await setup();
    const status = () => [...t.repos._stores.profiles.values()][0].status;
    const attempt = async (action) => {
      const body = { approve: { method: 'phone_call' }, reject: { reason: 'incomplete' }, suspend: { reason: 'complaint' }, reinstate: {} }[action];
      return (await A('post', `/admin/providers/${id}/${action}`, body)).status;
    };
    // [state the profile is in, action, expected HTTP status]
    const table = [
      ['draft', 'approve', 409], ['draft', 'reject', 409], ['draft', 'suspend', 200], ['suspended', 'suspend', 409],
      ['suspended', 'approve', 409], ['suspended', 'reject', 409], ['suspended', 'reinstate', 200],
      ['draft', 'reinstate', 409], ['pending_review', 'reinstate', 409], ['verified', 'reinstate', 409],
      ['verified', 'approve', 409], ['verified', 'reject', 409], ['verified', 'suspend', 200],
      ['pending_review', 'approve', 200], ['pending_review', 'reject', 200], ['pending_review', 'suspend', 200],
    ];
    for (const [from, action, expected] of table) {
      t.repos._stores.profiles.values().next().value.status = from;
      const before = status();
      const got = await attempt(action);
      expect([`${from} + ${action}`, got]).toEqual([`${from} + ${action}`, expected]);
      if (expected === 409) expect(status()).toBe(before); // refused means untouched
    }
  });

  test('unknown and malformed ids are the same 404; bad input is refused without echoing it', async () => {
    const { A, id } = await setup();
    for (const bad of ['0'.repeat(24), 'not-an-id', '12345']) {
      const res = await A('get', `/admin/providers/${bad}`);
      expect([bad, res.status, res.body.errorCode]).toEqual([bad, 404, 'NOT_FOUND']);
      expect((await A('post', `/admin/providers/${bad}/approve`, { method: 'phone_call' })).status).toBe(404);
    }
    const noMethod = await A('post', `/admin/providers/${id}/approve`, {});
    expect(noMethod.status).toBe(400);
    const badReason = await A('post', `/admin/providers/${id}/reject`, { reason: 'because-I-said-so-SECRET' });
    expect(badReason.status).toBe(400);
    expect(JSON.stringify(badReason.body)).not.toContain('SECRET');
    expect((await A('post', `/admin/providers/${id}/approve`, { method: 'phone_call', status: 'verified' })).status).toBe(400);
  });

  test('only admins can do any of this; everyone else gets 401 or the usual 404', async () => {
    const { t, id, providerToken } = await setup();
    const customer = (await customerSignIn(t)).body.accessToken;
    const calls = [
      ['get', '/admin/providers'], ['get', `/admin/providers/${id}`], ['get', '/admin/audit'],
      ['post', `/admin/providers/${id}/approve`], ['post', `/admin/providers/${id}/reject`],
      ['post', `/admin/providers/${id}/suspend`], ['post', `/admin/providers/${id}/reinstate`],
    ];
    for (const [method, path] of calls) {
      for (const token of [providerToken, customer]) {
        const res = await request(t.app)[method](path).set(bearer(token)).send({ method: 'phone_call', reason: 'other' });
        expect([method, path, res.status]).toEqual([method, path, 404]);
      }
      expect((await request(t.app)[method](path).send({})).status).toBe(401);
    }
    expect([...t.repos._stores.profiles.values()][0].status).toBe('pending_review'); // nothing changed
  });

  test('list paging and filters', async () => {
    const { t, A } = await setup();
    for (const phone of ['08062223333', '08073334444']) {
      const p = await registerProvider(t, { phone });
      await request(t.app).put('/providers/me/profile').set(bearer(p.body.accessToken)).send({ ...PROFILE, displayName: `Biz ${phone}` });
      await request(t.app).post('/providers/me/profile/submit').set(bearer(p.body.accessToken)).send({});
    }
    const first = await A('get', '/admin/providers?limit=2');
    expect(first.body.items).toHaveLength(2);
    expect(first.body.nextCursor).toBeTruthy();
    const second = await A('get', `/admin/providers?limit=2&cursor=${first.body.nextCursor}`);
    expect(second.body.items).toHaveLength(1);
    expect(second.body.nextCursor).toBeNull();
    expect((await A('get', '/admin/providers?status=all')).body.items).toHaveLength(3);
    expect((await A('get', '/admin/providers?status=nonsense')).status).toBe(400);
    expect((await A('get', '/admin/providers?cursor=garbage')).status).toBe(400);
    expect((await A('get', '/admin/providers?surprise=1')).status).toBe(400);
  });
});

describe('admin: audit trail and viewer', () => {
  test('every admin action is audited with codes only, and viewing a detail is audited too', async () => {
    const { A, id, admin, t } = await setup();
    await A('get', `/admin/providers/${id}`);
    await A('post', `/admin/providers/${id}/reject`, { reason: 'incomplete' });
    const entries = t.repos.auditModel.entries;
    const viewed = entries.find((e) => e.action === 'admin.provider_viewed');
    const rejected = entries.find((e) => e.action === 'admin.provider_rejected');
    expect(viewed).toMatchObject({ actorRole: 'admin', actorRef: admin.user.id, targetRef: id });
    expect(rejected.meta).toEqual({ from: 'pending_review', to: 'draft', reason: 'incomplete' });
  });

  test('the viewer lists newest first, filters, pages, and never shows personal data or the hashed IP', async () => {
    const clock = fakeClock();
    const { A, id, t } = await setup({ clock });
    clock.advance(1000);
    await A('get', `/admin/providers/${id}`);
    await A('post', `/admin/providers/${id}/approve`, { method: 'phone_call' });

    const all = await A('get', '/admin/audit?limit=3');
    expect(all.status).toBe(200);
    expect(all.body.entries).toHaveLength(3);
    expect(all.body.nextCursor).toBeTruthy();
    expect(all.body.entries[0].action).toBe('admin.provider_approved');
    const more = await A('get', `/admin/audit?limit=100&cursor=${all.body.nextCursor}`);
    expect(more.body.entries.length).toBeGreaterThan(0);
    expect(more.body.entries.map((e) => e.id)).not.toContain(all.body.entries[0].id);

    const approvals = await A('get', '/admin/audit?action=admin.provider_approved');
    expect(approvals.body.entries).toHaveLength(1);
    expect(approvals.body.entries[0].meta).toEqual({ from: 'pending_review', to: 'verified', method: 'phone_call' });
    const byRole = await A('get', '/admin/audit?actorRole=admin');
    expect(byRole.body.entries.every((e) => e.actorRole === 'admin')).toBe(true);

    const everything = JSON.stringify((await A('get', '/admin/audit?limit=100')).body);
    for (const s of ['8051112222', '8031234567', 'Ada Rapid Tow', 'ipHash', '127.0.0.1']) {
      expect([s, everything.includes(s)]).toEqual([s, false]);
    }
    expect(t.repos.auditModel.entries.length).toBeGreaterThan(5);
  });

  test('viewer filters are validated', async () => {
    const { A } = await setup();
    for (const q of ['action=Bad%20Action', 'actorRole=root', 'from=yesterday', 'limit=0', 'limit=1000', 'x=1']) {
      expect([q, (await A('get', `/admin/audit?${q}`)).status]).toEqual([q, 400]);
    }
    expect((await A('get', '/admin/audit?from=2026-12-01T00:00:00Z&to=2027-01-01T00:00:00Z')).status).toBe(200);
  });

  test('logs from admin actions hold no personal data', async () => {
    const { A, id, t } = await setup();
    await A('get', `/admin/providers/${id}`);
    await A('post', `/admin/providers/${id}/approve`, { method: 'phone_call' });
    const logs = t.lines.join('\n');
    for (const s of ['8051112222', '8031234567', 'Ada Rapid Tow', 'We tow cars']) expect(logs.includes(s)).toBe(false);
  });
});
