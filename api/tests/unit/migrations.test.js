import { runMigrations } from '../../src/migrations/index.js';

function fakeMigrationModel() {
  const names = new Set();
  return {
    names,
    exists: async ({ name }) => (names.has(name) ? { _id: name } : null),
    create: async ({ name }) => names.add(name),
  };
}

describe('migrations', () => {
  test('are idempotent: second run applies nothing', async () => {
    const model = fakeMigrationModel();
    let runs = 0;
    const list = [{ name: '001-test', up: async () => { runs += 1; } }];
    expect(await runMigrations({ MigrationModel: model, list })).toEqual(['001-test']);
    expect(await runMigrations({ MigrationModel: model, list })).toEqual([]);
    expect(runs).toBe(1);
  });
});
