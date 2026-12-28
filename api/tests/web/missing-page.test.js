import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { bearer } from '../helpers/flows.js';
import { FULL_PROFILE, LISTING, REQUEST } from '../helpers/samples.js';
import { verifiedProvider } from '../helpers/verified.js';
import { text, WEB_DIR } from './harness.js';
import { adminSession, newApp, openPage, pageAs, submit } from './helpers.js';

const KIND = 'kidnapped-missing';

test('with no responder it says so and sends nobody to a dead end; police numbers are shown', async () => {
  const t = newApp();
  const { session } = await adminSession(t);
  await request(t.app).post('/admin/listings').set(bearer(session.accessToken)).send(LISTING);
  const page = await openPage('missing.html', { app: t.app });
  expect(text(page.$('ask-text'))).toContain('would reach nobody');
  expect(page.$('ask').hidden).toBe(true);
  expect(text(page.$('police'))).toContain('Demo Police Desk');
});

test('with a responder it opens the request form with a warning, and the request reaches them', async () => {
  const t = newApp();
  const p = await verifiedProvider(t, { categories: [KIND] });
  const page = await openPage('missing.html', { app: t.app });
  expect(page.$('ask').hidden).toBe(false);
  const href = page.$('ask').getAttribute('href');
  const form = await openPage('request.html', { app: t.app, search: href.slice(href.indexOf('?')) });
  expect(form.$('category').value).toBe(KIND);
  expect(form.$('serious').hidden).toBe(false);
  form.$('category').value = 'towing-recovery';
  form.$('category').dispatchEvent(new form.win.Event('change'));
  expect(form.$('serious').hidden).toBe(true);
  const sent = await request(t.app).post('/requests').send({ ...REQUEST, category: KIND });
  expect((await request(t.app).get('/providers/me/requests').set(p.auth)).body.open).toHaveLength(1);
  const track = await openPage('track.html', { app: t.app, hash: `#${sent.body.token}` });
  expect(text(track.$('request'))).toContain('does not reach the police');
});

test('the advice and the notice maker still work when the server is down, and nothing typed is sent', async () => {
  const calls = [];
  const page = await openPage('missing.html', { app: null, fetchFn: async (...a) => { calls.push(a); throw new TypeError('offline'); } });
  expect(text(page.$('ask-text'))).toContain('call 112');
  const before = calls.length;
  submit(page.$('notice-form'));
  expect(text(page.$('notice'))).toContain('name of the missing person');
  for (const [id, v] of [['m-name', 'Demo Person'], ['m-where', 'Ikeja'], ['m-when', 'Monday'], ['m-phone', '08030000000']]) page.$(id).value = v;
  submit(page.$('notice-form'));
  expect(page.$('m-text').value).toBe('MISSING PERSON: Demo Person\nLast seen: Ikeja, Monday\nIf you have seen them, please call 08030000000 or 112.\nPlease do not put yourself in danger.');
  expect(decodeURIComponent(page.$('m-send').getAttribute('href'))).toContain('Demo Person');
  expect(calls).toHaveLength(before);
});

test('a verified provider who adds this service goes back to staff for review; other changes do not', async () => {
  const t = newApp();
  const p = await verifiedProvider(t);
  const save = async (categories) => (await request(t.app).put('/providers/me/profile').set(p.auth).send({ ...FULL_PROFILE, categories })).body.status;
  expect(await save(['towing-recovery', 'auto-mechanic'])).toBe('verified');
  expect(await save(['towing-recovery', KIND])).toBe('pending_review');
  await t.repos.profileRepo.setStatus(p.id, 'verified');
  expect(await save([KIND])).toBe('verified');
});

test('the logo, the BangaSOS button and the owner line are on every page; staff are not offered BangaSOS', async () => {
  for (const file of fs.readdirSync(WEB_DIR).filter((f) => f.endsWith('.html'))) {
    const html = fs.readFileSync(path.join(WEB_DIR, file), 'utf8');
    expect(html).toContain('<p>Banga SOS Emergency System</p><p class="credit">A product of Frankiecode Solutions LTD, <a href="https://www.frankiecode.org.ng">');
    expect(html).toContain('id="bar-sos"');
  }
  for (const img of ['logo.svg', 'icon.svg', 'logo-wide.svg', 'logo-wide-blue.svg', 'icon-180.png']) expect(fs.existsSync(path.join(WEB_DIR, 'img', img))).toBe(true);
  const t = newApp();
  const { session } = await adminSession(t);
  expect((await pageAs('missing.html', t, session)).$('bar-sos').hidden).toBe(true);
  expect((await openPage('missing.html', { app: t.app })).$('bar-sos').hidden).toBe(false);
});
