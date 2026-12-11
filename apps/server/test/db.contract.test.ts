import { afterAll, describe } from 'vitest';
import { loadMigrationFiles, runMigrations } from '../src/db/migrate';
import { createMemoryStore } from '../src/db/repositories/memory';
import { createPostgresStore } from '../src/db/repositories/postgres';
import { testConfig } from './helpers';
import { createPgliteDb } from './db/pglite-db';
import { createFreshDatabase, TEST_DATABASE_URL } from './db/postgres-fixture';
import { describeAnswerRows } from './db/answer-rows';
import { describeStoreContract } from './db/store-contract';

const migrationsDir = testConfig().migrationsDir;

describeStoreContract('in-memory store', async () => ({
  store: createMemoryStore(),
  cleanup: async () => undefined,
}));

describeStoreContract(
  'PostgreSQL SQL on PGlite (real migrations + real repositories)',
  async () => {
    const db = await createPgliteDb();
    await runMigrations(db, await loadMigrationFiles(migrationsDir));
    return { store: createPostgresStore(db), cleanup: () => db.close() };
  },
);

if (TEST_DATABASE_URL) {
  describeStoreContract('native PostgreSQL', async () => {
    const fresh = await createFreshDatabase();
    await runMigrations(fresh.db, await loadMigrationFiles(migrationsDir));
    return { store: createPostgresStore(fresh.db), cleanup: () => fresh.drop() };
  });
} else {
  describe.skip('store contract — native PostgreSQL (set TEST_DATABASE_URL to run)', () => {
    afterAll(() => undefined);
  });
}

describeAnswerRows('PGlite', async () => {
  const db = await createPgliteDb();
  await runMigrations(db, await loadMigrationFiles(migrationsDir));
  return { db, store: createPostgresStore(db), cleanup: () => db.close() };
});

if (TEST_DATABASE_URL) {
  describeAnswerRows('native PostgreSQL', async () => {
    const fresh = await createFreshDatabase();
    await runMigrations(fresh.db, await loadMigrationFiles(migrationsDir));
    return { db: fresh.db, store: createPostgresStore(fresh.db), cleanup: () => fresh.drop() };
  });
}
