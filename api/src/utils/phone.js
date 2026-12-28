// Launch markets are Lagos and Abuja, so v1 accepts Nigerian mobile numbers only.
const NG_MOBILE = /^\+234[789][01]\d{8}$/;

/** Returns E.164 (+234...) or null. Accepts 0801..., 234801..., +234801... with spaces/dashes. */
export function normalisePhone(input) {
  if (typeof input !== 'string') return null;
  let s = input.replace(/[\s()-]/g, '');
  if (/^0\d{10}$/.test(s)) s = `+234${s.slice(1)}`;
  else if (/^234\d{10}$/.test(s)) s = `+${s}`;
  return NG_MOBILE.test(s) ? s : null;
}
