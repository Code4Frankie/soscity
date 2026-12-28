const LIVE = 'https://api.africastalking.com/version1/messaging';
const SANDBOX = 'https://api.sandbox.africastalking.com/version1/messaging';
const ACCEPTED = new Set([100, 101, 102]); // processed, sent, queued
const TIMEOUT_MS = 10_000;

const failure = (code) => Object.assign(new Error('The SMS provider did not accept the message'), { code: String(code) });

/**
 * Africa's Talking bulk SMS. The username "sandbox" uses their free test service, which never reaches a real phone.
 * Errors and logs carry status codes only, never numbers, message text or the key.
 */
export function createAfricasTalkingSms({ username, apiKey, senderId, logger, fetchFn = fetch }) {
  const url = username === 'sandbox' ? SANDBOX : LIVE;
  return {
    enabled: true,

    /** Sends one text to one number or many. Returns the numbers that were accepted; throws if the whole call failed. */
    async send(to, text) {
      const body = new URLSearchParams({ username, to: [to].flat().join(','), message: text, bulkSMSMode: '1' });
      if (senderId) body.set('from', senderId);
      let res;
      try {
        res = await fetchFn(url, {
          method: 'POST', headers: { apiKey, Accept: 'application/json' }, body, signal: AbortSignal.timeout(TIMEOUT_MS),
        });
      } catch (err) {
        throw failure(err.name === 'TimeoutError' ? 'timeout' : 'unreachable');
      }
      if (!res.ok) throw failure(`http_${res.status}`);
      let recipients;
      try { recipients = (await res.json()).SMSMessageData.Recipients; } catch { recipients = null; }
      if (!Array.isArray(recipients)) throw failure('unexpected_reply');
      // They answer 201 with nobody listed when, for example, the sender name is not approved.
      if (!recipients.length) throw failure('nobody_accepted');

      for (const r of recipients) {
        if (!ACCEPTED.has(Number(r.statusCode))) logger?.warn('sms_refused', { statusCode: Number(r.statusCode) });
      }
      return recipients.filter((r) => ACCEPTED.has(Number(r.statusCode))).map((r) => r.number);
    },
  };
}
