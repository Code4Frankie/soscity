import mongoose from 'mongoose';
import { loadEnv } from '../src/config/env.js';
import { createMongoRepos } from '../src/repositories/mongo.js';
import { createPasswordService } from '../src/services/password.js';
import { recordAudit } from '../src/services/audit.js';
import { normalisePhone } from '../src/utils/phone.js';
import { randomToken } from '../src/utils/crypto.js';

// Usage (from api/):  node scripts/create-admin.js --phone 08012345678
// Creates an admin with a one-time temporary password that must be changed at first sign-in.
const env = loadEnv();
const arg = process.argv[process.argv.indexOf('--phone') + 1];
const phone = normalisePhone(arg ?? '');
if (!phone) throw new Error('Give a valid Nigerian mobile number: --phone 08012345678');
if (!env.MONGODB_URI) throw new Error('MONGODB_URI is required');

await mongoose.connect(env.MONGODB_URI);
const { userRepo, auditModel } = createMongoRepos();
if (await userRepo.findByPhone(phone)) throw new Error('A user with that phone already exists. Nothing was changed.');

const temporary = randomToken().slice(0, 16);
const passwords = createPasswordService({ rounds: env.BCRYPT_ROUNDS });
const admin = await userRepo.create({
  phone, role: 'admin', passwordHash: await passwords.hash(temporary), mustChangePassword: true, phoneVerifiedAt: new Date(),
});
await recordAudit(auditModel, { actorRole: 'system', action: 'admin.created', targetType: 'user', targetRef: admin.id },
  { ipSalt: env.AUDIT_IP_SALT ?? 'development-only-salt' });

process.stdout.write(`Admin created. Temporary password (shown once, change it at first sign-in):\n${temporary}\n`);
await mongoose.disconnect();
