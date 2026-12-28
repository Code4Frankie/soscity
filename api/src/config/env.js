import Joi from 'joi';

const schema = Joi.object({
  NODE_ENV: Joi.string().valid('development', 'test', 'production').default('development'),
  PORT: Joi.number().port().default(4000),
  MONGODB_URI: Joi.string().uri({ scheme: ['mongodb', 'mongodb+srv'] }),
  JWT_SECRET: Joi.string().min(32),
  AUDIT_IP_SALT: Joi.string().min(16),
  CORS_ORIGINS: Joi.string().allow('').default(''),
  LOG_LEVEL: Joi.string().valid('debug', 'info', 'warn', 'error').default('info'),
  RATE_LIMIT_PER_MIN: Joi.number().integer().min(1).default(120),
  AUTH_RATE_LIMIT_PER_MIN: Joi.number().integer().min(1).default(10),
  HELP_REQUEST_LIMIT_PER_MIN: Joi.number().integer().min(1).default(5),
  ACCESS_TOKEN_TTL_SECONDS: Joi.number().integer().min(60).max(3600).default(900),
  REFRESH_TOKEN_TTL_DAYS: Joi.number().integer().min(1).max(90).default(30),
  BCRYPT_ROUNDS: Joi.number().integer().min(4).max(15).default(12),
  // 'none' = phone codes disabled; 'memory' = in-process test double (refused in production).
  // 'africastalking' = real texts, needs the AT_ settings below.
  SMS_PROVIDER: Joi.string().empty('').valid('none', 'memory', 'africastalking').default('none'),
  AT_USERNAME: Joi.string().trim().empty(''),
  AT_API_KEY: Joi.string().trim().empty(''),
  AT_SENDER_ID: Joi.string().trim().empty('').max(11), // the approved sender name
  SMS_DAILY_LIMIT: Joi.number().integer().min(1).default(1000),
  // 'smtp' works with any email company, and needs SMTP_URL and EMAIL_FROM.
  EMAIL_PROVIDER: Joi.string().empty('').valid('none', 'memory', 'smtp').default('none'),
  SMTP_URL: Joi.string().trim().empty('').uri({ scheme: ['smtp', 'smtps'] }),
  EMAIL_FROM: Joi.string().trim().empty('').max(200).pattern(/^[^<>\r\n]*<?[^<>\s@]+@[^<>\s@]+>?$/),
  STAFF_ALERT_EMAIL: Joi.string().trim().empty('').email({ tlds: false }), // told about new profiles and complaints
  WEB_URL: Joi.string().trim().empty('').uri({ scheme: ['http', 'https'] }), // for links in messages; defaults to the first CORS origin
  // Named test/demo mode. Guarded in production (see loadEnv).
  DEMO_MODE: Joi.boolean().default(false),
  ALLOW_DEMO_IN_PRODUCTION: Joi.boolean().default(false),
  ALLOW_SEED: Joi.boolean().default(false),
  APP_VERSION: Joi.string().default('0.6.0'),
}).unknown(true);

/**
 * Validate environment. Error messages name variables only, never their values.
 * Production refuses to start when a required secret is missing or a demo
 * setting is on without the explicit allow flag.
 */
export function loadEnv(source = process.env) {
  const { value, error } = schema.validate(source, { abortEarly: false, errors: { label: 'key' } });
  if (error) {
    throw new Error(`Invalid environment: ${error.details.map((d) => d.message).join('; ')}`);
  }

  const problems = [];
  const needs = (setting, on, keys) => {
    if (on) for (const key of keys) if (!value[key]) problems.push(`${key} is required when ${setting}`);
  };
  needs('SMS_PROVIDER=africastalking', value.SMS_PROVIDER === 'africastalking', ['AT_USERNAME', 'AT_API_KEY']);
  needs('EMAIL_PROVIDER=smtp', value.EMAIL_PROVIDER === 'smtp', ['SMTP_URL', 'EMAIL_FROM']);
  if (value.NODE_ENV === 'production') {
    for (const key of ['MONGODB_URI', 'JWT_SECRET', 'AUDIT_IP_SALT', 'CORS_ORIGINS']) {
      if (!value[key]) problems.push(`${key} is required in production`);
    }
    if (value.DEMO_MODE && !value.ALLOW_DEMO_IN_PRODUCTION) {
      problems.push('DEMO_MODE is on in production without ALLOW_DEMO_IN_PRODUCTION');
    }
    if (value.ALLOW_SEED) problems.push('ALLOW_SEED must not be on in production');
    if (value.SMS_PROVIDER === 'memory') problems.push('SMS_PROVIDER=memory is a test double and is refused in production');
    if (value.EMAIL_PROVIDER === 'memory') problems.push('EMAIL_PROVIDER=memory is a test double and is refused in production');
    if (value.BCRYPT_ROUNDS < 10) problems.push('BCRYPT_ROUNDS must be at least 10 in production');
  }
  if (problems.length) throw new Error(`Refusing to start: ${problems.join('; ')}`);

  const corsOrigins = value.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean);
  return Object.freeze({
    ...value,
    isProduction: value.NODE_ENV === 'production',
    corsOrigins,
    webUrl: (value.WEB_URL ?? corsOrigins[0] ?? '').replace(/\/+$/, ''),
  });
}
