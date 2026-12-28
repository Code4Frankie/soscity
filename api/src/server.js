import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import { loadEnv } from './config/env.js';
import { createLogger } from './utils/logger.js';
import { createApp } from './app.js';
import { createMongoRepos } from './repositories/mongo.js';
import { createMemoryRepos } from './repositories/memory.js';
import { createSms } from './services/sms/index.js';
import { createEmail } from './services/email/index.js';

let env;
try {
  env = loadEnv();
} catch (err) {
  process.stderr.write(`${err.message}\n`);
  process.exit(1);
}

const logger = createLogger({ level: env.LOG_LEVEL });
if (env.DEMO_MODE) {
  logger.warn('DEMO_MODE is ON. Demo behaviour is active (codes shown on screen). Never use with real users.');
}

mongoose.set('sanitizeFilter', true); // blocks NoSQL operator injection in filters

let repos;
if (env.MONGODB_URI) {
  await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 8000 });
  logger.info('database_connected');
  repos = createMongoRepos();
} else {
  logger.warn('No MONGODB_URI set: using in-memory data (development only; everything is lost on restart).');
  repos = createMemoryRepos();
}

let secret = env.JWT_SECRET;
if (!secret) {
  secret = randomBytes(32).toString('hex'); // development only: production requires JWT_SECRET
  logger.warn('No JWT_SECRET set: using a temporary one. Sign-ins end when the server restarts.');
}

const sms = createSms(env, { logger });
const email = createEmail(env);
if (!sms.enabled && !env.DEMO_MODE) logger.warn('Phone codes are off (SMS_PROVIDER=none). Customer sign-in will answer 503.');
if (env.SMS_PROVIDER === 'africastalking' && !env.AT_SENDER_ID) logger.warn('AT_SENDER_ID is not set: texts may not reach Nigerian phones until the sender name is approved and set.');
if (!email.enabled) logger.warn('Email is off (EMAIL_PROVIDER=none).');

const app = createApp({
  env, logger, secret,
  isDbReady: () => (env.MONGODB_URI ? mongoose.connection.readyState === 1 : true),
  deps: { ...repos, sms, email },
});

const server = app.listen(env.PORT, () => logger.info('server_started', { port: env.PORT }));

const shutdown = () => {
  logger.info('shutting_down');
  server.close(async () => {
    await app.locals.idle(); // let texts that are already on their way finish
    await mongoose.disconnect();
    process.exit(0);
  });
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
