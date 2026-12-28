// Fixed rules for sign-in. Kept as constants so they are reviewed in code, not tweaked per server.
export const OTP_TTL_MS = 5 * 60_000;
export const OTP_RESEND_COOLDOWN_MS = 60_000;
export const OTP_MAX_PER_HOUR = 5;
export const OTP_MAX_ATTEMPTS = 5;
export const LOGIN_MAX_ATTEMPTS = 5;
export const LOCK_MS = 15 * 60_000;
export const ROLES = ['customer', 'provider', 'admin'];
