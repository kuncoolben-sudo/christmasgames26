import pg from 'pg';
import type { DatabaseSslMode } from '../config/env';
import type { Logger } from '../logging/logger';
import type { Db, Queryable, QueryResult } from './db';

export interface PgDbOptions {
  url: string;
  ssl: DatabaseSslMode;
  caPem?: string | undefined;
  poolMax: number;
  logger: Logger;
}

/** libpq-style TLS parameters in the URL would override the explicit `ssl` option below — drop them. */
export function normaliseConnectionString(raw: string): string {
  const url = new URL(raw);
  for (const key of ['sslmode', 'ssl', 'sslrootcert', 'sslcert', 'sslkey', 'uselibpqcompat']) {
    url.searchParams.delete(key);
  }
  return url.toString();
}

function sslOption(mode: DatabaseSslMode, caPem?: string): pg.PoolConfig['ssl'] {
  switch (mode) {
    case 'disable':
      return false;
    case 'require':
      // Encrypted but not certificate-verified (Supabase's CA is not in Node's default store).
      // Prefer DATABASE_SSL=verify + DATABASE_SSL_CA — see docs/DEPLOYMENT.md.
      return { rejectUnauthorized: false };
    case 'verify':
      return { ca: caPem, rejectUnauthorized: true };
  }
}

function wrap(client: pg.Pool | pg.PoolClient): Queryable {
  return {
    async query<R extends object>(
      text: string,
      params?: readonly unknown[],
    ): Promise<QueryResult<R>> {
      const result = await client.query(text, params as unknown[] | undefined);
      return { rows: result.rows as R[], rowCount: result.rowCount ?? 0 };
    },
    async exec(sql: string): Promise<void> {
      await client.query(sql);
    },
  };
}

export function createPgDb(options: PgDbOptions): Db {
  const pool = new pg.Pool({
    connectionString: normaliseConnectionString(options.url),
    ssl: sslOption(options.ssl, options.caPem),
    max: options.poolMax,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 8_000,
    statement_timeout: 15_000,
    application_name: 'reindeer-race',
  });
  // An idle client can error (e.g. the pooler restarts). Without a listener Node would crash the process.
  pool.on('error', (error) => options.logger.error({ err: error }, 'idle database client error'));

  const base = wrap(pool);
  return {
    ...base,
    async transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T> {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await fn(wrap(client));
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}
