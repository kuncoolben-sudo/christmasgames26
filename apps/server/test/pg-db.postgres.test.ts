import net from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPgDb, STATEMENT_TIMEOUT_MS } from '../src/db/pg-db';
import { createSilentLogger } from '../src/logging/logger';
import { createFreshDatabase, TEST_DATABASE_URL, type FreshDatabase } from './db/postgres-fixture';

/**
 * A TCP proxy to the test database that can go silent: connections stay open but not a byte moves in either direction,
 * which is what a half-open connection through a NAT or a hung pooler looks like to the client.
 */
async function silenceableProxy(target: { host: string; port: number }) {
  const sockets = new Set<net.Socket>();
  const state = { silent: false };
  const server = net.createServer((client) => {
    const upstream = net.connect(target);
    const both = [client, upstream];
    for (const socket of both) {
      sockets.add(socket);
      socket.on('error', () => undefined);
      socket.on('close', () => {
        sockets.delete(socket);
        for (const other of both) other.destroy();
      });
    }
    const pipe = (from: net.Socket, to: net.Socket): void => {
      from.on('data', (chunk: Buffer) => {
        if (!state.silent) to.write(chunk);
      });
    };
    pipe(client, upstream);
    pipe(upstream, client);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    port: (server.address() as net.AddressInfo).port,
    state,
    async close(): Promise<void> {
      for (const socket of sockets) socket.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

/**
 * The statement timeout and the client-side query timeout on real PostgreSQL: the limits are really in force on every
 * pooled connection, a statement that runs past the first is cancelled by the server, and a connection that goes
 * silent fails the caller instead of hanging it and is not handed to the next one. (The pool's wiring is pinned
 * without a database in pg-db.test.ts; this proves the settings mean what the code says they mean.)
 */
const databaseUrl = TEST_DATABASE_URL;
if (databaseUrl) {
  describe('statement and query timeouts on native PostgreSQL', () => {
    let fresh: FreshDatabase;
    let url: string;

    beforeAll(async () => {
      fresh = await createFreshDatabase();
      const parsed = new URL(databaseUrl);
      parsed.pathname = `/${fresh.name}`;
      url = parsed.toString();
    });
    afterAll(async () => {
      await fresh.drop();
    });

    const open = (
      extra: {
        statementTimeoutMs?: number;
        queryTimeoutMs?: number;
        poolMax?: number;
        url?: string;
      } = {},
    ) =>
      createPgDb({
        url: extra.url ?? url,
        ssl: 'disable',
        poolMax: extra.poolMax ?? 4,
        logger: createSilentLogger(),
        ...(extra.statementTimeoutMs === undefined
          ? {}
          : { statementTimeoutMs: extra.statementTimeoutMs }),
        ...(extra.queryTimeoutMs === undefined ? {} : { queryTimeoutMs: extra.queryTimeoutMs }),
      });

    it('is 15 s on every connection of the pool, not just the first', async () => {
      const db = open();
      try {
        const rows = await Promise.all(
          Array.from({ length: 4 }, () =>
            db.query<{ t: string; pid: number }>(
              "select current_setting('statement_timeout') as t, pg_backend_pid() as pid, pg_sleep(0.2)",
            ),
          ),
        );
        expect(STATEMENT_TIMEOUT_MS).toBe(15_000);
        expect(rows.map((r) => r.rows[0]?.t)).toEqual(['15s', '15s', '15s', '15s']);
        expect(new Set(rows.map((r) => r.rows[0]?.pid)).size).toBeGreaterThan(1);
      } finally {
        await db.close();
      }
    });

    it('cancels a statement that runs past it and leaves the pool usable', async () => {
      const db = open({ statementTimeoutMs: 300 });
      try {
        const started = Date.now();
        await expect(db.query('select pg_sleep(10)')).rejects.toThrow(/statement timeout/i);
        expect(Date.now() - started).toBeLessThan(5_000);
        expect((await db.query<{ n: number }>('select 1 as n')).rows[0]?.n).toBe(1);
      } finally {
        await db.close();
      }
    });

    it('applies to the statements of a transaction, and 0 turns it off', async () => {
      const db = open({ statementTimeoutMs: 0 });
      try {
        const inTransaction = await db.transaction((tx) =>
          tx.query<{ t: string }>("select current_setting('statement_timeout') as t"),
        );
        expect(inTransaction.rows[0]?.t).toBe('0');
      } finally {
        await db.close();
      }
    });

    describe('a connection that goes silent', () => {
      const target = () => {
        const parsed = new URL(url);
        return { host: parsed.hostname, port: Number(parsed.port || 5432) };
      };
      const through = (port: number): string => {
        const parsed = new URL(url);
        parsed.hostname = '127.0.0.1';
        parsed.port = String(port);
        return parsed.toString();
      };

      it('fails the query instead of hanging, and the next query gets a fresh connection', async () => {
        const proxy = await silenceableProxy(target());
        const db = open({
          url: through(proxy.port),
          poolMax: 1,
          statementTimeoutMs: 300,
          queryTimeoutMs: 700,
        });
        try {
          expect((await db.query<{ n: number }>('select 1 as n')).rows[0]?.n).toBe(1);

          proxy.state.silent = true;
          const started = Date.now();
          await expect(db.query('select 2')).rejects.toThrow(/timeout/i);
          expect(Date.now() - started).toBeLessThan(4_000);

          proxy.state.silent = false;
          expect((await db.query<{ n: number }>('select 3 as n')).rows[0]?.n).toBe(3);
        } finally {
          await db.close().catch(() => undefined);
          await proxy.close();
        }
      });

      it('fails a transaction once, without waiting for a rollback, and does not give the dead connection to the next caller', async () => {
        const proxy = await silenceableProxy(target());
        const db = open({
          url: through(proxy.port),
          poolMax: 1,
          statementTimeoutMs: 300,
          queryTimeoutMs: 700,
        });
        try {
          const started = Date.now();
          await expect(
            db.transaction(async (tx) => {
              await tx.query('select 1');
              proxy.state.silent = true;
              await tx.query('select 2');
            }),
          ).rejects.toThrow(/timeout/i);
          // One query timeout (700 ms). A ROLLBACK queued behind the stuck query would have added a second one.
          expect(Date.now() - started).toBeLessThan(1_300);

          // With one connection in the pool, giving the dead one back would make this hang until its own timeout.
          proxy.state.silent = false;
          const next = Date.now();
          expect((await db.query<{ n: number }>('select 3 as n')).rows[0]?.n).toBe(3);
          expect(Date.now() - next).toBeLessThan(600);
        } finally {
          await db.close().catch(() => undefined);
          await proxy.close();
        }
      });
    });
  });
} else {
  describe.skip('statement and query timeouts on native PostgreSQL (set TEST_DATABASE_URL to run)', () => {
    it('is skipped', () => undefined);
  });
}
