import { AuditLog } from '../models/AuditLog.js';
import { User } from '../models/User.js';
import { OtpChallenge } from '../models/OtpChallenge.js';
import { Session } from '../models/Session.js';
import { ProviderProfile } from '../models/ProviderProfile.js';
import { Circle } from '../models/Circle.js';
import { CircleAlert } from '../models/CircleAlert.js';
import { Complaint } from '../models/Complaint.js';
import { Counter } from '../models/Counter.js';
import { ServiceRequest } from '../models/ServiceRequest.js';

/** Each migration must be safe to run twice. */
export const migrations = [
  {
    name: '001-create-indexes',
    up: async () => {
      await AuditLog.createIndexes();
    },
  },
  {
    name: '002-create-auth-and-profile-indexes',
    up: async () => {
      await User.createIndexes();
      await OtpChallenge.createIndexes();
      await Session.createIndexes();
      await ProviderProfile.createIndexes();
    },
  },
  {
    name: '003-create-search-and-request-indexes',
    up: async () => {
      await ProviderProfile.createIndexes();
      await ServiceRequest.createIndexes();
    },
  },
  {
    name: '004-create-bangasos-indexes',
    up: async () => {
      await Circle.createIndexes();
      await CircleAlert.createIndexes();
    },
  },
  {
    name: '005-create-complaint-and-counter-indexes',
    up: async () => {
      await Complaint.createIndexes();
      await Counter.createIndexes();
    },
  },
  {
    name: '006-create-cluster-indexes',
    up: async () => {
      await Circle.createIndexes();
    },
  },
];

export async function runMigrations({ MigrationModel, list = migrations, logger }) {
  const applied = [];
  for (const migration of list) {
    if (await MigrationModel.exists({ name: migration.name })) continue;
    await migration.up();
    await MigrationModel.create({ name: migration.name });
    applied.push(migration.name);
    logger?.info('migration_applied', { name: migration.name });
  }
  return applied;
}
