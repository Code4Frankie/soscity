import {
  newApp, openPage, memoryStorage, submit, waitFor, providerSession, adminSession,
} from './helpers.js';
import { savedSession, text } from './harness.js';
import { makeApp } from '../helpers/makeApp.js';
import { GOOD_PASSWORD, makeAdmin } from '../helpers/flows.js';

describe('sign-in page', () => {
  test('a customer gets a code, enters it, and is signed in', async () => {
    const t = newApp();
    const p = await openPage('signin.html', { app: t.app });
    p.$('c-phone').value = '0803 123 4567';
    submit(p.$('customer-form'));
    await waitFor(() => !p.$('step-code').hidden, 'the code step');
    expect(text(p.$('notice'))).toMatch(/code is on its way\. Demo code: \d{6}/);
    expect(p.doc.activeElement).toBe(p.$('c-code'));

    p.$('c-code').value = /Demo code: (\d{6})/.exec(p.$('notice').textContent)[1];
    submit(p.$('customer-form'));
    await waitFor(() => p.navigations.length, 'navigation');
    expect(p.navigations).toEqual(['account.html']);
    expect(savedSession(p.storage).user.role).toBe('customer');
  });

  test('real SMS mode: no code is shown on screen', async () => {
    const t = makeApp({ SMS_PROVIDER: 'memory' });
    const p = await openPage('signin.html', { app: t.app });
    p.$('c-phone').value = '08031234567';
    submit(p.$('customer-form'));
    await waitFor(() => !p.$('step-code').hidden);
    expect(p.$('notice').textContent).not.toMatch(/\d{6}/);
    p.$('c-code').value = t.sms.lastCode('+2348031234567');
    submit(p.$('customer-form'));
    await waitFor(() => p.navigations.length);
    expect(p.navigations).toEqual(['account.html']);
  });

  test('a wrong code shows a plain error and keeps focus on the message', async () => {
    const t = newApp();
    const p = await openPage('signin.html', { app: t.app });
    p.$('c-phone').value = '08031234567';
    submit(p.$('customer-form'));
    await waitFor(() => !p.$('step-code').hidden);
    p.$('c-code').value = '000000';
    submit(p.$('customer-form'));
    await waitFor(() => p.$('notice').classList.contains('notice-error'));
    expect(text(p.$('notice'))).toBe('That code is not correct or has expired. Please request a new one.');
    expect(p.doc.activeElement).toBe(p.$('notice'));
    expect(p.$('notice').getAttribute('role')).toBe('alert');
    expect(p.navigations).toEqual([]);
    expect(p.$('c-verify').disabled).toBe(false); // the button is usable again
  });

  test('empty and malformed entries are caught before any request', async () => {
    const t = newApp();
    const p = await openPage('signin.html', { app: t.app });
    submit(p.$('customer-form'));
    expect(text(p.$('notice'))).toBe('Enter your mobile number.');
    p.$('c-phone').value = '08031234567';
    submit(p.$('customer-form'));
    await waitFor(() => !p.$('step-code').hidden);
    p.$('c-code').value = '12';
    submit(p.$('customer-form'));
    expect(text(p.$('notice'))).toBe('Enter the 6-digit code from the SMS.');
  });

  test('when phone codes are off the page says so plainly', async () => {
    const t = makeApp({ SMS_PROVIDER: 'none', EMAIL_PROVIDER: 'none' });
    const p = await openPage('signin.html', { app: t.app });
    p.$('c-phone').value = '08031234567';
    submit(p.$('customer-form'));
    await waitFor(() => p.$('notice').classList.contains('notice-error'));
    expect(text(p.$('notice'))).toBe('Phone codes are not available yet. Please try again later.');
    expect(p.$('step-phone').hidden).toBe(false);
  });

  test('providers sign in with a password and land on their profile; admins on the review queue', async () => {
    const t = newApp();
    await providerSession(t, { phone: '08051112222' });
    const a = await makeAdmin(t);

    const p = await openPage('signin.html', { app: t.app });
    p.$('mode-staff').click();
    expect(p.$('staff-form').hidden).toBe(false);
    expect(p.$('customer-form').hidden).toBe(true);
    expect(p.$('mode-staff').getAttribute('aria-pressed')).toBe('true');
    p.$('s-id').value = '08051112222';
    p.$('s-pw').value = GOOD_PASSWORD;
    submit(p.$('staff-form'));
    await waitFor(() => p.navigations.length);
    expect(p.navigations).toEqual(['provider.html']);

    const q = await openPage('signin.html', { app: t.app });
    q.$('mode-staff').click();
    q.$('s-id').value = a.phone;
    q.$('s-pw').value = GOOD_PASSWORD;
    submit(q.$('staff-form'));
    await waitFor(() => q.navigations.length);
    expect(q.navigations).toEqual(['admin.html']);
  });

  test('a wrong password gives the same vague error as an unknown account', async () => {
    const t = newApp();
    await providerSession(t, { phone: '08051112222' });
    const msg = async (id, pw) => {
      const p = await openPage('signin.html', { app: t.app });
      p.$('mode-staff').click();
      p.$('s-id').value = id;
      p.$('s-pw').value = pw;
      submit(p.$('staff-form'));
      await waitFor(() => p.$('notice').classList.contains('notice-error'));
      return text(p.$('notice'));
    };
    const wrong = await msg('08051112222', 'Wrong-Password-1');
    expect(wrong).toBe(await msg('08099998888', 'Wrong-Password-1'));
    expect(wrong).toContain('not correct, or the account is temporarily locked');
  });

  test('a temporary admin password sends the admin to the password form first', async () => {
    const t = newApp();
    const a = await makeAdmin(t, { mustChangePassword: true });
    const p = await openPage('signin.html', { app: t.app });
    p.$('mode-staff').click();
    p.$('s-id').value = a.phone;
    p.$('s-pw').value = GOOD_PASSWORD;
    submit(p.$('staff-form'));
    await waitFor(() => p.navigations.length);
    expect(p.navigations).toEqual(['account.html?change=1']);
  });

  test('the "next" link only ever leads to our own pages the role may use (no open redirect)', async () => {
    const t = newApp();
    const { session } = await adminSession(t);
    const prov = await providerSession(t, { phone: '08051112222' });
    const land = async (search, user) => (await openPage('signin.html', { app: t.app, search, storage: memoryStorage() })).ctx.landing(user);
    expect(await land('?next=audit.html', session.user)).toBe('audit.html');
    expect(await land('?next=https://evil.example', session.user)).toBe('admin.html');
    expect(await land('?next=//evil.example', session.user)).toBe('admin.html');
    expect(await land('?next=admin.html', prov.user)).toBe('provider.html'); // a provider cannot be sent to admin pages
    expect(await land('?next=javascript:alert(1)', prov.user)).toBe('provider.html');
  });
});
