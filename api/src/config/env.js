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
  // Named test/demo mode. Guarded in production (see loadEnv).
  DEMO_MODE: Joi.boolean().default(false),
  ALLOW_DEMO_IN_PRODUCTION: Joi.boolean().default(false),
  ALLOW_SEED: Joi.boolean().default(false),
  APP_VERSION: Joi.string().default('0.1.0'),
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
  if (value.NODE_ENV === 'production') {
    for (const key of ['MONGODB_URI', 'JWT_SECRET', 'AUDIT_IP_SALT', 'CORS_ORIGINS']) {
      if (!value[key]) problems.push(`${key} is required in production`);
    }
    if (value.DEMO_MODE && !value.ALLOW_DEMO_IN_PRODUCTION) {
      problems.push('DEMO_MODE is on in production without ALLOW_DEMO_IN_PRODUCTION');
    }
    if (value.ALLOW_SEED) problems.push('ALLOW_SEED must not be on in production');
  }
  if (problems.length) throw new Error(`Refusing to start: ${problems.join('; ')}`);

  return Object.freeze({
    ...value,
    isProduction: value.NODE_ENV === 'production',
    corsOrigins: value.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean),
  });
}
