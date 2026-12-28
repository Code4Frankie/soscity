export const MAX_PROVIDERS_ALERTED = 10; // per request, so one request cannot use up the SMS budget
export const MAX_ALERTS_PER_PROVIDER_DAY = 20;
export const MAX_TEXTED_SOS_PER_DAY = 5; // per person; the alert itself always works
export const MAX_SOS_TEXTS = 100; // people texted per alert: circles first, then cluster leaders, then other members
export const MAX_EMAIL_CODES_PER_DAY = 200; // free email plans are small, and SOS emails must still get out
export const COUNTER_KEEP_MS = 2 * 24 * 3600_000;
export const SENDING_MS = 60_000; // after this, an unfinished batch is shown as not sent
