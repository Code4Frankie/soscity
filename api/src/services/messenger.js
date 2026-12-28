import {
  COUNTER_KEEP_MS, MAX_ALERTS_PER_PROVIDER_DAY, MAX_EMAIL_CODES_PER_DAY, MAX_TEXTED_SOS_PER_DAY,
} from '../config/messages.js';

/**
 * Sends texts and emails without ever holding up or breaking what the person was doing.
 * Budget: ordinary alerts stop at half the daily SMS limit, sign-in codes at the full limit, and BangaSOS texts
 * are outside it (they have their own limit per person), so a flood of requests cannot silence an emergency.
 */
export function createMessenger({ sms, email, counterRepo, dailyLimit, logger, clock = () => new Date() }) {
  const pending = new Set();
  const today = () => clock().toISOString().slice(0, 10);
  const take = (key, limit) => counterRepo.take(`${key}:${today()}`, limit, new Date(clock().getTime() + COUNTER_KEEP_MS));

  /** Runs in the background. Failures are logged by code only. */
  function later(kind, work) {
    const job = Promise.resolve().then(work)
      .catch((err) => logger?.error('sending_failed', { kind, code: String(err.code ?? err.name) }));
    pending.add(job);
    job.finally(() => pending.delete(job));
  }

  async function text(kind, to, words, limit) {
    if (!sms.enabled || !to) return false;
    if (!(await take('sms', limit))) {
      logger?.error('sms_daily_limit_reached', { kind });
      return false;
    }
    return (await sms.send(to, words)).length > 0;
  }

  return {
    failed: (kind, err) => logger?.error('sending_failed', { kind, code: String(err?.code ?? err?.name) }),
    textsOn: sms.enabled,
    emailOn: email.enabled,
    later,
    /** Waits for everything still being sent: used at shutdown and in tests. */
    async idle() { while (pending.size) await Promise.all(pending); },

    code: (phone, words) => later('code', () => text('code', phone, words, dailyLimit)),
    codeByEmail: (address, words) => later('email_code', async () => {
      if (!email.enabled) return;
      if (await take('email-code', MAX_EMAIL_CODES_PER_DAY)) await email.send({ to: address, subject: 'Your SOSemergency code', text: words });
      else logger?.error('email_code_limit_reached', { kind: 'email_code' });
    }),

    /** One ordinary alert to one person, by text and by email where there is one. Returns true if either was accepted. */
    async notify({ kind, phone, address, subject, words }) {
      const results = await Promise.allSettled([
        text(kind, phone, words, Math.ceil(dailyLimit / 2)),
        email.enabled && address ? email.send({ to: address, subject, text: words }).then(() => true) : false,
      ]);
      for (const r of results) if (r.status === 'rejected') logger?.error('sending_failed', { kind, code: String(r.reason.code ?? r.reason.name) });
      return results.some((r) => r.value === true);
    },
    mayAlertProvider: (profileId) => take(`provider:${profileId}`, MAX_ALERTS_PER_PROVIDER_DAY),
    mayTextSos: (userId) => take(`sos:${userId}`, MAX_TEXTED_SOS_PER_DAY),

    /** One text to a whole circle at once. Returns how many people it was accepted for. */
    async urgent(phones, words) { return (await sms.send(phones, words)).length; },
    /** One email each, so nobody sees another address. Returns how many were accepted. */
    async urgentEmail(addresses, subject, words) {
      const results = await Promise.allSettled(addresses.map((to) => email.send({ to, subject, text: words })));
      const failed = results.filter((r) => r.status === 'rejected');
      if (failed.length) logger?.error('sending_failed', { kind: 'sos_email', count: failed.length });
      return results.length - failed.length;
    },
  };
}
