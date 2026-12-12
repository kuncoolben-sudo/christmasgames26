import { randomBytes } from 'node:crypto';
import pg from 'pg';

/**
 * Scratch databases for the production-mode scenarios. `TEST_DATABASE_URL` names a role that may CREATE DATABASE (the
 * same variable the database tests use, see docs/DATABASE.md §4); every run creates its own database and drops it.
 */

export interface ScratchDatabase {
  name: string;
  /** Connection string of the scratch database (same server, role and password as the admin URL). */
  url: string;
  host: string;
  port: number;
  query<R extends object = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<R[]>;
  drop(): Promise<void>;
}

export function adminUrlFromEnv(): string {
  const url = process.env['TEST_DATABASE_URL'];
  if (!url) {
    throw new Error(
      'TEST_DATABASE_URL is not set. Point it at a PostgreSQL role that may CREATE DATABASE, for example\n' +
        '  TEST_DATABASE_URL=postgresql://reindeer:reindeer_dev@localhost:5432/reindeer_test\n' +
        '(each run creates and drops its own scratch database; see docs/DATABASE.md §4).',
    );
  }
  return url;
}

export function withDatabase(url: string, database: string): string {
  const parsed = new URL(url);
  parsed.pathname = `/${database}`;
  return parsed.toString();
}

export async function createScratchDatabase(
  adminUrl: string = adminUrlFromEnv(),
  prefix = 'reindeer_ops',
): Promise<ScratchDatabase> {
  const name = `${prefix}_${randomBytes(5).toString('hex')}`;
  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  try {
    await admin.query(`create database "${name}"`);
  } finally {
    await admin.end();
  }
  const url = withDatabase(adminUrl, name);
  const parsed = new URL(url);
  const pool = new pg.Pool({ connectionString: url, max: 2 });
  pool.on('error', () => undefined);
  return {
    name,
    url,
    host: parsed.hostname,
    port: Number(parsed.port || 5432),
    async query<R extends object>(sql: string, params: unknown[] = []): Promise<R[]> {
      const result = await pool.query(sql, params);
      return result.rows as R[];
    },
    async drop() {
      await pool.end().catch(() => undefined);
      const dropper = new pg.Client({ connectionString: adminUrl });
      await dropper.connect();
      try {
        await dropper.query(`drop database if exists "${name}" with (force)`);
      } finally {
        await dropper.end();
      }
    },
  };
}
