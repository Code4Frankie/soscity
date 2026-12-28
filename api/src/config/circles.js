// Fixed rules for BangaSOS circles and alerts.
export const MAX_CIRCLES = 5; // circles one person can be in
export const MAX_MEMBERS = 12;
export const INVITE_MS = 48 * 3600_000;
export const ALERT_ACTIVE_MS = 24 * 3600_000; // an alert nobody ended stops showing after a day
export const ALERT_KEEP_MS = 30 * 86_400_000; // then the record is deleted
