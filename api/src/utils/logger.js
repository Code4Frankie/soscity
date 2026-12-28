const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };

// Keys that may hold personal data are never logged, whatever the value.
const SENSITIVE_KEY = /name|phone|email|address|password|token|secret|authorization|cookie|body|text|message|note|nin|bvn|passport|card|account|licen[cs]e|location|lat|lng|ip$/i;
// Values that look like emails or phone numbers are masked even under safe keys.
const EMAIL_LIKE = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const PHONE_LIKE = /\+?\d[\d\s-]{8,}\d/;

function clean(value) {
  if (typeof value === 'string') {
    return EMAIL_LIKE.test(value) || PHONE_LIKE.test(value) ? '[redacted]' : value;
  }
  return value;
}

// Request ids are validated to letters, digits and dashes (see requestId middleware) and must stay traceable,
// even when a UUID happens to contain a long run of digits.
const TRUSTED_KEYS = new Set(['requestId']);

export function sanitize(fields = {}) {
  const out = {};
  for (const [key, value] of Object.entries(fields)) {
    if (TRUSTED_KEYS.has(key)) out[key] = value;
    else out[key] = SENSITIVE_KEY.test(key) ? '[redacted]' : clean(value);
  }
  return out;
}

/** Structured JSON logger. Use references and counts, never personal values. */
export function createLogger({ level = 'info', sink = (line) => process.stdout.write(`${line}\n`) } = {}) {
  const threshold = LEVELS[level] ?? LEVELS.info;
  const write = (lvl, msg, fields) => {
    if (LEVELS[lvl] < threshold) return;
    sink(JSON.stringify({ time: new Date().toISOString(), level: lvl, msg, ...sanitize(fields) }));
  };
  return {
    debug: (m, f) => write('debug', m, f),
    info: (m, f) => write('info', m, f),
    warn: (m, f) => write('warn', m, f),
    error: (m, f) => write('error', m, f),
  };
}
