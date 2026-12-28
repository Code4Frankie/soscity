import { loadEnv } from '../src/config/env.js';
import { createSms } from '../src/services/sms/index.js';
import { createEmail } from '../src/services/email/index.js';
import { normalisePhone } from '../src/utils/phone.js';

// Usage (from api/):  node scripts/check-messages.js --phone 08012345678 --email you@example.com
// Sends one real test text and/or email with the settings in this terminal, and says plainly what happened.
const env = loadEnv();
const arg = (flag) => (process.argv.includes(flag) ? process.argv[process.argv.indexOf(flag) + 1] : null);
const say = (line) => process.stdout.write(`${line}\n`);
const HELP = {
  http_401: 'The username and API key do not match. The key must belong to the same app as AT_USERNAME.',
  nobody_accepted: 'The provider accepted nobody. The sender name is probably not approved yet, or is typed differently.',
  timeout: 'The provider did not answer in time. Try again.', unreachable: 'Could not reach the provider from here.',
  EAUTH: 'The email user name or password in SMTP_URL is wrong.',
  ETIMEDOUT: 'Could not connect. Free Render plans block ports 25, 465 and 587: use port 2525 or a paid plan.',
  ECONNECTION: 'Could not connect. Check the address and port in SMTP_URL.', ESOCKET: 'Could not connect. Check the address and port in SMTP_URL.', EDNS: 'The address in SMTP_URL was not found.',
};
const LOGGER = { warn: (message, { statusCode }) => say(`The provider refused the number (code ${statusCode}).${statusCode === 405 ? ' The account has no credit.' : ''}`) };

async function attempt(label, on, run) {
  if (!on) { say(`${label}: switched off in these settings.`); process.exitCode = 1; return; }
  try {
    const ok = await run();
    say(ok === false ? `${label}: NOT accepted.` : `${label}: accepted by the provider. Check that it arrives.`);
    if (ok === false) process.exitCode = 1;
  } catch (err) {
    say(`${label}: FAILED (${err.code ?? err.name}). ${HELP[err.code] ?? ''}`);
    process.exitCode = 1;
  }
}

const [rawPhone, to] = [arg('--phone'), arg('--email')];
if (!rawPhone && !to) throw new Error('Give --phone 08012345678, --email you@example.com, or both.');
if (rawPhone) {
  const phone = normalisePhone(rawPhone);
  if (!phone) throw new Error('That is not a valid Nigerian mobile number.');
  const sms = createSms(env, { logger: LOGGER });
  await attempt('Text', sms.enabled, async () => (await sms.send(phone, 'SOSemergency test message. Texts are working.')).length > 0);
}
if (to) {
  const email = createEmail(env);
  await attempt('Email', email.enabled, () => email.send({ to, subject: 'SOSemergency test', text: 'Email is working.' }));
}
