import request from 'supertest';
import { makeApp, fakeClock } from '../helpers/makeApp.js';
import {
  bearer, customerSignIn, registerProvider, makeAdmin, loginAs, GOOD_PASSWORD,
} from '../helpers/flows.js';

const PROFILE = {
  displayName: 'Ada Rapid Tow',
  description: 'We tow cars across Lagos at any hour.',
  categories: ['towing-recovery'],
  coverage: [{ city: 'lagos', areas: ['ikeja', 'lekki'] }],
  contactPhones: ['08031234567'],
  availability: { is24Hours: true, emergencyCallouts: true },
};
const put = (t, token, body) => request(t.app).put('/providers/me/profile').set(bearer(token)).send(body);
const get = (t, token) => request(t.app).get('/providers/me/profile').set(bearer(token));
const submit = (t, token) => request(t.app).post('/providers/me/profile/submit').set(bearer(token)).send({});

async function provider(t, opts) {
  const res = await registerProvider(t, opts);
  return res.body.accessToken;
}

describe('provider profile', () => {
  test('save a draft, read it back, replace it', async () => {
    const t = makeApp();
    const token = await provider(t);
    expect((await get(t, token)).status).toBe(404); // nothing yet

    const saved = await put(t, token, PROFILE);
    expect(saved.status).toBe(200);
    expect(saved.body).toMatchObject({
      displayName: 'Ada Rapid Tow', status: 'draft', accountType: 'artisan',
      contactPhones: ['+2348031234567'], availability: { is24Hours: true, emergencyCallouts: true, hours: [] },
    });
    expect((await get(t, token)).body.id).toBe(saved.body.id);

    const replaced = await put(t, token, { displayName: 'Ada Rapid Tow 2' }); // PUT replaces everything
    expect(replaced.body.id).toBe(saved.body.id);
    expect(replaced.body.categories).toEqual([]);
    expect(replaced.body.contactPhones).toEqual([]);
  });

  test('only providers can reach it: customers and admins get the same 404 as a missing route', async () => {
    const t = makeApp();
    const customer = (await customerSignIn(t)).body.accessToken;
    const admin = await makeAdmin(t);
    const adminToken = (await loginAs(t, admin.phone, GOOD_PASSWORD)).body.accessToken;
    for (const token of [customer, adminToken]) {
      for (const res of [await get(t, token), await put(t, token, PROFILE), await submit(t, token)]) {
        expect(res.status).toBe(404);
        expect(res.body).toEqual({ errorCode: 'NOT_FOUND', message: expect.any(String) });
      }
    }
    expect((await request(t.app).get('/providers/me/profile')).status).toBe(401);
  });

  test('each provider sees and changes only their own profile', async () => {
    const t = makeApp();
    const a = await provider(t, { phone: '08051112222' });
    const b = await provider(t, { phone: '08062223333' });
    await put(t, a, { ...PROFILE, displayName: 'Alpha Mechanics' });
    await put(t, b, { ...PROFILE, displayName: 'Bravo Mechanics' });
    expect((await get(t, a)).body.displayName).toBe('Alpha Mechanics');
    expect((await get(t, b)).body.displayName).toBe('Bravo Mechanics');
    expect([...t.repos._stores.profiles.values()]).toHaveLength(2);
  });

  test('owner, status and role cannot be set from the request', async () => {
    const t = makeApp();
    const token = await provider(t);
    for (const extra of [{ status: 'verified' }, { userId: 'someone-else' }, { role: 'admin' }]) {
      const res = await put(t, token, { ...PROFILE, ...extra });
      expect(res.status).toBe(400);
      expect(res.body.errorCode).toBe('VALIDATION_FAILED');
    }
  });

  test('data we never collect is refused before it reaches the profile', async () => {
    const t = makeApp();
    const token = await provider(t);
    const res = await put(t, token, { ...PROFILE, nin: '12345678901' });
    expect(res.status).toBe(400);
    expect(res.body.errorCode).toBe('FIELD_NOT_ACCEPTED');
  });

  test('bad input is refused in plain language without echoing it', async () => {
    const t = makeApp();
    const token = await provider(t);
    const res = await put(t, token, { ...PROFILE, categories: ['nothing-like-this-SECRETVALUE'] });
    expect(res.status).toBe(400);
    expect(res.body.message).toContain('categories');
    expect(JSON.stringify(res.body)).not.toContain('SECRETVALUE');
  });
});

describe('submitting for review', () => {
  test('an incomplete profile is refused and the message names what is missing', async () => {
    const t = makeApp();
    const token = await provider(t);
    await put(t, token, { displayName: 'Ada Rapid Tow' });
    const res = await submit(t, token);
    expect(res.status).toBe(400);
    expect(res.body.errorCode).toBe('PROFILE_INCOMPLETE');
    for (const f of ['categories', 'coverage', 'contactPhones', 'availability']) expect(res.body.message).toContain(f);
    expect((await get(t, token)).body.status).toBe('draft');
  });

  test('a complete profile goes to review; asking again changes nothing', async () => {
    const clock = fakeClock();
    const t = makeApp({}, { clock });
    const token = await provider(t);
    await put(t, token, PROFILE);
    const first = await submit(t, token);
    expect(first.status).toBe(200);
    expect(first.body.status).toBe('pending_review');
    expect(first.body.submittedAt).toBeTruthy();
    clock.advance(3600_000);
    const again = await submit(t, token);
    expect(again.body.status).toBe('pending_review');
    expect(again.body.submittedAt).toBe(first.body.submittedAt);
    expect(t.repos.auditModel.entries.filter((e) => e.action === 'provider.profile_submitted')).toHaveLength(1);
  });

  test('companies must give a CAC number; artisans need not', async () => {
    const t = makeApp();
    const corp = await provider(t, { phone: '08051112222', accountType: 'corporate' });
    await put(t, corp, PROFILE);
    const refused = await submit(t, corp);
    expect(refused.body.errorCode).toBe('PROFILE_INCOMPLETE');
    expect(refused.body.message).toContain('cacNumber');
    await put(t, corp, { ...PROFILE, cacNumber: 'RC123456' });
    expect((await submit(t, corp)).body.status).toBe('pending_review');

    const art = await provider(t, { phone: '08062223333', accountType: 'artisan' });
    await put(t, art, PROFILE);
    expect((await submit(t, art)).body.status).toBe('pending_review');
  });

  test('hours-based profiles need at least one opening time', async () => {
    const t = makeApp();
    const token = await provider(t);
    await put(t, token, { ...PROFILE, availability: { is24Hours: false, hours: [] } });
    expect((await submit(t, token)).body.message).toContain('availability');
    await put(t, token, { ...PROFILE, availability: { is24Hours: false, hours: [{ day: 1, open: '08:00', close: '17:00' }] } });
    expect((await submit(t, token)).body.status).toBe('pending_review');
  });
});

describe('edits after review', () => {
  const setStatus = (t, status) => { [...t.repos._stores.profiles.values()][0].status = status; };

  test('small edits keep a verified profile verified; changing the business identity sends it back', async () => {
    const t = makeApp();
    const token = await provider(t, { accountType: 'corporate' });
    await put(t, token, { ...PROFILE, cacNumber: 'RC123456' });
    setStatus(t, 'verified');

    const small = await put(t, token, { ...PROFILE, cacNumber: 'RC123456', description: 'New description.' });
    expect(small.body.status).toBe('verified');
    const renamed = await put(t, token, { ...PROFILE, cacNumber: 'RC123456', displayName: 'Totally New Name' });
    expect(renamed.body.status).toBe('pending_review');

    setStatus(t, 'verified');
    const newCac = await put(t, token, { ...PROFILE, cacNumber: 'RC999999', displayName: 'Totally New Name' });
    expect(newCac.body.status).toBe('pending_review');
  });

  test('a suspended profile cannot be changed or submitted', async () => {
    const t = makeApp();
    const token = await provider(t);
    await put(t, token, PROFILE);
    setStatus(t, 'suspended');
    for (const res of [await put(t, token, PROFILE), await submit(t, token)]) {
      expect(res.status).toBe(403);
      expect(res.body.errorCode).toBe('PROFILE_SUSPENDED');
    }
  });
});

describe('privacy and audit', () => {
  test('audit entries and logs hold no names, phones, descriptions or emails from the profile', async () => {
    const t = makeApp();
    const token = await provider(t, { phone: '08051112222' });
    await put(t, token, { ...PROFILE, contactEmail: 'ada.business@example.com', addressLine: '12 Allen Avenue', cacNumber: 'RC123456' });
    await submit(t, token);

    const entries = t.repos.auditModel.entries;
    const actions = entries.map((e) => e.action);
    expect(actions).toContain('provider.profile_saved');
    expect(actions).toContain('provider.profile_submitted');

    const haystack = `${t.lines.join('\n')}\n${JSON.stringify(entries)}`;
    for (const s of ['Ada Rapid Tow', 'We tow cars', '8031234567', 'ada.business@example.com', '12 Allen Avenue', 'RC123456']) {
      expect([s, haystack.includes(s)]).toEqual([s, false]);
    }
    const saved = entries.find((e) => e.action === 'provider.profile_saved');
    expect(saved.meta).toEqual({ categories: 1, areas: 1, backToReview: false });
  });
});

describe('public reference lists', () => {
  test('categories and areas are public, cacheable, and cover Lagos and Abuja', async () => {
    const t = makeApp();
    const cats = await request(t.app).get('/categories');
    expect(cats.status).toBe(200);
    expect(cats.headers['cache-control']).toContain('public');
    expect(cats.body.categories.map((c) => c.slug)).toEqual(expect.arrayContaining(['towing-recovery', 'ambulance', 'gov-police', 'security-guards']));

    const areas = await request(t.app).get('/areas');
    expect(areas.status).toBe(200);
    expect(areas.body.cities.map((c) => c.slug)).toEqual(['lagos', 'abuja']);
    expect(areas.body.cities[0].areas.map((a) => a.slug)).toContain('ikeja');
  });
});
