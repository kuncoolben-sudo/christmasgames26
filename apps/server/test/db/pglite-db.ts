import { PGlite } from '@electric-sql/pglite';
import type { Db, Queryable, QueryResult } from '../../src/db/db';

/**
 * Adapter that lets the production repositories and migrations run on PGlite (PostgreSQL compiled to WASM,
 * in-process). The SQL is real PostgreSQL SQL — triggers, constraints, RLS — without any external service.
 */
type Runner = Pick<PGlite, 'query' | 'exec'>;

function wrap(client: Runner): Queryable {
  return {
    async query<R extends object>(
      text: string,
      params?: readonly unknown[],
    ): Promise<QueryResult<R>> {
      const result = await client.query<R>(text, params ? [...params] : undefined);
      // pg reports `rowCount` for SELECTs too; PGlite reports `affectedRows` only for writes.
      return {
        rows: result.rows,
        rowCount: result.rows.length > 0 ? result.rows.length : (result.affectedRows ?? 0),
      };
    },
    async exec(sql: string): Promise<void> {
      await client.exec(sql);
    },
  };
}

export async function createPgliteDb(): Promise<Db> {
  const pg = await PGlite.create();
  return {
    ...wrap(pg),
    transaction: <T>(fn: (tx: Queryable) => Promise<T>): Promise<T> =>
      pg.transaction((tx) => fn(wrap(tx))),
    close: () => pg.close(),
  };
}
