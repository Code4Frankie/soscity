import { runMigrations } from '../../src/migrations/index.js';
import { categories } from '../../scripts/seed-data.js';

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

describe('seed data', () => {
  test('slugs are unique and parents exist', () => {
    const slugs = categories.map((c) => c.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const c of categories) if (c.parentSlug) expect(slugs).toContain(c.parentSlug);
  });
});
