import request from 'supertest';
import { customerSignIn, bearer } from '../helpers/flows.js';
import { REQUEST } from '../helpers/samples.js';
import { verifiedProvider } from '../helpers/verified.js';
import { savedSession, text } from './harness.js';
import { adminSession, newApp, openPage, pageAs, providerSession, submit, waitFor } from './helpers.js';

test('a customer reports a provider from its page, and staff open the provider and close the complaint', async () => {
  const t = newApp();
  const p = await verifiedProvider(t);
  const page = await openPage('service.html', { app: t.app, search: `?id=${p.id}` });
  expect(page.$('report-form').hidden).toBe(true);
  page.$('report').click();
  submit(page.$('report-form'));
  expect(text(page.$('notice'))).toContain('Choose what happened');
  page.$('reason').value = 'overcharged';
  page.$('report-details').value = 'Asked for double on arrival';
  page.$('report-phone').value = '08037654321';
  submit(page.$('report-form'));
  await waitFor(() => text(page.$('notice')).includes('Thank you'), 'the thanks');

  const { session } = await adminSession(t);
  const staff = await pageAs('complaints.html', t, session);
  expect(text(staff.$('complaints'))).toContain('Asked for too much money');
  expect(text(staff.$('complaints'))).toContain('Ada Rapid Tow');
  const link = staff.doc.querySelector('a[href^="admin.html?provider="]').getAttribute('href');
  const review = await pageAs('admin.html', t, session, { search: link.slice(link.indexOf('?')) });
  expect(text(review.$('detail'))).toContain('Ada Rapid Tow');

  staff.doc.querySelector('#complaints select').value = 'warned';
  staff.doc.querySelector('[data-action="close"]').click();
  await waitFor(() => !staff.$('empty').hidden, 'an empty list');
  staff.$('status-filter').value = 'resolved';
  staff.$('status-filter').dispatchEvent(new staff.win.Event('change'));
  await waitFor(() => text(staff.$('complaints')).includes('Spoke to the provider'), 'the closed complaint');
});

test('the tracking page says how many were alerted, and links to a report once someone has accepted', async () => {
  const t = newApp();
  const p = await verifiedProvider(t);
  const { token } = (await request(t.app).post('/requests').send(REQUEST)).body;
  await t.idle();
  const page = await openPage('track.html', { app: t.app, hash: `#${token}` });
  expect(text(page.$('request'))).toContain('We alerted 1 provider who can help');
  const [id] = t.repos._stores.requests.keys();
  await request(t.app).post(`/providers/me/requests/${id}/accept`).set(p.auth).send({});
  const after = await openPage('track.html', { app: t.app, hash: `#${token}` });
  const link = after.doc.querySelector('#request a[href$="#report"]').getAttribute('href');
  const report = await openPage('service.html', { app: t.app, search: `?id=${p.id}`, hash: '#report' });
  expect(link).toBe(`service.html?id=${p.id}#report`);
  expect(report.$('report-form').hidden).toBe(false);
});

test('a provider sets a new password with a code and is signed in', async () => {
  const t = newApp();
  await providerSession(t, { phone: '08051112222' });
  t.repos._stores.otps.clear();
  const page = await openPage('reset.html', { app: t.app });
  page.$('p-phone').value = '08051112222';
  submit(page.$('phone-form'));
  await waitFor(() => !page.$('reset-form').hidden, 'the code form');
  page.$('p-code').value = /Demo code: (\d{6})/.exec(text(page.$('notice')))[1];
  page.$('p-pw').value = 'Another-Horse-43';
  page.$('p-pw2').value = 'Another-Horse-44';
  submit(page.$('reset-form'));
  expect(text(page.$('notice'))).toContain('do not match');
  page.$('p-pw2').value = 'Another-Horse-43';
  submit(page.$('reset-form'));
  await waitFor(() => page.navigations.length, 'the sign-in');
  expect(page.navigations).toEqual(['provider.html']);
  expect(savedSession(page.storage).user.role).toBe('provider');
});

test('BangaSOS says honestly how the texts went', async () => {
  async function live(env, brokenSms) {
    const t = newApp(env);
    const code = async (phone) => (t.sms.lastCode ? (await customerSignIn(t, phone)).body : (async () => {
      const { demoCode } = (await request(t.app).post('/auth/otp/request').send({ phone, purpose: 'login' })).body;
      return (await request(t.app).post('/auth/otp/verify').send({ phone, code: demoCode })).body;
    })());
    const [ada, bola] = [await code('08031110001'), await code('08031110002')];
    const post = async (s, path, body) => (await request(t.app).post(path).set(bearer(s.accessToken)).send(body)).body;
    const { id } = (await post(ada, '/me/circles', { name: 'Home', yourName: 'Ada' })).circles[0];
    const { code: invite } = await post(ada, `/me/circles/${id}/invite`, {});
    await post(bola, '/me/circles/join', { code: invite, yourName: 'Bola' });
    await t.idle();
    if (brokenSms) t.sms.send = async () => { throw new Error('down'); };
    const how = text((await pageAs('bangasos.html', t, ada)).$('sos-how'));
    await post(ada, '/me/alert', {});
    await t.idle();
    return [how, text((await pageAs('bangasos.html', t, ada)).$('texts'))];
  }
  expect(await live({})).toEqual([expect.stringContaining('We text everyone'), 'We texted 1 person in your circles. Texts can be slow, so call someone too.']);
  expect((await live({}, true))[1]).toBe('We could not text your circle. Text or call someone now.');
  const off = await live({ SMS_PROVIDER: 'none', EMAIL_PROVIDER: 'none' });
  expect(off).toEqual([expect.stringContaining('People see it while SOSemergency is open'), 'Text or call someone now. They may not have SOSemergency open.']);
});
