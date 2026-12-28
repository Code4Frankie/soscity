// Fixed rules for BangaSOS circles and alerts.
export const MAX_CIRCLES = 5; // circles one person can be in
export const MAX_MEMBERS = 12;
export const INVITE_MS = 48 * 3600_000;
// A cluster is a street, estate, school or workplace. A leader approves everyone who joins, so its link can last longer.
export const MAX_CLUSTERS = 3;
export const MAX_CLUSTER_MEMBERS = 100;
export const MAX_LEADERS = 3; // the owner and two others
export const MAX_WAITING = 50;
export const CLUSTER_INVITE_MS = 14 * 86_400_000;
export const ALERT_ACTIVE_MS = 24 * 3600_000; // an alert nobody ended stops showing after a day
export const ALERT_KEEP_MS = 30 * 86_400_000; // then the record is deleted
