import assert from 'node:assert/strict';
import { Api } from '../lib/classroom';
import { createTestPki, type TestPki } from '../lib/certs';
import { WEB_ORIGIN, TEACHER } from '../lib/fixtures';
import { PgProxy } from '../lib/pg-proxy';
import { runToExit, startServer } from '../lib/proc';
import { assertNoSecrets, passwordOf } from '../lib/secrets';
import type { Ctx } from './context';

/**
 * What PgBouncer lets through by default, and so the parameters Node-postgres is allowed to put in a start-up
 * message when it talks to a hosted pooler: anything else ("statement_timeout", "lock_timeout"…) is refused with
 * "unsupported startup parameter". Supabase's Supavisor is not PgBouncer, but a game server that works against the
 * strict one cannot be broken by the lenient one.
 */
const STANDARD_STARTUP = ['user', 'database', 'client_encoding', 'application_name'] as const;

function throughProxy(ctx: Ctx, proxy: PgProxy): string {
  const url = new URL(ctx.scratch.url);
  url.hostname = '127.0.0.1';
  url.port = String(proxy.port);
  return url.toString();
}

async function openProxy(
  ctx: Ctx,
  pki: TestPki,
  options: { tls: boolean; strict: boolean },
): Promise<PgProxy> {
  const proxy = new PgProxy({
    upstreamHost: ctx.scratch.host,
    upstreamPort: ctx.scratch.port,
    ...(options.tls ? { tls: pki.server, requireTls: true } : {}),
    ...(options.strict ? { allowedStartupParams: STANDARD_STARTUP } : {}),
  });
  await proxy.start();
  return proxy;
}

/**
 * The connection to a hosted database: TLS in its three modes, a certificate that does not match, a pooler that is
 * strict about what it accepts. Everything between the game server and Supabase that a local database does not have.
 */
export async function databaseTls(ctx: Ctx): Promise<void> {
  const { report } = ctx;
  const pki = await createTestPki();
  const proxies: PgProxy[] = [];
  const open = async (options: { tls: boolean; strict: boolean }): Promise<PgProxy> => {
    const proxy = await openProxy(ctx, pki, options);
    proxies.push(proxy);
    return proxy;
  };

  try {
    await report.step(
      'a strict TLS pooler: DATABASE_SSL=require boots, signs in and saves a session',
      async () => {
        const proxy = await open({ tls: true, strict: true });
        const server = await startServer(
          ctx.serverEnv({ DATABASE_URL: throughProxy(ctx, proxy), DATABASE_SSL: 'require' }),
        );
        try {
          const api = new Api(server.url, WEB_ORIGIN);
          const ready = await api.request<{ store: string }>('GET', '/api/ready');
          assert.equal(ready.status, 200);
          assert.equal(ready.body.store, 'postgres');

          const { token } = await api.login(TEACHER.username, TEACHER.password);
          const before = (
            await ctx.scratch.query<{ n: string }>('select count(*) as n from public.game_sessions')
          )[0];
          await api.createSession(token, 'TLS check');
          // The game writes behind the request: give the write queue a moment, as a classroom would never notice.
          const deadline = Date.now() + 5_000;
          let after = before;
          while (Date.now() < deadline) {
            after = (
              await ctx.scratch.query<{ n: string }>(
                'select count(*) as n from public.game_sessions',
              )
            )[0];
            if (Number(after?.n) > Number(before?.n)) break;
            await new Promise((r) => setTimeout(r, 100));
          }
          assert.equal(
            Number(after?.n),
            Number(before?.n) + 1,
            'the session was never written to the database',
          );
        } finally {
          await server.stop();
        }
        assert.deepEqual(proxy.refusals, [], 'the pooler refused the game server');
        assert.ok(
          proxy.startups.length > 0 && proxy.startups.every((s) => s.secure),
          'every connection must use TLS',
        );
        const extra = new Set(
          proxy.startups
            .flatMap((s) => s.params)
            .filter((p) => !STANDARD_STARTUP.includes(p as never)),
        );
        assert.deepEqual(
          [...extra],
          [],
          'start-up parameters beyond what a hosted pooler promises to accept',
        );
      },
    );

    await report.step('DATABASE_SSL=verify with the right CA certificate connects', async () => {
      const proxy = await open({ tls: true, strict: false });
      const server = await startServer(
        ctx.serverEnv({
          DATABASE_URL: throughProxy(ctx, proxy),
          DATABASE_SSL: 'verify',
          DATABASE_SSL_CA: pki.caPem,
        }),
      );
      try {
        const ready = await new Api(server.url, WEB_ORIGIN).request<{ store: string }>(
          'GET',
          '/api/ready',
        );
        assert.equal(ready.status, 200, server.tail());
      } finally {
        await server.stop();
      }
      assert.ok(proxy.startups.every((s) => s.secure));
    });

    await report.step(
      'DATABASE_SSL=verify with some other CA refuses to start and echoes no password',
      async () => {
        const proxy = await open({ tls: true, strict: false });
        const run = await runToExit(
          'index.js',
          ctx.serverEnv({
            DATABASE_URL: throughProxy(ctx, proxy),
            DATABASE_SSL: 'verify',
            DATABASE_SSL_CA: pki.otherCaPem,
          }),
          30_000,
        );
        assert.equal(run.code, 1, run.output);
        assert.match(
          run.output,
          /certificate|self[- ]signed|unable to (verify|get)|issuer/i,
          run.output,
        );
        assertNoSecrets('the refusal message', run.output, {
          ...ctx.secrets,
          dbPassword: passwordOf(ctx.scratch.url),
        });
      },
    );

    await report.step(
      'DATABASE_SSL=disable against a pooler that insists on TLS refuses, and says why',
      async () => {
        const proxy = await open({ tls: true, strict: false });
        const run = await runToExit(
          'index.js',
          ctx.serverEnv({ DATABASE_URL: throughProxy(ctx, proxy), DATABASE_SSL: 'disable' }),
          30_000,
        );
        assert.equal(run.code, 1, run.output);
        assert.match(run.output, /SSL|TLS|encrypt/i, run.output);
        assert.ok(proxy.refusals.length > 0, 'the pooler should have been asked, and refused');
      },
    );

    await report.step(
      'DATABASE_SSL=require against a database without TLS refuses instead of falling back',
      async () => {
        const proxy = await open({ tls: false, strict: false });
        const run = await runToExit(
          'index.js',
          ctx.serverEnv({ DATABASE_URL: throughProxy(ctx, proxy), DATABASE_SSL: 'require' }),
          30_000,
        );
        assert.equal(run.code, 1, run.output);
        assert.match(run.output, /does not support SSL|SSL/i, run.output);
        assert.ok(
          proxy.startups.length === 0,
          'no start-up message (and so no password) may be sent over a connection that is not encrypted',
        );
      },
    );
  } finally {
    await Promise.all(proxies.map((p) => p.stop()));
    await pki.cleanup();
  }
}
