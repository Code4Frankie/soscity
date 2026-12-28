import { createMemoryRepos } from '../../src/repositories/memory.js';
import { createMemorySms } from '../../src/services/sms/memory.js';
import { createMessenger } from '../../src/services/messenger.js';
import { createOtpService } from '../../src/services/otp.js';
import { fakeClock } from '../helpers/makeApp.js';

const PHONE = '+2348031234567';
function setup(extra = {}) {
  const clock = fakeClock();
  const repos = createMemoryRepos();
  const sms = createMemorySms();
  const messenger = createMessenger({ sms, email: { enabled: false }, counterRepo: repos.counterRepo, dailyLimit: 1000, clock });
  const otp = createOtpService({ otpRepo: repos.otpRepo, messenger, secret: 'k'.repeat(32), clock, ...extra });
  const { request } = otp;
  otp.request = async (...args) => { const r = await request(...args); await messenger.idle(); return r; }; // codes go out in the background
  return { clock, repos, sms, otp };
}

describe('otp service', () => {
  test('a sent code verifies once and only once', async () => {
    const { otp, sms } = setup();
    expect((await otp.request(PHONE, 'login')).sent).toBe(true);
    const code = sms.lastCode(PHONE);
    expect(code).toMatch(/^\d{6}$/);
    expect(await otp.verify(PHONE, 'login', code)).toBe(true);
    expect(await otp.verify(PHONE, 'login', code)).toBe(false);
  });

  test('a code for one purpose does not work for another, or for another phone', async () => {
    const { otp, sms } = setup();
    await otp.request(PHONE, 'login');
    const code = sms.lastCode(PHONE);
    expect(await otp.verify(PHONE, 'register', code)).toBe(false);
    expect(await otp.verify('+2348039999999', 'login', code)).toBe(false);
  });

  test('five wrong tries kill the code, even if the right one follows', async () => {
    const { otp, sms } = setup();
    await otp.request(PHONE, 'login');
    const code = sms.lastCode(PHONE);
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i += 1) expect(await otp.verify(PHONE, 'login', wrong)).toBe(false);
    expect(await otp.verify(PHONE, 'login', code)).toBe(false);
  });

  test('a code expires after five minutes', async () => {
    const { otp, sms, clock } = setup();
    await otp.request(PHONE, 'login');
    const code = sms.lastCode(PHONE);
    clock.advance(5 * 60_000 + 1000);
    expect(await otp.verify(PHONE, 'login', code)).toBe(false);
  });

  test('requests inside the resend cooldown are silently ignored', async () => {
    const { otp, sms, clock } = setup();
    expect((await otp.request(PHONE, 'login')).sent).toBe(true);
    expect((await otp.request(PHONE, 'login')).sent).toBe(false);
    expect(sms.messages).toHaveLength(1);
    clock.advance(61_000);
    expect((await otp.request(PHONE, 'login')).sent).toBe(true);
  });

  test('at most five codes per hour per phone, and the cap raises an alert', async () => {
    const warnings = [];
    const { otp, sms, clock } = setup({ logger: { warn: (m, f) => warnings.push([m, f]) } });
    for (let i = 0; i < 5; i += 1) { expect((await otp.request(PHONE, 'login')).sent).toBe(true); clock.advance(61_000); }
    expect((await otp.request(PHONE, 'login')).sent).toBe(false);
    expect(sms.messages).toHaveLength(5);
    expect(warnings[0]).toEqual(['security_alert', { type: 'otp_hourly_cap', count: 5 }]);
    expect(JSON.stringify(warnings)).not.toContain('803');
  });

  test('neither the phone number nor the code is stored in clear', async () => {
    const { otp, sms, repos } = setup();
    await otp.request(PHONE, 'login');
    const stored = JSON.stringify([...repos._stores.otps.values()]);
    expect(stored).not.toContain(PHONE);
    expect(stored).not.toContain('8031234567');
    expect(stored).not.toContain(sms.lastCode(PHONE));
  });

  test('demo mode hands the code back; normal mode never does', async () => {
    expect((await setup({ demoMode: true }).otp.request(PHONE, 'login')).demoCode).toMatch(/^\d{6}$/);
    expect((await setup().otp.request(PHONE, 'login')).demoCode).toBeUndefined();
  });
});
