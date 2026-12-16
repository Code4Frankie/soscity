import mongoose from 'mongoose';
import { loadEnv } from './config/env.js';
import { createLogger } from './utils/logger.js';
import { createApp } from './app.js';

let env;
try {
  env = loadEnv();
} catch (err) {
  process.stderr.write(`${err.message}\n`);
  process.exit(1);
}

const logger = createLogger({ level: env.LOG_LEVEL });
if (env.DEMO_MODE) {
  logger.warn('DEMO_MODE is ON. Demo behaviour is active. Never use with real users.');
}

mongoose.set('sanitizeFilter', true); // blocks NoSQL operator injection in filters
const app = createApp({ env, logger, isDbReady: () => mongoose.connection.readyState === 1 });

if (env.MONGODB_URI) {
  await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 8000 });
  logger.info('database_connected');
} else {
  logger.warn('No MONGODB_URI set: running without a database (development only).');
}

const server = app.listen(env.PORT, () => logger.info('server_started', { port: env.PORT }));

const shutdown = () => {
  logger.info('shutting_down');
  server.close(async () => {
    await mongoose.disconnect();
    process.exit(0);
  });
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
