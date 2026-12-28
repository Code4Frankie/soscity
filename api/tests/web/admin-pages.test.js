import {
  newApp, submit, waitFor, pageAs, submittedProvider, adminSession,
} from './helpers.js';
import { text } from './harness.js';

async function setup() {
  const t = newApp();
  const { session: adminS } = await adminSession(t);
  const first = await submittedProvider(t, { phone: '08051112222' });
  return { t, adminS, first };
}
const openFirst = async (p) => {
  await waitFor(() => p.$('queue').querySelector('button'), 'a queue entry');
  p.$('queue').querySelector('button').click();
  await waitFor(() => !p.$('detail-view').hidden, 'the detail view');
};

describe('admin review queue', () => {
  test('lists what is waiting, with plain labels', async () => {
    const { t, adminS } = await setup();
    const p = await pageAs('admin.html', t, adminS);
    await waitFor(() => p.$('queue').children.length === 1);
    const row = text(p.$('queue'));
    expect(row).toContain('Ada Rapid Tow');
    expect(row).toContain('Individual or artisan, Lagos');
    expect(row).toContain('Waiting for review');
    expect(p.$('queue').querySelector('button').getAttribute('aria-label')).toBe('Review Ada Rapid Tow');
    expect(p.$('empty').hidden).toBe(true);
    expect(row).not.toContain('8051112222'); // the list never shows phone numbers
  });

  test('the detail shows everything staff need, including a tappable private number to call', async () => {
    const { t, adminS } = await setup();
    const p = await pageAs('admin.html', t, adminS);
    await openFirst(p);
    const facts = text(p.$('detail'));
    for (const s of ['Ada Rapid Tow', 'Towing & recovery', 'Lagos: Ikeja, Lekki', '24 hours, every day', 'We tow cars across Lagos', '+2348031234567']) {
      expect(facts).toContain(s);
    }
    expect(p.$('detail').querySelector('a[href="tel:+2348051112222"]')).not.toBeNull(); // private login phone for the call
    expect(p.$('detail').querySelector('a[href="tel:+2348031234567"]')).not.toBeNull();
    expect(p.doc.activeElement.tagName).toBe('H2');
    expect(t.repos.auditModel.entries.some((e) => e.action === 'admin.provider_viewed')).toBe(true);
  });

  test('approve: the profile becomes verified, the queue empties, and the provider sees it', async () => {
    const { t, adminS, first } = await setup();
    const p = await pageAs('admin.html', t, adminS);
    await openFirst(p);
    p.$('method').value = 'phone_call';
    p.$('approve').click();
    await waitFor(() => p.$('notice').classList.contains('notice-ok'));
    expect(text(p.$('notice'))).toBe('Provider approved. They are now verified.');
    expect(text(p.$('detail'))).toContain('Verified');
    expect(text(p.$('detail'))).toContain('Called the provider');
    expect(p.$('approve')).toBeNull(); // no longer offered

    p.$('back').click();
    await waitFor(() => !p.$('empty').hidden);
    const prov = await pageAs('provider.html', t, first.session);
    expect(text(prov.$('status'))).toContain('Status: Verified');
  });

  test('send back: the reason code is chosen from a list and reaches the provider in words', async () => {
    const { t, adminS, first } = await setup();
    const p = await pageAs('admin.html', t, adminS);
    await openFirst(p);
    p.$('reject-reason').value = 'incomplete';
    p.$('reject').click();
    await waitFor(() => p.$('notice').classList.contains('notice-ok'));
    const prov = await pageAs('provider.html', t, first.session);
    expect(text(prov.$('status'))).toContain('Your profile needs more detail');
  });

  test('suspend asks for a second click; reinstate puts it back in the queue', async () => {
    const { t, adminS } = await setup();
    const p = await pageAs('admin.html', t, adminS);
    await openFirst(p);
    expect(p.$('suspend-confirm').hidden).toBe(true);
    p.$('suspend-reason').value = 'fraud_suspected';
    p.$('suspend').click();
    expect(p.$('suspend-confirm').hidden).toBe(false);
    expect([...t.repos._stores.profiles.values()][0].status).toBe('pending_review'); // nothing happened yet
    p.$('suspend-yes').click();
    await waitFor(() => p.$('reinstate'));
    expect(text(p.$('detail'))).toContain('Suspended');
    p.$('reinstate').click();
    await waitFor(() => p.$('approve'));
    expect(text(p.$('notice'))).toBe('Profile reinstated. It is waiting for review.');
  });

  test('two admins clashing gets a plain message, not a crash', async () => {
    const { t, adminS } = await setup();
    const p = await pageAs('admin.html', t, adminS);
    await openFirst(p);
    [...t.repos._stores.profiles.values()][0].status = 'verified'; // someone else approved it meanwhile
    p.$('approve').click();
    await waitFor(() => p.$('notice').classList.contains('notice-error'));
    expect(text(p.$('notice'))).toContain('not in a state where that can be done');
  });

  test('the filter and "Show more" page through the list', async () => {
    const { t, adminS } = await setup();
    for (let i = 0; i < 22; i += 1) {
      await submittedProvider(t, {
        phone: `0806${1000000 + i}`,
        profile: { displayName: `Biz ${i}`, categories: ['plumber'], coverage: [{ city: 'abuja', citywide: true }], contactPhones: ['08031234567'], availability: { is24Hours: true } },
      });
    }
    const p = await pageAs('admin.html', t, adminS);
    await waitFor(() => p.$('queue').children.length === 20);
    expect(p.$('more').hidden).toBe(false);
    p.$('more').click();
    await waitFor(() => p.$('queue').children.length === 23);
    expect(p.$('more').hidden).toBe(true);

    p.$('status-filter').value = 'verified';
    p.$('status-filter').dispatchEvent(new p.win.Event('change'));
    await waitFor(() => p.$('queue').children.length === 0 && !p.$('empty').hidden);
  });

  test('profile text from providers is shown as text only: no markup or script from the data runs', async () => {
    const { t, adminS } = await setup();
    const stored = [...t.repos._stores.profiles.values()][0];
    // Bypass the API checks on purpose: pretend hostile text got into the database.
    stored.displayName = '<img src=x onerror=alert(1)>Evil Ltd';
    stored.description = '<script>window.hacked = true</script><b>bold</b>';
    stored.addressLine = '"><svg onload=alert(1)>';
    const p = await pageAs('admin.html', t, adminS);
    await waitFor(() => p.$('queue').children.length === 1);
    expect(p.$('queue').querySelector('img, script, svg, b')).toBeNull();
    expect(text(p.$('queue'))).toContain('<img src=x onerror=alert(1)>Evil Ltd');
    await openFirst(p);
    expect(p.$('detail').querySelector('img, script, svg, b')).toBeNull();
    expect(text(p.$('detail'))).toContain('<script>window.hacked = true</script><b>bold</b>');
    expect(p.win.hacked).toBeUndefined();
  });
});

describe('audit log page', () => {
  async function withHistory() {
    const { t, adminS, first } = await setup();
    const p0 = await pageAs('admin.html', t, adminS);
    await openFirst(p0);
    p0.$('method').value = 'cac_checked';
    p0.$('approve').click();
    await waitFor(() => p0.$('notice').classList.contains('notice-ok'));
    return { t, adminS, first };
  }

  test('shows entries newest first with codes, and never personal data', async () => {
    const { t, adminS } = await withHistory();
    const p = await pageAs('audit.html', t, adminS);
    await waitFor(() => p.$('entries').querySelectorAll('tbody tr').length > 3);
    const rows = [...p.$('entries').querySelectorAll('tbody tr')].map((r) => text(r));
    // Newest first: the page reloads the profile after an approval, and that read is audited too.
    expect(rows[0]).toContain('admin.provider_viewed');
    expect(rows[1]).toContain('admin.provider_approved');
    expect(rows[1]).toContain('from: pending_review, to: verified, method: cac_checked');
    expect(rows[2]).toContain('admin.provider_viewed');
    const everything = text(p.$('entries'));
    for (const s of ['8051112222', '8031234567', 'Ada Rapid Tow', '127.0.0.1']) expect(everything).not.toContain(s);
    expect(p.$('entries').querySelectorAll('th[scope="col"]')).toHaveLength(6);
  });

  test('the filters narrow the list', async () => {
    const { t, adminS } = await withHistory();
    const p = await pageAs('audit.html', t, adminS);
    await waitFor(() => p.$('entries').querySelectorAll('tbody tr').length > 3);
    p.$('f-action').value = 'admin.provider_approved';
    submit(p.$('filters'));
    await waitFor(() => p.$('entries').querySelectorAll('tbody tr').length === 1);
    expect(text(p.$('entries'))).toContain('admin.provider_approved');

    p.$('f-action').value = '';
    p.$('f-role').value = 'provider';
    submit(p.$('filters'));
    await waitFor(() => [...p.$('entries').querySelectorAll('tbody td:nth-child(2)')].every((c) => c.textContent === 'provider')
      && p.$('entries').querySelectorAll('tbody tr').length > 0);

    p.$('f-role').value = 'customer';
    submit(p.$('filters'));
    await waitFor(() => !p.$('empty').hidden);
    expect(p.$('entries').hidden).toBe(true);
  });

  test('"Show more" loads the next page', async () => {
    const { t, adminS } = await withHistory();
    for (let i = 0; i < 60; i += 1) await t.repos.auditModel.create({ actorRole: 'system', action: 'auth.otp_requested', meta: { sent: true } });
    const p = await pageAs('audit.html', t, adminS);
    await waitFor(() => p.$('entries').querySelectorAll('tbody tr').length === 50);
    expect(p.$('more').hidden).toBe(false);
    p.$('more').click();
    await waitFor(() => p.$('entries').querySelectorAll('tbody tr').length > 50);
    expect(p.$('more').hidden).toBe(true);
  });
});
