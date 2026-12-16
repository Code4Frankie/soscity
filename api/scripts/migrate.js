import mongoose from 'mongoose';
import { loadEnv } from '../src/config/env.js';
import { createLogger } from '../src/utils/logger.js';
import { Migration } from '../src/models/Migration.js';
import { runMigrations } from '../src/migrations/index.js';

const env = loadEnv();
const logger = createLogger({ level: env.LOG_LEVEL });
if (!env.MONGODB_URI) throw new Error('MONGODB_URI is required to run migrations');

await mongoose.connect(env.MONGODB_URI);
const applied = await runMigrations({ MigrationModel: Migration, logger });
logger.info('migrations_done', { count: applied.length });
await mongoose.disconnect();
