import { loadEnv } from '../../src/config/env.js';
import { createLogger } from '../../src/utils/logger.js';
import { createApp } from '../../src/app.js';
import { createMemoryRepos } from '../../src/repositories/memory.js';
import { createSms } from '../../src/services/sms/index.js';
import { createEmail } from '../../src/services/email/index.js';

/** Builds the app with in-memory repositories and the SMS test double. `clock` lets tests move time. */
export function makeApp(envOverrides = {}, { dbReady = false, extraRoutes, clock } = {}) {
  const lines = [];
  const env = loadEnv({
    NODE_ENV: 'test',
    CORS_ORIGINS: 'http://allowed.test',
    SMS_PROVIDER: 'memory',
    EMAIL_PROVIDER: 'memory',
    BCRYPT_ROUNDS: '4',
    AUTH_RATE_LIMIT_PER_MIN: '1000',
    JWT_SECRET: 't'.repeat(40),
    AUDIT_IP_SALT: 's'.repeat(20),
    ...envOverrides,
  });
  const logger = createLogger({ level: 'debug', sink: (l) => lines.push(l) });
  const repos = createMemoryRepos();
  const sms = createSms(env);
  const email = createEmail(env);
  const app = createApp({ env, logger, isDbReady: () => dbReady, deps: { ...repos, sms, email, clock }, extraRoutes });
  return { app, lines, env, repos, sms, email, idle: app.locals.idle };
}

/** A clock tests can move forward. */
export function fakeClock(start = '2026-12-20T10:00:00Z') {
  let t = new Date(start);
  const clock = () => new Date(t);
  clock.advance = (ms) => { t = new Date(t.getTime() + ms); };
  return clock;
}
