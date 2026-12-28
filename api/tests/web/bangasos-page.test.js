import request from 'supertest';
import { bearer, customerSignIn } from '../helpers/flows.js';
import { text } from './harness.js';
import { newApp, openPage, pageAs, submit, waitFor } from './helpers.js';

const ADA = '08031110001';
const BOLA = '08031110002';
const at = (latitude, longitude) => ({ geolocation: { getCurrentPosition: (ok) => ok({ coords: { latitude, longitude, accuracy: 9 } }) } });

async function twoFriends(t) {
  const [ada, bola] = [(await customerSignIn(t, ADA)).body, (await customerSignIn(t, BOLA)).body];
  const post = async (s, path, body) => (await request(t.app).post(path).set(bearer(s.accessToken)).send(body)).body;
  const { id } = (await post(ada, '/me/circles', { name: 'Home', yourName: 'Ada' })).circles[0];
  const { code } = await post(ada, `/me/circles/${id}/invite`, {});
  await post(bola, '/me/circles/join', { code, yourName: 'Bola' });
  return { ada, bola };
}

test('start a circle, invite by link, and the friend joins from it after signing in', async () => {
  const t = newApp();
  const ada = (await customerSignIn(t, ADA)).body;
  const page = await pageAs('bangasos.html', t, ada);
  expect(page.$('sos-box').hidden).toBe(true); // nobody to alert yet, so no button that would do nothing
  page.$('circle-name').value = 'Home';
  page.$('start-name').value = 'Ada';
  submit(page.$('start-form'));
  await waitFor(() => page.doc.querySelector('[data-action="invite"]'), 'the circle');
  page.doc.querySelector('[data-action="invite"]').click();
  const link = await waitFor(() => page.doc.querySelector('input[readonly]')?.value, 'the link');
  const hash = link.slice(link.indexOf('#'));

  const visitor = await openPage('bangasos.html', { app: t.app, hash });
  expect(visitor.navigations).toEqual([`signin.html?next=bangasos.html${hash}`]);
  const signin = await openPage('signin.html', { app: t.app, search: '?next=bangasos.html', hash });
  expect(signin.ctx.landing({ role: 'customer' })).toBe(`bangasos.html${hash}`);

  const friend = await pageAs('bangasos.html', t, (await customerSignIn(t, BOLA)).body, { hash });
  expect(friend.$('join-form').hidden).toBe(false);
  friend.$('join-name').value = 'Bola';
  submit(friend.$('join-form'));
  await waitFor(() => !friend.$('sos-box').hidden, 'the button');
  expect(text(friend.$('circles'))).toContain('Ada');
});

test('only an invite code is carried through sign-in, never anything else in the address', async () => {
  const page = await openPage('bangasos.html', { app: newApp().app, hash: '#//evil.example' });
  expect(page.navigations).toEqual(['signin.html?next=bangasos.html']);
});

test('one tap sends nothing; two send the alert, then the location; the friend answers; safe ends it', async () => {
  const t = newApp();
  const { ada, bola } = await twoFriends(t);
  const mine = await pageAs('bangasos.html', t, ada, { navigator: at(6.60181, 3.35152) });
  mine.$('sos').click();
  expect(text(mine.$('sos'))).toBe('Tap again to send');
  expect(t.repos._stores.alerts.size).toBe(0);
  mine.$('sos').click();
  await waitFor(() => text(mine.$('sharing')).includes('9 metres'), 'the shared location');
  const sms = mine.$('reach').querySelector('a[href^="sms:"]').getAttribute('href');
  expect(sms).toMatch(/^sms:\+2348031110002\?&body=/);
  expect(decodeURIComponent(sms)).toContain('query=6.60181,3.35152');

  const theirs = await pageAs('bangasos.html', t, bola);
  expect(text(theirs.$('alerts'))).toContain('Ada needs help');
  expect(theirs.doc.title).toMatch(/^\(1\) SOS/);
  expect(theirs.$('alerts').querySelector('a[href*="maps"]').href).toContain('6.60181');
  theirs.doc.querySelector('[data-action="coming"]').click();
  await waitFor(() => text(theirs.$('notice')).includes('you are coming'), 'the answer');

  const again = await pageAs('bangasos.html', t, ada);
  expect(text(again.$('answers'))).toContain('Bola said: I am coming');
  await waitFor(() => text(again.$('sharing')).includes('not being shared'), 'an honest location message');
  again.$('safe').click();
  await waitFor(() => again.$('mine').hidden, 'the alert to end');
  expect((await pageAs('bangasos.html', t, bola)).$('alerts-section').hidden).toBe(true);
});

test('a refused location does not stop the alert', async () => {
  const t = newApp();
  const { ada } = await twoFriends(t);
  const page = await pageAs('bangasos.html', t, ada, { navigator: { geolocation: { getCurrentPosition: (ok, no) => no(new Error('denied')) } } });
  page.$('sos').click();
  page.$('sos').click();
  await waitFor(() => text(page.$('sharing')).includes('not being shared'), 'the message');
  expect(page.$('mine').hidden).toBe(false);
  expect(t.repos._stores.alerts.size).toBe(1);
});

test('names from other people are shown as text, and removing someone asks first', async () => {
  const t = newApp();
  const { ada } = await twoFriends(t);
  [...t.repos._stores.circles.values()][0].members[1].name = '<img src=x>';
  const page = await pageAs('bangasos.html', t, ada);
  expect(page.doc.querySelector('main img:not(.banga-logo)')).toBeNull();
  page.doc.querySelector('[aria-label^="Remove"]').click();
  expect([...t.repos._stores.circles.values()][0].members).toHaveLength(2);
  page.$('circles').querySelector('.row [data-action="confirm"]').click();
  await waitFor(() => page.$('sos-box').hidden, 'the removal');
});

test('the red circle says what it is for, and the words come back after use', async () => {
  const home = await openPage('index.html', { app: newApp().app });
  expect(text(home.doc.querySelector('.sos-button'))).toMatch(/Kidnapped\?.*In danger\?.*PRESS HERE/s);
  const t = newApp();
  const { ada } = await twoFriends(t);
  const page = await pageAs('bangasos.html', t, ada);
  expect(text(page.$('sos'))).toContain('PRESS HERE');
  page.$('sos').click();
  expect(text(page.$('sos'))).toBe('Tap again to send');
  page.$('sos').click(); // sent: the words are back for next time
  expect(text(page.$('sos'))).toContain('PRESS HERE');
});

test('pressing it before signing in puts 112 first', async () => {
  const t = newApp();
  expect((await openPage('signin.html', { app: t.app, search: '?next=bangasos.html' })).$('urgent').hidden).toBe(false);
  expect((await openPage('signin.html', { app: t.app })).$('urgent').hidden).toBe(true);
});
