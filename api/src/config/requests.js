// Fixed rules for help requests. Kept as constants so they are reviewed in code, not tweaked per server.
export const REQUEST_OPEN_MS = 2 * 3600_000; // nobody accepted within 2 hours: the request closes by itself
export const MAX_OPEN_PER_PHONE = 3; // stops one number flooding providers
export const REQUEST_KEEP_MS = 30 * 86_400_000; // the whole record, phone included, is deleted after 30 days
