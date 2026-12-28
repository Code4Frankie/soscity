import {
  newApp, submit, waitFor, tick, providerSession, pageAs, submittedProvider, adminSession,
} from './helpers.js';
import { text } from './harness.js';
import request from 'supertest';
import { bearer } from '../helpers/flows.js';

async function fillCompleteForm(p) {
  p.$('displayName').value = 'Ada Rapid Tow';
  p.$('description').value = 'We tow cars across Lagos at any hour.';
  tick(p, p.$('cat-towing-recovery'));
  tick(p, p.$('cat-rescue-recovery'));
  tick(p, p.$('area-lagos-ikeja'));
  tick(p, p.$('area-lagos-lekki'));
  p.$('phone-0').value = '0803 123 4567';
  p.$('phone-1').value = '07011112222';
  tick(p, p.$('hrs-1-on'));
  p.$('hrs-1-from').value = '07:30';
  p.$('hrs-1-to').value = '19:00';
  tick(p, p.$('emergencyCallouts'));
}

describe('provider profile page', () => {
  test('the form is built from the public category and area lists', async () => {
    const t = newApp();
    const p = await pageAs('provider.html', t, await providerSession(t));
    expect(p.$('categories').querySelectorAll('fieldset')).toHaveLength(7);
    expect(p.$('categories').querySelectorAll('input[type="checkbox"]')).toHaveLength(33);
    expect(p.$('coverage').querySelectorAll('fieldset')).toHaveLength(2);
    expect(p.$('area-abuja-wuse')).not.toBeNull();
    expect(p.$('hours').querySelectorAll('input[type="time"]')).toHaveLength(14);
    expect(text(p.$('status'))).toContain('Not saved yet');
    for (const input of p.doc.querySelectorAll('#profile-form input, #profile-form textarea')) {
      expect([input.id, Boolean(input.getAttribute('aria-label') || input.closest('label') || p.doc.querySelector(`label[for="${input.id}"]`))]).toEqual([input.id, true]);
    }
  });

  test('save a draft, reload the page, and everything comes back', async () => {
    const t = newApp();
    const session = await providerSession(t);
    const p = await pageAs('provider.html', t, session);
    await fillCompleteForm(p);
    submit(p.$('profile-form'));
    await waitFor(() => p.$('notice').classList.contains('notice-ok'));
    expect(text(p.$('notice'))).toBe('Profile saved.');
    expect(text(p.$('status'))).toContain('Status: Draft');

    const again = await pageAs('provider.html', t, null, { storage: p.storage });
    expect(again.$('displayName').value).toBe('Ada Rapid Tow');
    expect(again.$('cat-towing-recovery').checked).toBe(true);
    expect(again.$('cat-rescue-recovery').checked).toBe(true);
    expect(again.$('cat-ambulance').checked).toBe(false);
    expect(again.$('area-lagos-ikeja').checked).toBe(true);
    expect(again.$('area-lagos-ajah').checked).toBe(false);
    expect(again.$('phone-0').value).toBe('+2348031234567');
    expect(again.$('phone-1').value).toBe('+2347011112222');
    expect(again.$('hrs-1-on').checked).toBe(true);
    expect(again.$('hrs-1-from').value).toBe('07:30');
    expect(again.$('hrs-2-on').checked).toBe(false);
    expect(again.$('hrs-2-from').disabled).toBe(true);
    expect(again.$('emergencyCallouts').checked).toBe(true);
  });

  test('"Whole of Lagos" and "open 24 hours" save as such and switch off the detail boxes', async () => {
    const t = newApp();
    const p = await pageAs('provider.html', t, await providerSession(t));
    p.$('displayName').value = 'Ada Rapid Tow';
    tick(p, p.$('area-lagos-ikeja'));
    tick(p, p.$('cov-lagos-all'));
    expect(p.$('area-lagos-ikeja').checked).toBe(false); // cleared
    expect(p.$('area-lagos-ikeja').disabled).toBe(true);
    tick(p, p.$('is24Hours'));
    expect(p.$('hours-block').hidden).toBe(true);
    submit(p.$('profile-form'));
    await waitFor(() => p.$('notice').classList.contains('notice-ok'));
    const saved = [...t.repos._stores.profiles.values()][0];
    expect(saved.coverage).toEqual([{ city: 'lagos', citywide: true, areas: [] }]);
    expect(saved.availability).toMatchObject({ is24Hours: true, hours: [] });

    const again = await pageAs('provider.html', t, null, { storage: p.storage });
    expect(again.$('cov-lagos-all').checked).toBe(true);
    expect(again.$('area-lagos-ikeja').disabled).toBe(true);
    expect(again.$('is24Hours').checked).toBe(true);
    expect(again.$('hours-block').hidden).toBe(true);
  });

  test('a missing name is caught on the page; a sixth category is refused', async () => {
    const t = newApp();
    const p = await pageAs('provider.html', t, await providerSession(t));
    submit(p.$('profile-form'));
    await waitFor(() => p.$('notice').classList.contains('notice-error'));
    expect(text(p.$('notice'))).toBe('Enter your business or trading name.');
    expect(p.doc.activeElement).toBe(p.$('notice'));

    for (const slug of ['towing-recovery', 'auto-mechanic', 'mobile-mechanic', 'vulcanizer-tyres', 'auto-electrician']) tick(p, p.$(`cat-${slug}`));
    tick(p, p.$('cat-fuel-delivery'));
    expect(p.$('cat-fuel-delivery').checked).toBe(false);
    expect(text(p.$('notice'))).toBe('You can choose up to 5 categories.');
  });

  test('the server rejecting something shows its plain message', async () => {
    const t = newApp();
    const p = await pageAs('provider.html', t, await providerSession(t));
    p.$('displayName').value = 'Ada Rapid Tow';
    p.$('phone-0').value = '12345';
    submit(p.$('profile-form'));
    await waitFor(() => p.$('notice').classList.contains('notice-error'));
    expect(text(p.$('notice'))).toContain('contactPhones');
    expect(p.$('save').disabled).toBe(false);
  });

  test('"Save and send for review" saves, submits, and shows the new status', async () => {
    const t = newApp();
    const p = await pageAs('provider.html', t, await providerSession(t));
    await fillCompleteForm(p);
    p.$('review').click();
    await waitFor(() => /Sent for review/.test(p.$('notice').textContent));
    expect(text(p.$('status'))).toContain('Status: Waiting for review');
    expect([...t.repos._stores.profiles.values()][0].status).toBe('pending_review');
  });

  test('an incomplete profile says exactly what is missing; companies are asked for a CAC number', async () => {
    const t = newApp();
    const p = await pageAs('provider.html', t, await providerSession(t, { accountType: 'corporate' }));
    p.$('displayName').value = 'Ada Rapid Tow';
    p.$('review').click();
    await waitFor(() => p.$('notice').classList.contains('notice-error'));
    for (const f of ['categories', 'coverage', 'contactPhones', 'availability', 'cacNumber']) expect(p.$('notice').textContent).toContain(f);
    expect(text(p.$('status'))).toContain('Not saved yet'); // status line still reflects the last load
  });

  test('after an admin sends it back, the provider sees why and can fix it and resubmit', async () => {
    const t = newApp();
    const { session: adminS } = await adminSession(t);
    const { session, id } = await submittedProvider(t, { phone: '08051112222' });
    await request(t.app).post(`/admin/providers/${id}/reject`).set(bearer(adminS.accessToken)).send({ reason: 'cannot_verify' });

    const p = await pageAs('provider.html', t, session);
    expect(text(p.$('status'))).toContain('Status: Draft');
    expect(text(p.$('status'))).toContain('We could not verify your business');
    p.$('review').click();
    await waitFor(() => /Sent for review/.test(p.$('notice').textContent));
    expect(text(p.$('status'))).toContain('Waiting for review');
    expect(text(p.$('status'))).not.toContain('could not verify');
  });

  test('a suspended profile is shown in red and cannot be saved', async () => {
    const t = newApp();
    const { session: adminS } = await adminSession(t);
    const { session, id } = await submittedProvider(t, { phone: '08051112222' });
    await request(t.app).post(`/admin/providers/${id}/suspend`).set(bearer(adminS.accessToken)).send({ reason: 'complaint' });
    const p = await pageAs('provider.html', t, session);
    expect(p.$('status').classList.contains('notice-error')).toBe(true);
    expect(text(p.$('status'))).toContain('complaint');
    submit(p.$('profile-form'));
    await waitFor(() => p.$('notice').classList.contains('notice-error'));
    expect(text(p.$('notice'))).toBe('This profile is suspended. Please contact support.');
  });
});
