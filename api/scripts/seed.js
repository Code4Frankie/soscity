import mongoose from 'mongoose';
import { loadEnv } from '../src/config/env.js';
import { createMongoRepos } from '../src/repositories/mongo.js';
import { demoProviders } from './seed-data.js';

// Seed mode is a named mode with guards: it needs ALLOW_SEED=true and never runs in production.
const env = loadEnv();
if (env.isProduction) throw new Error('Refusing to seed: NODE_ENV is production.');
if (!env.ALLOW_SEED) throw new Error('Refusing to seed: set ALLOW_SEED=true to confirm.');
if (!env.MONGODB_URI) throw new Error('MONGODB_URI is required to seed.');

await mongoose.connect(env.MONGODB_URI);
const { userRepo, profileRepo } = createMongoRepos();
for (const d of demoProviders) {
  const user = (await userRepo.findByPhone(d.phone))
    ?? (await userRepo.create({ phone: d.phone, role: 'provider', accountType: d.accountType, isTestData: true }));
  await profileRepo.upsertForUser(user.id, {
    ...d.profile, accountType: d.accountType, email: undefined, contactEmail: null, addressLine: null,
    cacNumber: d.profile.cacNumber ?? null, status: 'verified', isTestData: true,
  });
}
process.stdout.write(`Seeded ${demoProviders.length} demo providers (marked as test data, verified, no password).\n`);
await mongoose.disconnect();
