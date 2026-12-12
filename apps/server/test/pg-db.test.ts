import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createLogger } from '../src/logging/logger';

/** A stand-in for the `pg` module: the pool records the options it was built with, `onConnect` included. */
const fake = vi.hoisted(() => ({ pools: [] as Array<{ options: Record<string, unknown> }> }));

vi.mock('pg', async () => {
  const { EventEmitter: Emitter } = await import('node:events');
  class Pool extends Emitter {
    constructor(readonly options: Record<string, unknown>) {
      super();
      fake.pools.push(this);
    }
    end(): Promise<void> {
      return Promise.resolve();
    }
  }
  return { default: { Pool } };
});

const { createPgDb, STATEMENT_TIMEOUT_MS, QUERY_TIMEOUT_SLACK_MS } =
  await import('../src/db/pg-db');

type Query = (sql: string) => Promise<unknown>;

/** The hook pg-pool awaits after a connection is made and before it hands the connection out. */
function onConnect(): (client: { query: Query }) => Promise<void> {
  const hook = fake.pools.at(-1)?.options['onConnect'];
  if (typeof hook !== 'function') throw new Error('the pool has no onConnect hook');
  return hook as (client: { query: Query }) => Promise<void>;
}

function build(extra: { statementTimeoutMs?: number; queryTimeoutMs?: number } = {}): {
  lines: string[];
} {
  const lines: string[] = [];
  const logger = createLogger({
    level: 'trace',
    destination: { write: (line: string) => void lines.push(line) },
  });
  createPgDb({
    url: 'postgresql://u:p@db.example:5432/postgres',
    ssl: 'require',
    poolMax: 3,
    logger,
    ...extra,
  });
  return { lines };
}

describe('the database pool', () => {
  beforeEach(() => {
    fake.pools.length = 0;
  });

  it('puts no statement timeout in the start-up message, where a strict pooler refuses it', () => {
    build();
    const options = fake.pools.at(-1)?.options ?? {};
    for (const name of [
      'statement_timeout',
      'lock_timeout',
      'idle_in_transaction_session_timeout',
      'options',
    ]) {
      expect(options, name).not.toHaveProperty(name);
    }
    expect(options['application_name']).toBe('reindeer-race');
  });

  it('runs the statement timeout as a query on every new connection, before the pool hands it out', async () => {
    build();
    const query = vi.fn().mockResolvedValue({ rows: [] });
    await onConnect()({ query });
    expect(query).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledWith(`set statement_timeout = ${String(STATEMENT_TIMEOUT_MS)}`);
    expect(STATEMENT_TIMEOUT_MS).toBe(15_000);
  });

  it('takes another limit, and 0 means no limit', async () => {
    build({ statementTimeoutMs: 300_000 });
    const long = vi.fn().mockResolvedValue({ rows: [] });
    await onConnect()({ query: long });
    expect(long).toHaveBeenCalledWith('set statement_timeout = 300000');

    build({ statementTimeoutMs: 0 });
    const none = vi.fn().mockResolvedValue({ rows: [] });
    await onConnect()({ query: none });
    expect(none).toHaveBeenCalledWith('set statement_timeout = 0');
  });

  it('gives up on a connection that stops answering, a little after the server would have cancelled the statement', () => {
    build();
    const options = fake.pools.at(-1)?.options ?? {};
    expect(options['query_timeout']).toBe(STATEMENT_TIMEOUT_MS + QUERY_TIMEOUT_SLACK_MS);
    expect(options['query_timeout']).toBe(20_000);
    expect(options['keepAlive']).toBe(true);

    build({ statementTimeoutMs: 300_000 });
    expect(fake.pools.at(-1)?.options['query_timeout']).toBe(305_000);
    build({ statementTimeoutMs: 0 });
    expect(fake.pools.at(-1)?.options['query_timeout']).toBe(0);
    build({ statementTimeoutMs: 15_000, queryTimeoutMs: 1_000 });
    expect(fake.pools.at(-1)?.options['query_timeout']).toBe(1_000);
  });

  it('logs a refused statement timeout instead of refusing the connection', async () => {
    const { lines } = build();
    const query = vi.fn().mockRejectedValue(new Error('permission denied to set parameter'));
    await expect(onConnect()({ query })).resolves.toBeUndefined();
    const warning = lines
      .map((l) => JSON.parse(l) as Record<string, unknown>)
      .find((r) => r['level'] === 40);
    expect(warning?.['msg']).toMatch(/could not set statement_timeout/);
  });
});
