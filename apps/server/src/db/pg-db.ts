import pg from 'pg';
import type { DatabaseSslMode } from '../config/env';
import type { Logger } from '../logging/logger';
import type { Db, Queryable, QueryResult } from './db';

/** The longest any one statement may run on the game's own connections (a hung query must not hold a lesson up). */
export const STATEMENT_TIMEOUT_MS = 15_000;
/**
 * How much longer than the statement timeout the CLIENT waits for an answer before it gives up on a connection. The
 * server cancels a slow statement at the statement timeout and says so; this only fires when the server cannot say
 * anything because the connection has gone silent (a half-open connection through a NAT or a hung pooler), where
 * node-postgres would otherwise wait forever.
 */
export const QUERY_TIMEOUT_SLACK_MS = 5_000;

export interface PgDbOptions {
  url: string;
  ssl: DatabaseSslMode;
  caPem?: string | undefined;
  poolMax: number;
  logger: Logger;
  /** Server-side limit for a single statement, in milliseconds; `0` means no limit. Default {@link STATEMENT_TIMEOUT_MS}. */
  statementTimeoutMs?: number;
  /**
   * Client-side limit on waiting for any one query to answer, in milliseconds; `0` means none. Default: the statement
   * timeout plus {@link QUERY_TIMEOUT_SLACK_MS} (none when the statement timeout is none).
   */
  queryTimeoutMs?: number;
}

/** What node-postgres says when a connection is no longer usable: it must be thrown away, not rolled back. */
const BROKEN_CONNECTION = /^(Query read timeout|Connection terminated)/;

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
  const statementTimeoutMs = Math.max(
    0,
    Math.trunc(options.statementTimeoutMs ?? STATEMENT_TIMEOUT_MS),
  );
  const queryTimeoutMs = Math.max(
    0,
    Math.trunc(
      options.queryTimeoutMs ??
        (statementTimeoutMs > 0 ? statementTimeoutMs + QUERY_TIMEOUT_SLACK_MS : 0),
    ),
  );
  const pool = new pg.Pool({
    connectionString: normaliseConnectionString(options.url),
    ssl: sslOption(options.ssl, options.caPem),
    max: options.poolMax,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 8_000,
    // Without these a connection that dies silently (no RST, no FIN) is waited on forever: the write queue wedges
    // while the dashboard still says "saved". `query_timeout` turns that into an error within seconds; keep-alive
    // probes stop idle connections being dropped by a NAT and find dead ones in the background.
    query_timeout: queryTimeoutMs,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
    application_name: 'reindeer-race',
    // The statement timeout is a query run on each new connection BEFORE the pool hands it out, NOT the
    // `statement_timeout` start-up parameter: PgBouncer-style poolers refuse a start-up parameter they do not track
    // ("unsupported startup parameter: statement_timeout") and the server could not start at all. It needs a
    // session-mode or direct connection (docs/DEPLOYMENT.md): a transaction-mode pooler may serve the next statement
    // from another backend that never saw this one. pg-pool waits for the promise this returns before it hands the
    // connection out (`_promiseTry(() => onConnect(client)).then(...)`, pg-pool 3.14); @types/pg only declares `=> void`.
    // eslint-disable-next-line @typescript-eslint/no-misused-promises
    onConnect: async (client: pg.ClientBase): Promise<void> => {
      try {
        await client.query(`set statement_timeout = ${String(statementTimeoutMs)}`);
      } catch (error) {
        // Carry on without the limit rather than refuse every connection: a hung query is worse than a missing guard.
        options.logger.warn(
          { err: error },
          'could not set statement_timeout on a new database connection',
        );
      }
    },
  });
  // An idle client can error (e.g. the pooler restarts). Without a listener Node would crash the process.
  pool.on('error', (error) => options.logger.error({ err: error }, 'idle database client error'));

  const base = wrap(pool);
  return {
    ...base,
    async transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T> {
      const client = await pool.connect();
      // A client given back WITH an error is destroyed instead of reused (pg-pool). One whose query timed out is stuck
      // behind that query, so a ROLLBACK queued after it would wait as long again and a reused client would hang the
      // next caller: close the connection instead, and the server rolls the transaction back when the socket closes.
      let discard: Error | undefined;
      try {
        await client.query('BEGIN');
        const result = await fn(wrap(client));
        await client.query('COMMIT');
        return result;
      } catch (error) {
        if (error instanceof Error && BROKEN_CONNECTION.test(error.message)) {
          discard = error;
        } else {
          await client.query('ROLLBACK').catch((rollbackError: unknown) => {
            discard =
              rollbackError instanceof Error ? rollbackError : new Error(String(rollbackError));
          });
        }
        throw error;
      } finally {
        client.release(discard);
      }
    },
    close: () => pool.end(),
  };
}
