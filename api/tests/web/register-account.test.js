import {
  newApp, openPage, submit, waitFor, adminSession, providerSession, pageAs,
} from './helpers.js';
import { savedSession, text, SESSION_KEY } from './harness.js';
import { GOOD_PASSWORD, makeAdmin, customerSignIn, loginAs } from '../helpers/flows.js';

async function startRegistration(t, phone = '08051112222') {
  const p = await openPage('register.html', { app: t.app });
  p.$('r-phone').value = phone;
  submit(p.$('phone-form'));
  await waitFor(() => !p.$('register-form').hidden, 'the registration form');
  p.$('r-code').value = /Demo code: (\d{6})/.exec(p.$('notice').textContent)[1];
  return p;
}

describe('register page', () => {
  test('a provider registers and is taken to the profile form', async () => {
    const t = newApp();
    const p = await startRegistration(t);
    p.$('r-type-corporate').checked = true;
    p.$('r-pw').value = GOOD_PASSWORD;
    p.$('r-pw2').value = GOOD_PASSWORD;
    p.$('r-email').value = 'ada@example.com';
    submit(p.$('register-form'));
    await waitFor(() => p.navigations.length);
    expect(p.navigations).toEqual(['provider.html']);
    expect(savedSession(p.storage).user.role).toBe('provider');
    expect([...t.repos._stores.users.values()][0]).toMatchObject({ accountType: 'corporate', email: 'ada@example.com' });
  });

  test('mistakes are explained before anything is sent', async () => {
    const t = newApp();
    const p = await startRegistration(t);
    const go = () => submit(p.$('register-form'));
    p.$('r-code').value = '1';
    go();
    expect(text(p.$('notice'))).toBe('Enter the 6-digit code from the SMS.');
    p.$('r-code').value = '123456';
    p.$('r-pw').value = 'short';
    go();
    expect(text(p.$('notice'))).toBe('Your password needs at least 10 characters.');
    p.$('r-pw').value = GOOD_PASSWORD;
    p.$('r-pw2').value = 'Different-Password-1';
    go();
    expect(text(p.$('notice'))).toBe('The two passwords do not match.');
    expect(p.navigations).toEqual([]);
  });

  test('a taken number gets the same vague failure as a wrong code', async () => {
    const t = newApp();
    await providerSession(t, { phone: '08051112222' });
    const p = await openPage('register.html', { app: t.app });
    p.$('r-phone').value = '08051112222';
    submit(p.$('phone-form'));
    await waitFor(() => !p.$('register-form').hidden);
    expect(p.$('notice').textContent).not.toMatch(/Demo code/); // nothing was sent to an existing account
    p.$('r-code').value = '123456';
    p.$('r-pw').value = GOOD_PASSWORD;
    p.$('r-pw2').value = GOOD_PASSWORD;
    submit(p.$('register-form'));
    await waitFor(() => p.$('notice').classList.contains('notice-error'));
    expect(text(p.$('notice'))).toContain('could not complete your registration');
  });

  test('"use a different number" goes back to the first step', async () => {
    const t = newApp();
    const p = await startRegistration(t);
    p.$('r-back').click();
    expect(p.$('phone-form').hidden).toBe(false);
    expect(p.$('register-form').hidden).toBe(true);
  });
});

describe('account page', () => {
  test('shows who is signed in, with links for their role', async () => {
    const t = newApp();
    const prov = await providerSession(t, { phone: '08051112222', email: 'ada@example.com' });
    const p = await pageAs('account.html', t, prov);
    expect(text(p.$('who'))).toContain('Service provider');
    expect(text(p.$('who'))).toContain('+2348051112222');
    expect(p.$('links').querySelector('a[href="provider.html"]')).not.toBeNull();
    expect(p.$('password-form').hidden).toBe(false);
    expect(p.$('nav').querySelector('a[href="provider.html"]')).not.toBeNull();

    const { session } = await adminSession(t);
    const a = await pageAs('account.html', t, session);
    expect(a.$('links').querySelector('a[href="audit.html"]')).not.toBeNull();
    expect(a.$('nav').querySelector('a[href="admin.html"]')).not.toBeNull();
  });

  test('customers have no password form', async () => {
    const t = newApp();
    const cust = (await customerSignIn(t)).body;
    const p = await pageAs('account.html', t, cust);
    expect(p.$('password-form').hidden).toBe(true);
    expect(text(p.$('links'))).toContain('Send a help request');
  });

  test('a temporary password must be changed; after that the admin goes on to the queue', async () => {
    const t = newApp();
    const a = await makeAdmin(t, { mustChangePassword: true });
    const session = (await loginAs(t, a.phone, GOOD_PASSWORD)).body;
    const p = await pageAs('account.html', t, session, { search: '?change=1' });
    expect(text(p.$('notice'))).toContain('temporary password');
    expect(p.doc.activeElement).toBe(p.$('p-current'));

    p.$('p-current').value = 'Wrong-Password-1';
    p.$('p-new').value = 'Brand-New-Pass-77';
    p.$('p-new2').value = 'Brand-New-Pass-77';
    submit(p.$('password-form'));
    await waitFor(() => p.$('notice').classList.contains('notice-error'));
    expect(text(p.$('notice'))).toBe('Your current password is not correct.');

    p.$('p-current').value = GOOD_PASSWORD;
    submit(p.$('password-form'));
    await waitFor(() => p.navigations.length);
    expect(p.navigations).toEqual(['admin.html']);
    expect(savedSession(p.storage).user.mustChangePassword).toBe(false);
    expect((await loginAs(t, a.phone, 'Brand-New-Pass-77')).status).toBe(200);
  });

  test('password form checks mismatches and short passwords locally', async () => {
    const t = newApp();
    const prov = await providerSession(t);
    const p = await pageAs('account.html', t, prov);
    p.$('p-current').value = GOOD_PASSWORD;
    p.$('p-new').value = 'short';
    submit(p.$('password-form'));
    expect(text(p.$('notice'))).toBe('Your new password needs at least 10 characters.');
    p.$('p-new').value = 'Brand-New-Pass-77';
    p.$('p-new2').value = 'Another-Pass-77';
    submit(p.$('password-form'));
    expect(text(p.$('notice'))).toBe('The two new passwords do not match.');
  });

  test('sign out ends the session on the server and in the browser', async () => {
    const t = newApp();
    const prov = await providerSession(t);
    const p = await pageAs('account.html', t, prov);
    p.$('signout').click();
    await waitFor(() => p.navigations.length);
    expect(p.navigations).toEqual(['index.html']);
    expect(p.storage.getItem(SESSION_KEY)).toBeNull();
    const old = await t.repos._stores.sessions.size; // the refresh token was revoked on the server
    expect(old).toBeGreaterThan(0);
    expect([...t.repos._stores.sessions.values()].every((x) => x.revokedAt)).toBe(true);
  });
});

describe('who may open which page', () => {
  test('visitors who are not signed in are sent to sign in, and returned afterwards', async () => {
    const t = newApp();
    for (const file of ['provider.html', 'admin.html', 'audit.html', 'account.html']) {
      const p = await openPage(file, { app: t.app });
      expect(p.navigations).toEqual([`signin.html?next=${file}`]);
    }
  });

  test('a signed-in visitor with the wrong role is sent to their account page', async () => {
    const t = newApp();
    const cust = (await customerSignIn(t)).body;
    const prov = await providerSession(t, { phone: '08051112222' });
    expect((await pageAs('provider.html', t, cust)).navigations).toEqual(['account.html']);
    expect((await pageAs('admin.html', t, cust)).navigations).toEqual(['account.html']);
    expect((await pageAs('admin.html', t, prov)).navigations).toEqual(['account.html']);
    expect((await pageAs('audit.html', t, prov)).navigations).toEqual(['account.html']);
    const { session } = await adminSession(t);
    expect((await pageAs('provider.html', t, session)).navigations).toEqual(['account.html']);
  });

  test('an expired access token is renewed quietly; a dead session goes to sign in', async () => {
    const t = newApp();
    const prov = await providerSession(t, { phone: '08051112222' });
    const stale = { ...prov, accessToken: 'expired.token.value' };
    const p = await pageAs('account.html', t, stale);
    expect(p.navigations).toEqual([]);
    expect(text(p.$('who'))).toContain('Service provider');
    expect(savedSession(p.storage).accessToken).not.toBe('expired.token.value');

    const dead = { ...prov, accessToken: 'expired.token.value', refreshToken: 'x'.repeat(43) };
    const q = await pageAs('account.html', t, dead);
    expect(q.navigations).toEqual(['signin.html?next=account.html']);
    expect(q.storage.getItem(SESSION_KEY)).toBeNull();
  });

  test('home page works for a visitor who is not signed in', async () => {
    const p = await openPage('index.html', { app: newApp().app });
    expect(p.$('notice').hidden).toBe(true);
    expect(p.$('nav').textContent).toContain('Sign in');
  });
});
