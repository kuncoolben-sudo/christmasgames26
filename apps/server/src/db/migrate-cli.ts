/* eslint-disable no-console */
import { loadConfig } from '../config/env';
import { createSilentLogger } from '../logging/logger';
import { createPgDb } from './pg-db';
import { loadMigrationFiles, runMigrations } from './migrate';

/** npm run db:migrate -w @reindeer/server   (needs DATABASE_URL; see .env.example) */
async function main(): Promise<void> {
  // Only the database settings matter here, so validate with development rules.
  const config = loadConfig({ ...process.env, NODE_ENV: 'development' });
  if (!config.database) {
    console.error('DATABASE_URL is not set — nothing to migrate.');
    process.exit(1);
  }
  if (!config.migrationsDir) {
    console.error('Migrations directory not found (set MIGRATIONS_DIR).');
    process.exit(1);
  }
  const files = await loadMigrationFiles(config.migrationsDir);
  const db = createPgDb({ ...config.database, logger: createSilentLogger() });
  try {
    const report = await runMigrations(db, files, (m) => console.log(m));
    console.log(
      `Done. Applied ${report.applied.length}, already applied ${report.alreadyApplied.length}.`,
    );
  } finally {
    await db.close();
  }
}

main().catch((error: unknown) => {
  console.error('Migration failed:', error instanceof Error ? error.message : error);
  process.exit(1);
});
