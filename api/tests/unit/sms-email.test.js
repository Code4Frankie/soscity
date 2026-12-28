import { createSms } from '../../src/services/sms/index.js';
import { createEmail } from '../../src/services/email/index.js';
import { createMessenger } from '../../src/services/messenger.js';
import { plainName } from '../../src/services/notifications.js';
import { createMemoryRepos } from '../../src/repositories/memory.js';

const ENV = { SMS_PROVIDER: 'africastalking', AT_USERNAME: 'sosapp', AT_API_KEY: 'secret-key', AT_SENDER_ID: 'SOSemerg' };
const reply = (Recipients, status = 201) => ({ ok: status < 300, status, json: async () => ({ SMSMessageData: { Message: '', Recipients } }) });

describe("Africa's Talking", () => {
  test('sends the form they document, to several numbers in one call, and returns only the accepted ones', async () => {
    const calls = [];
    const warnings = [];
    const sms = createSms(ENV, {
      logger: { warn: (...a) => warnings.push(a) },
      fetchFn: async (url, init) => { calls.push([url, init]); return reply([{ number: '+2348031110001', statusCode: 101 }, { number: '+2348031110002', statusCode: 406 }]); },
    });
    expect(await sms.send(['+2348031110001', '+2348031110002'], 'Hello & welcome')).toEqual(['+2348031110001']);
    const [url, init] = calls[0];
    expect(url).toBe('https://api.africastalking.com/version1/messaging');
    expect(init.headers).toEqual({ apiKey: 'secret-key', Accept: 'application/json' });
    expect(Object.fromEntries(new URLSearchParams(init.body.toString()))).toEqual({
      username: 'sosapp', to: '+2348031110001,+2348031110002', message: 'Hello & welcome', bulkSMSMode: '1', from: 'SOSemerg',
    });
    expect(warnings).toEqual([['sms_refused', { statusCode: 406 }]]);
  });

  test('the sandbox user name goes to the test service', async () => {
    let seen;
    const sms = createSms({ ...ENV, AT_USERNAME: 'sandbox', AT_SENDER_ID: undefined }, { fetchFn: async (url, init) => { seen = [url, init.body.has('from')]; return reply([{ number: '+1', statusCode: 101 }]); } });
    await sms.send('+1', 'x');
    expect(seen).toEqual(['https://api.sandbox.africastalking.com/version1/messaging', false]);
  });

  test.each([
    ['a wrong key', async () => reply([], 401), 'http_401'],
    ['a sender name that is not approved', async () => reply([]), 'nobody_accepted'],
    ['a reply we do not understand', async () => ({ ok: true, status: 200, json: async () => { throw new Error('not json'); } }), 'unexpected_reply'],
    ['no connection', async () => { throw new TypeError('fetch failed'); }, 'unreachable'],
    ['no answer in time', async () => { throw new DOMException('late', 'TimeoutError'); }, 'timeout'],
  ])('%s is reported by code, without the key, number or text', async (_, fetchFn, code) => {
    const err = await createSms(ENV, { fetchFn }).send('+2348031110001', 'private words').catch((e) => e);
    expect(err.code).toBe(code);
    expect(JSON.stringify([err.message, err.code])).not.toMatch(/secret-key|803111|private/);
  });
});

test('email goes out over SMTP as plain text from the set address', async () => {
  const seen = [];
  const email = createEmail({ EMAIL_PROVIDER: 'smtp', SMTP_URL: 'smtp://u:p@mail.example:2525', EMAIL_FROM: 'SOS <a@mail.example>' },
    { createTransport: (...options) => { seen.push(options); return { sendMail: async (m) => seen.push(m) }; } });
  await email.send({ to: 'b@example.com', subject: 'Hi', text: 'Words' });
  expect(seen[0][0].url).toBe('smtp://u:p@mail.example:2525');
  expect(seen[0][1]).toEqual({ from: 'SOS <a@mail.example>' });
  expect(seen[1]).toEqual({ to: 'b@example.com', subject: 'Hi', text: 'Words' });
});

describe('messenger', () => {
  function setup({ dailyLimit = 4, send = async (to) => [to].flat() } = {}) {
    const sent = [];
    const errors = [];
    const messenger = createMessenger({
      sms: { enabled: true, send: async (to, words) => { sent.push(words); return send(to); } },
      email: { enabled: false }, counterRepo: createMemoryRepos().counterRepo, dailyLimit, logger: { error: (...a) => errors.push(a) },
    });
    return { messenger, sent, errors };
  }

  test('alerts stop at half the daily limit, codes at the full limit, and SOS texts are never stopped by it', async () => {
    const { messenger, sent, errors } = setup();
    for (let i = 0; i < 4; i += 1) await messenger.notify({ kind: 'k', phone: '+1', words: 'alert' });
    for (let i = 0; i < 4; i += 1) messenger.code('+1', 'code');
    await messenger.idle();
    expect(await messenger.urgent(['+1', '+2'], 'sos')).toBe(2);
    expect(sent).toEqual(['alert', 'alert', 'code', 'code', 'sos']);
    expect(errors).toHaveLength(4);
  });

  test('a provider that is down never throws at the person, and is logged by code only', async () => {
    const { messenger, errors } = setup({ send: async () => { throw Object.assign(new Error('to +2348031110001'), { code: 'http_500' }); } });
    expect(await messenger.notify({ kind: 'k', phone: '+2348031110001', words: 'x' })).toBe(false);
    messenger.code('+2348031110001', 'x');
    await messenger.idle();
    expect(errors).toEqual([['sending_failed', { kind: 'k', code: 'http_500' }], ['sending_failed', { kind: 'code', code: 'http_500' }]]);
  });
});

test('names in texts lose accents, links and tricks', () => {
  expect(plainName('Bọ́lá Adé', 'x')).toBe('Bola Ade');
  expect(plainName('Win http://evil.ng/a now', 'x')).toBe('Win httpevilnga now');
  expect(plainName('🚨', 'Someone')).toBe('Someone');
  expect(plainName(null, 'Someone')).toBe('Someone');
});
