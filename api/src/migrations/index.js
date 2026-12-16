import { Category } from '../models/Category.js';
import { AuditLog } from '../models/AuditLog.js';

/** Each migration must be safe to run twice. */
export const migrations = [
  {
    name: '001-create-indexes',
    up: async () => {
      await Category.createIndexes();
      await AuditLog.createIndexes();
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
