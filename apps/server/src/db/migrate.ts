import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import type { Db } from './db';

/**
 * Forward-only SQL migration runner. Files live in `supabase/migrations/<14-digit version>_<name>.sql`
 * and are recorded in `supabase_migrations.schema_migrations` — the same table the Supabase CLI and MCP use,
 * so both tools can be mixed safely. The whole run is ONE transaction guarded by an advisory lock
 * (PostgreSQL DDL is transactional): either every pending migration applies or none does.
 */

export interface MigrationFile {
  version: string;
  name: string;
  sql: string;
}

const FILE_PATTERN = /^(\d{14})_([a-z0-9_]+)\.sql$/;
const MIGRATION_LOCK_ID = 8_240_001; // arbitrary constant: "reindeer migrations"

export async function loadMigrationFiles(dir: string): Promise<MigrationFile[]> {
  const names = (await readdir(dir)).filter((n) => n.endsWith('.sql')).sort();
  const files: MigrationFile[] = [];
  for (const file of names) {
    const match = FILE_PATTERN.exec(file);
    if (!match)
      throw new Error(`Migration file "${file}" must be named <14-digit version>_<name>.sql`);
    const [, version, name] = match as unknown as [string, string, string];
    if (files.some((f) => f.version === version))
      throw new Error(`Duplicate migration version ${version}`);
    files.push({ version, name, sql: await readFile(path.join(dir, file), 'utf8') });
  }
  return files;
}

export interface MigrationReport {
  applied: string[];
  alreadyApplied: string[];
}

export async function runMigrations(
  db: Db,
  files: readonly MigrationFile[],
  log: (message: string) => void = () => undefined,
): Promise<MigrationReport> {
  return db.transaction(async (tx) => {
    await tx.query('select pg_advisory_xact_lock($1)', [MIGRATION_LOCK_ID]);
    await tx.exec(
      `create schema if not exists supabase_migrations;
       create table if not exists supabase_migrations.schema_migrations (
         version text not null primary key,
         statements text[],
         name text
       );`,
    );
    const { rows } = await tx.query<{ version: string }>(
      'select version from supabase_migrations.schema_migrations',
    );
    const done = new Set(rows.map((r) => r.version));
    const report: MigrationReport = { applied: [], alreadyApplied: [] };

    for (const file of files) {
      if (done.has(file.version)) {
        report.alreadyApplied.push(file.version);
        continue;
      }
      log(`applying ${file.version}_${file.name}`);
      await tx.exec(file.sql);
      await tx.query(
        'insert into supabase_migrations.schema_migrations (version, statements, name) values ($1, $2, $3)',
        [file.version, [file.sql], file.name],
      );
      report.applied.push(file.version);
    }
    return report;
  });
}

/** Fails fast at start-up when the schema has not been migrated yet. */
export async function assertSchemaReady(db: Db): Promise<void> {
  const { rows } = await db.query<{ ok: string | null }>(
    "select to_regclass('public.game_sessions')::text as ok",
  );
  if (!rows[0]?.ok) {
    throw new Error(
      'Database schema is missing. Apply the migrations first: npm run db:migrate -w @reindeer/server',
    );
  }
}
