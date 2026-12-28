import { createMemorySms } from './memory.js';
import { createAfricasTalkingSms } from './africasTalking.js';

/**
 * SMS is a thin port: { enabled, send(phoneOrPhones, text) -> accepted phones }.
 * 'none' = off. 'memory' = test double. To use another company, add a file next to africasTalking.js.
 */
export function createSms(env, { logger, fetchFn } = {}) {
  if (env.SMS_PROVIDER === 'memory') return createMemorySms();
  if (env.SMS_PROVIDER === 'africastalking') {
    return createAfricasTalkingSms({ username: env.AT_USERNAME, apiKey: env.AT_API_KEY, senderId: env.AT_SENDER_ID, logger, fetchFn });
  }
  return { enabled: false, async send() { throw new Error('SMS is not configured'); } };
}
