import { customerSignIn } from '../helpers/flows.js';
import { text } from './harness.js';
import { newApp, openPage, pageAs, submit, waitFor } from './helpers.js';

const at = { geolocation: { getCurrentPosition: (ok) => ok({ coords: { latitude: 6.6, longitude: 3.35, accuracy: 9 } }) } };

test('create a cluster, ask to join it, approve, and a member sees the alert with safe advice', async () => {
  const t = newApp();
  const ada = (await customerSignIn(t, '08031110001')).body;
  const bola = (await customerSignIn(t, '08031110002')).body;
  const mine = await pageAs('bangasos.html', t, ada, { navigator: at });
  mine.$('cluster-name').value = 'Palm Estate';
  mine.$('leader-name').value = 'Ada';
  submit(mine.$('cluster-form'));
  (await waitFor(() => mine.$('clusters').querySelector('[data-action="invite"]'), 'the cluster')).click();
  const link = await waitFor(() => mine.doc.querySelector('input[readonly]')?.value, 'the link');

  const hers = await pageAs('bangasos.html', t, bola, { hash: link.slice(link.indexOf('#')) });
  expect(text(hers.$('join-title'))).toContain('Palm Estate');
  expect(text(hers.$('join-about'))).toContain('every member of this cluster will see your name, your number and where you are');
  hers.$('join-name').value = 'Bola';
  submit(hers.$('join-form'));
  await waitFor(() => text(hers.$('clusters')).includes('Waiting for a leader'), 'the wait');
  expect(hers.$('sos-box').hidden).toBe(true);

  const leader = await pageAs('bangasos.html', t, ada, { navigator: at });
  const list = leader.$('clusters');
  expect(text(list)).toContain('never approve someone you cannot confirm');
  list.querySelector('[data-action="approve"]').click();
  expect([...t.repos._stores.circles.values()][0].members).toHaveLength(1); // it asks first
  list.querySelector('[data-action="approve"]').parentElement.querySelector('[data-action="confirm"]').click();
  await waitFor(() => !leader.$('sos-box').hidden, 'the red circle');
  expect(text(leader.$('sos-how'))).toContain('Everyone in your circles and clusters will see where you are');
  leader.$('sos').click();
  leader.$('sos').click();
  await waitFor(() => !leader.$('mine').hidden && [...t.repos._stores.alerts.values()][0]?.position, 'the alert');

  const seen = await pageAs('bangasos.html', t, bola);
  const card = text(seen.$('alerts'));
  expect(card).toContain('Palm Estate');
  expect(card).toContain('Do not go there to attempt a rescue');
  expect(seen.$('alerts').querySelector('[data-action="coming"]')).toBeNull(); // clusters are not asked to go there
  expect(seen.$('alerts').querySelector('a[href="tel:112"]')).not.toBeNull();
  seen.$('alerts').querySelector('[data-action="called"]').click();
  await waitFor(() => text(seen.$('alerts')).includes('called 112 for this'), 'the answer');
});

test('with no SMS, sign-up is by email; then the page asks for a number', async () => {
  const t = newApp({ DEMO_MODE: 'false', SMS_PROVIDER: 'none' });
  const page = await openPage('signin.html', { app: t.app });
  expect(page.$('by-email').hidden).toBe(false);
  expect(page.$('c-swap').hidden).toBe(true); // no phone codes, so no phone choice
  page.$('c-email').value = 'eve@example.com';
  submit(page.$('customer-form'));
  await waitFor(() => !page.$('step-code').hidden, 'the code step');
  await t.idle();
  page.$('c-code').value = t.email.messages.at(-1).text.match(/\d{6}/)[0];
  submit(page.$('customer-form'));
  await waitFor(() => page.navigations.length, 'signed in');

  const sos = await pageAs('bangasos.html', t, page.ctx.session.get());
  expect(sos.$('phone-form').hidden).toBe(false);
  sos.$('my-phone').value = '08031110009';
  submit(sos.$('phone-form'));
  await waitFor(() => sos.$('phone-form').hidden, 'the number saved');
});

test('with neither SMS nor email the sign-in page says sign-up is not open', async () => {
  const t = newApp({ DEMO_MODE: 'false', SMS_PROVIDER: 'none', EMAIL_PROVIDER: 'none' });
  const page = await openPage('signin.html', { app: t.app });
  expect(text(page.$('notice'))).toContain('Sign-up is not open yet');
});
