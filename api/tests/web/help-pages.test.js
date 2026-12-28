import request from 'supertest';
import { bearer, customerSignIn } from '../helpers/flows.js';
import { REQUEST } from '../helpers/samples.js';
import { verifiedProvider } from '../helpers/verified.js';
import { text } from './harness.js';
import { newApp, pageAs, adminSession, openPage, submit, waitFor } from './helpers.js';

const choose = (page, id, value) => { page.$(id).value = value; page.$(id).dispatchEvent(new page.win.Event('change', { bubbles: true })); };
const app = () => newApp({ HELP_REQUEST_LIMIT_PER_MIN: '1000' });

async function sendRequest(t, extra = {}) {
  const page = await openPage('request.html', { app: t.app, ...extra });
  choose(page, 'category', REQUEST.category);
  choose(page, 'city', 'lagos');
  page.$('area').value = 'ikeja';
  page.$('phone').value = REQUEST.phone;
  page.$('landmark').value = REQUEST.landmark;
  submit(page.$('request-form'));
  await waitFor(() => page.navigations.length || !page.$('notice').hidden, 'an answer');
  return page;
}

test('search: filters results, offers call and request, and says 112 when nobody matches', async () => {
  const t = app();
  const p = await verifiedProvider(t);
  const page = await openPage('index.html', { app: t.app });
  const card = page.$('results').firstChild;
  expect(card.querySelector('a.btn-call').getAttribute('href')).toBe('tel:+2348051112222');
  expect(card.querySelector('a.btn-quiet').getAttribute('href')).toContain(`request.html?provider=${p.id}`);
  expect(page.$('q-area').disabled).toBe(true);
  choose(page, 'q-city', 'abuja');
  submit(page.$('search-form'));
  await waitFor(() => page.$('results').children.length === 0, 'no results');
  expect(text(page.$('count'))).toContain('call 112');
});

test('hostile provider text is shown as text on every public page', async () => {
  const t = app();
  const p = await verifiedProvider(t);
  await t.repos.profileRepo.setStatus(p.id, 'verified', { displayName: '<img src=x onerror=alert(1)>', description: '<script>x</script>' });
  for (const args of [['index.html', {}], ['service.html', { search: `?id=${p.id}` }]]) {
    const page = await openPage(args[0], { app: t.app, ...args[1] });
    expect(page.doc.querySelector('main img:not(.banga-logo), main script')).toBeNull();
    expect(text(page.doc.body)).toContain('<img src=x');
  }
});

test('the whole journey: guest sends, provider accepts in the inbox, guest sees who, provider finishes', async () => {
  const t = app();
  const p = await verifiedProvider(t);
  const sent = await sendRequest(t);
  const [, hash] = sent.navigations[0].split('#');
  expect(sent.navigations[0]).toMatch(/^track\.html#/);

  const open = { app: t.app, hash: `#${hash}` };
  let track = await openPage('track.html', open);
  expect(text(track.$('state'))).toBe('Waiting for a provider');
  expect(track.$('call-list').children).toHaveLength(1);

  const inbox = await pageAs('inbox.html', t, p.session);
  expect(text(inbox.$('open'))).not.toContain('bridge');
  expect(inbox.doc.title).toMatch(/^\(1\)/);
  inbox.doc.querySelector('[data-action="accept"]').click();
  await waitFor(() => inbox.$('accepted').children.length, 'the accepted card');
  expect(inbox.$('accepted').querySelector('a.btn-call').getAttribute('href')).toBe('tel:+2348037654321');
  expect(text(inbox.$('accepted'))).toContain('Under the bridge');

  track = await openPage('track.html', open);
  expect(text(track.$('request'))).toContain('Ada Rapid Tow');
  expect(track.$('call-section').hidden).toBe(true);

  inbox.doc.querySelector('[data-action="complete"]').click();
  await waitFor(() => inbox.$('closed').children.length, 'the finished row');
  expect(text(inbox.$('closed'))).toContain('Finished');
});

test('a request to one provider can be offered to everyone, then cancelled after a confirmation', async () => {
  const t = app();
  const p = await verifiedProvider(t);
  const sent = await sendRequest(t, { search: `?provider=${p.id}` });
  const track = await openPage('track.html', { app: t.app, hash: `#${sent.navigations[0].split('#')[1]}` });
  track.$('widen').click();
  await waitFor(() => !track.$('widen'), 'the wider offer');
  expect(track.$('cancel-confirm').hidden).toBe(true);
  track.$('cancel').click();
  track.$('cancel-yes').click();
  await waitFor(() => text(track.$('state')) === 'You cancelled this request', 'cancelled');
});

test('nobody covers it: the visitor is told to call 112 and stays on the page', async () => {
  const page = await sendRequest(app());
  expect(page.navigations).toEqual([]);
  expect(text(page.$('notice'))).toContain('call 112');
});

test('location is asked for only when tapped, and is sent with the request', async () => {
  const t = app();
  await verifiedProvider(t);
  let asked = 0;
  const navigator = { geolocation: { getCurrentPosition: (ok) => { asked += 1; ok({ coords: { latitude: 6.60180001, longitude: 3.3515, accuracy: 12 } }); } } };
  const page = await openPage('request.html', { app: t.app, navigator });
  expect(asked).toBe(0);
  page.$('locate').click();
  await waitFor(() => text(page.$('located')).includes('12 metres'), 'the location');
  choose(page, 'category', REQUEST.category);
  choose(page, 'city', 'lagos');
  page.$('area').value = 'ikeja';
  page.$('phone').value = REQUEST.phone;
  submit(page.$('request-form'));
  await waitFor(() => page.navigations.length, 'sent');
  expect([...t.repos._stores.requests.values()][0].position).toEqual({ lat: 6.6018, lng: 3.3515 });
});

test('a broken tracking link explains itself', async () => {
  const page = await openPage('track.html', { app: app().app, hash: '#nope' });
  expect(text(page.$('notice'))).toContain('not complete');
});

test('a customer account lists its requests', async () => {
  const t = app();
  await verifiedProvider(t);
  const session = (await customerSignIn(t)).body;
  await request(t.app).post('/requests').set(bearer(session.accessToken)).send(REQUEST);
  const page = await pageAs('account.html', t, session);
  expect(text(page.$('my-requests'))).toContain('Waiting for a provider');
});

test('an unverified provider is told why the inbox is empty', async () => {
  const t = app();
  const p = await verifiedProvider(t);
  await t.repos.profileRepo.setStatus(p.id, 'pending_review');
  const page = await pageAs('inbox.html', t, p.session);
  expect(text(page.$('live'))).toContain('once your profile is verified');
  expect(page.$('open-section').hidden).toBe(true);
});

test('admin adds a listing, edits it without losing saved hours, and hides it', async () => {
  const t = app();
  const { session } = await adminSession(t);
  const page = await pageAs('listings.html', t, session);
  page.$('add').click();
  page.$('displayName').value = 'Demo Fire Desk';
  choose(page, 'category', 'fire-service');
  choose(page, 'city', 'abuja');
  page.$('phone-0').value = '112';
  page.$('hours-office').checked = true;
  submit(page.$('listing-form'));
  await waitFor(() => page.$('listings').children.length === 1, 'the listing');
  const live = async () => (await request(t.app).get('/providers')).body.items;
  expect((await live())[0]).toMatchObject({ displayName: 'Demo Fire Desk', contactPhones: ['112'], coverage: [{ city: 'abuja', citywide: true }] });

  page.$('listings').querySelector('button').click();
  page.$('displayName').value = 'Demo Fire Service';
  submit(page.$('listing-form'));
  await waitFor(() => text(page.$('listings')).includes('Demo Fire Service'), 'the new name');
  expect((await live())[0].availability.hours).toHaveLength(5);

  page.$('listings').querySelectorAll('button')[1].click();
  await waitFor(() => text(page.$('listings')).includes('Hidden'), 'hidden');
  expect(await live()).toEqual([]);
});

test('role guards: only providers reach the inbox, only admins reach listings', async () => {
  const t = app();
  const provider = (await verifiedProvider(t)).session;
  const { session: admin } = await adminSession(t);
  expect((await pageAs('inbox.html', t, admin)).navigations).toEqual(['account.html']);
  expect((await pageAs('listings.html', t, provider)).navigations).toEqual(['account.html']);
  expect((await pageAs('inbox.html', t, null)).navigations).toEqual(['signin.html?next=inbox.html']);
});
