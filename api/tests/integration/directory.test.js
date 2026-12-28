import request from 'supertest';
import { makeApp, fakeClock } from '../helpers/makeApp.js';
import { makeAdmin, loginAs, bearer, GOOD_PASSWORD } from '../helpers/flows.js';
import { LISTING } from '../helpers/samples.js';
import { verifiedProvider } from '../helpers/verified.js';

const admin = async (t) => bearer((await loginAs(t, (await makeAdmin(t)).phone, GOOD_PASSWORD)).body.accessToken);

describe('public search', () => {
  test('shows verified providers only, and never private fields', async () => {
    const t = makeApp();
    const p = await verifiedProvider(t, { cacNumber: 'RC123456' });
    const res = await request(t.app).get('/providers?category=towing-recovery&city=lagos&area=ikeja');
    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(1);
    expect(Object.keys(res.body.items[0]).sort()).toEqual(['accountType', 'addressLine', 'availability', 'categories', 'contactEmail',
      'contactPhones', 'coverage', 'description', 'displayName', 'id', 'isDemo', 'kind', 'openNow']);
    expect((await request(t.app).get(`/providers/${p.id}`)).body.displayName).toBe('Ada Rapid Tow');

    for (const status of ['draft', 'pending_review', 'suspended']) {
      await t.repos.profileRepo.setStatus(p.id, status);
      expect((await request(t.app).get('/providers')).body.items).toEqual([]);
      expect((await request(t.app).get(`/providers/${p.id}`)).status).toBe(404);
    }
  });

  test('open now uses Nigerian time, not the server clock', async () => {
    const clock = fakeClock('2026-12-20T23:30:00Z'); // Sunday 23:30 UTC is already Monday 00:30 in Lagos
    const t = makeApp({}, { clock });
    await verifiedProvider(t, { availability: { is24Hours: false, hours: [{ day: 1, open: '00:00', close: '02:00' }] } });
    const search = async () => (await request(t.app).get('/providers?openNow=true')).body.items;
    expect((await search())[0].openNow).toBe(true);
    clock.advance(2 * 3600_000);
    expect(await search()).toEqual([]);
    expect((await request(t.app).get('/providers')).body.items[0].openNow).toBe(false);
  });

  test.each(['category=vehicle-help', 'city=accra', 'area=ikeja', 'city=abuja&area=ikeja', 'openNow=maybe', 'cursor=x', 'limit=500', 'name=x', 'city[$ne]=x'])(
    'refuses a bad filter: %s', async (q) => {
      expect((await request(makeApp().app).get(`/providers?${q}`)).status).toBe(400);
    },
  );
});

describe('government listings', () => {
  test('an admin adds, edits, hides and shows one; the public sees it at once; all of it is audited', async () => {
    const t = makeApp();
    const auth = await admin(t);
    const made = await request(t.app).post('/admin/listings').set(auth).send(LISTING);
    expect(made.status).toBe(201);
    expect(made.body.contactPhones).toEqual(['112', '012345678']);
    const { id } = made.body;
    const found = async () => (await request(t.app).get('/providers?category=gov-police')).body.items;
    expect(await found()).toMatchObject([{ kind: 'listing', displayName: 'Demo Police Desk' }]);

    await request(t.app).put(`/admin/listings/${id}`).set(auth).send({ ...LISTING, displayName: 'New Name' });
    expect((await found())[0].displayName).toBe('New Name');
    expect((await request(t.app).post(`/admin/listings/${id}/hide`).set(auth).send({})).body.visible).toBe(false);
    expect(await found()).toEqual([]);
    expect((await request(t.app).post(`/admin/listings/${id}/hide`).set(auth).send({})).status).toBe(409);
    await request(t.app).post(`/admin/listings/${id}/show`).set(auth).send({});
    expect(await found()).toHaveLength(1);
    expect(t.repos.auditModel.entries.filter((e) => e.targetRef === id).map((e) => e.action)).toEqual(
      ['admin.listing_created', 'admin.listing_updated', 'admin.listing_hidden', 'admin.listing_shown'],
    );
  });

  test('listings and providers cannot be reached through each other', async () => {
    const t = makeApp();
    const auth = await admin(t);
    const p = await verifiedProvider(t);
    const { id } = (await request(t.app).post('/admin/listings').set(auth).send(LISTING)).body;
    expect((await request(t.app).get('/admin/providers?status=all').set(auth)).body.items.map((x) => x.id)).toEqual([p.id]);
    expect((await request(t.app).get(`/admin/providers/${id}`).set(auth)).status).toBe(404);
    expect((await request(t.app).post(`/admin/providers/${id}/suspend`).set(auth).send({ reason: 'other' })).status).toBe(404);
    expect((await request(t.app).put(`/admin/listings/${p.id}`).set(auth).send(LISTING)).status).toBe(404);
    expect((await request(t.app).post(`/admin/listings/${p.id}/hide`).set(auth).send({})).status).toBe(404);
  });

  test.each([
    ['no phone', { contactPhones: [] }], ['bad phone', { contactPhones: ['12'] }], ['no category', { categories: [] }],
    ['no area', { coverage: [] }], ['a CAC number', { cacNumber: 'RC123456' }], ['a status', { status: 'draft' }],
  ])('refuses a listing with %s', async (_, over) => {
    const t = makeApp();
    expect((await request(t.app).post('/admin/listings').set(await admin(t)).send({ ...LISTING, ...over })).status).toBe(400);
  });
});
