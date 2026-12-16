import { loadEnv } from '../../src/config/env.js';
import { createLogger } from '../../src/utils/logger.js';
import { createApp } from '../../src/app.js';

export function makeApp(envOverrides = {}, { dbReady = false } = {}) {
  const lines = [];
  const env = loadEnv({ NODE_ENV: 'test', CORS_ORIGINS: 'http://allowed.test', ...envOverrides });
  const logger = createLogger({ level: 'debug', sink: (l) => lines.push(l) });
  const app = createApp({ env, logger, isDbReady: () => dbReady });
  return { app, lines, env };
}
