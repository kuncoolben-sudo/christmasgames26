import { randomBytes } from 'node:crypto';
import pg from 'pg';
import type { Db } from '../../src/db/db';
import { createPgDb, normaliseConnectionString } from '../../src/db/pg-db';
import { createSilentLogger } from '../../src/logging/logger';

/**
 * Native PostgreSQL for the tests that need the real thing (roles, privileges, concurrency).
 * Set TEST_DATABASE_URL to a database on a server where the user may CREATE DATABASE — every test run
 * creates and drops its own throw-away database, so nothing is ever touched in the maintenance database.
 *
 *   TEST_DATABASE_URL=postgresql://reindeer:reindeer_dev@localhost:5432/reindeer_test
 */
export const TEST_DATABASE_URL = process.env['TEST_DATABASE_URL'];

export interface FreshDatabase {
  db: Db;
  name: string;
  /** A raw pool, for assertions the `Db` port does not cover (SET ROLE, privilege checks…). */
  pool: pg.Pool;
  drop(): Promise<void>;
}

export async function createFreshDatabase(): Promise<FreshDatabase> {
  if (!TEST_DATABASE_URL) throw new Error('TEST_DATABASE_URL is not set');
  const name = `reindeer_t_${randomBytes(5).toString('hex')}`;
  const admin = new pg.Pool({
    connectionString: normaliseConnectionString(TEST_DATABASE_URL),
    max: 1,
  });
  await admin.query(`create database ${name}`);
  await admin.end();

  const url = new URL(TEST_DATABASE_URL);
  url.pathname = `/${name}`;
  const db = createPgDb({
    url: url.toString(),
    ssl: 'disable',
    poolMax: 4,
    logger: createSilentLogger(),
  });
  const pool = new pg.Pool({ connectionString: normaliseConnectionString(url.toString()), max: 2 });

  return {
    db,
    name,
    pool,
    drop: async () => {
      await pool.end();
      await db.close();
      const cleanup = new pg.Pool({
        connectionString: normaliseConnectionString(TEST_DATABASE_URL),
        max: 1,
      });
      try {
        await cleanup.query(`drop database if exists ${name} with (force)`);
      } finally {
        await cleanup.end();
      }
    },
  };
}
