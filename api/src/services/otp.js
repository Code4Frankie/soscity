import { deriveKey, hmac, randomCode, safeEqualHex } from '../utils/crypto.js';
import {
  OTP_TTL_MS, OTP_RESEND_COOLDOWN_MS, OTP_MAX_PER_HOUR, OTP_MAX_ATTEMPTS,
} from '../config/auth.js';

/**
 * One-time codes. The phone number is stored only as a keyed hash, the code only as a keyed hash.
 * request() never tells the caller whether a code was really sent (no existence or rate-limit leaks).
 */
export function createOtpService({ otpRepo, messenger, secret, demoMode = false, logger, clock = () => new Date() }) {
  const phoneKey = deriveKey(secret, 'otp-phone');
  const codeKey = deriveKey(secret, 'otp-code');
  const phoneHash = (phone) => hmac(phoneKey, phone);
  const codeHash = (ph, purpose, code) => hmac(codeKey, `${ph}:${purpose}:${code}`);

  return {
    /** `phone` is a number, or an email address for customers who sign in by email. */
    async request(phone, purpose, { byEmail = false } = {}) {
      const now = clock();
      const ph = phoneHash(phone);

      const latest = await otpRepo.latestCreatedAt(ph);
      if (latest && now - latest < OTP_RESEND_COOLDOWN_MS) return { sent: false };

      const lastHour = await otpRepo.countSince(ph, new Date(now.getTime() - 3600_000));
      if (lastHour >= OTP_MAX_PER_HOUR) {
        logger?.warn('security_alert', { type: 'otp_hourly_cap', count: lastHour });
        return { sent: false };
      }

      const code = randomCode();
      await otpRepo.create({
        phoneHash: ph, purpose, codeHash: codeHash(ph, purpose, code),
        createdAt: now, expiresAt: new Date(now.getTime() + OTP_TTL_MS),
      });
      const words = `Your SOSemergency code is ${code}. It expires in 5 minutes. Do not share it with anyone.`;
      if (byEmail) messenger.codeByEmail(phone, words);
      else if (messenger.textsOn) {
        // Sent in the background, so the time taken never shows whether a code really went out.
        messenger.code(phone, words);
      }
      return demoMode ? { sent: true, demoCode: code } : { sent: true };
    },

    async verify(phone, purpose, code) {
      const now = clock();
      const ph = phoneHash(phone);
      const challenge = await otpRepo.findActive(ph, purpose, now);
      if (!challenge || challenge.attempts >= OTP_MAX_ATTEMPTS) return false;
      await otpRepo.incrementAttempts(challenge.id);
      if (!safeEqualHex(codeHash(ph, purpose, code), challenge.codeHash)) return false;
      return otpRepo.consume(challenge.id); // false if someone else used it first
    },
  };
}
