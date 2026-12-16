import mongoose from 'mongoose';
import { loadEnv } from '../src/config/env.js';
import { Category } from '../src/models/Category.js';
import { categories } from './seed-data.js';

// Seed mode is a named mode with guards: it needs ALLOW_SEED=true and never runs in production.
const env = loadEnv();
if (env.isProduction) throw new Error('Refusing to seed: NODE_ENV is production.');
if (!env.ALLOW_SEED) throw new Error('Refusing to seed: set ALLOW_SEED=true to confirm.');
if (!env.MONGODB_URI) throw new Error('MONGODB_URI is required to seed.');

await mongoose.connect(env.MONGODB_URI);
for (const c of categories) {
  await Category.updateOne({ slug: c.slug }, { $set: { ...c, isTestData: true } }, { upsert: true });
}
process.stdout.write(`Seeded ${categories.length} categories (marked as test data).\n`);
await mongoose.disconnect();
