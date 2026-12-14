import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { createScratchDatabase, withDatabase } from '../lib/pg-admin';
import { ROOT, runToExit } from '../lib/proc';
import type { Ctx } from './context';

/**
 * `node apps/server/dist/migrate.js` is the command Render runs before every deploy (`preDeployCommand`). Its exit
 * code decides whether the new version goes live, so it must: apply everything on a fresh database, do nothing the
 * second time, be safe when two deploys race, and FAIL (non-zero) when it cannot reach the database.
 */
/** How many migration files ship, counted from the folder so a new migration needs no change here. */
function migrationCount(): number {
  return readdirSync(path.join(ROOT, 'supabase', 'migrations')).filter((f) => f.endsWith('.sql'))
    .length;
}

export async function migrations(ctx: Ctx): Promise<void> {
  const { report } = ctx;
  const total = migrationCount();
  const migrationEnv = (url: string) => ({ DATABASE_URL: url, NODE_ENV: 'production' });

  const fresh = await createScratchDatabase(ctx.adminUrl, 'reindeer_ops_migrate');
  try {
    await report.step('applies every migration to an empty database', async () => {
      const run = await runToExit('migrate.js', migrationEnv(fresh.url));
      assert.equal(run.code, 0, run.output);
      assert.match(run.output, new RegExp(`Applied ${total}, already applied 0`), run.output);
      const rows = await fresh.query<{ version: string }>(
        'select version from supabase_migrations.schema_migrations order by version',
      );
      assert.equal(rows.length, total, 'every migration file is recorded');
      const tables = await fresh.query<{ t: string | null }>(
        "select to_regclass('public.game_sessions')::text as t",
      );
      assert.equal(tables[0]?.t, 'game_sessions');
    });

    await report.step('a second run changes nothing', async () => {
      const run = await runToExit('migrate.js', migrationEnv(fresh.url));
      assert.equal(run.code, 0, run.output);
      assert.match(run.output, new RegExp(`Applied 0, already applied ${total}`), run.output);
    });

    await report.step(
      'keeps row level security on and the API roles locked out (Supabase exposes `public`)',
      async () => {
        const tables = await fresh.query<{ relname: string; relrowsecurity: boolean }>(
          `select c.relname, c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'public' and c.relkind = 'r' order by c.relname`,
        );
        assert.ok(
          tables.length >= 6,
          `expected the game tables, got ${tables.map((t) => t.relname).join(', ')}`,
        );
        const open = tables.filter((t) => !t.relrowsecurity).map((t) => t.relname);
        assert.deepEqual(open, [], `tables without row level security: ${open.join(', ')}`);
        const grants = await fresh.query<{ n: string }>(
          `select count(*)::text as n from information_schema.role_table_grants
          where table_schema = 'public' and grantee in ('anon', 'authenticated')`,
        );
        assert.equal(
          grants[0]?.n,
          '0',
          'anon / authenticated hold no privilege on the game tables',
        );
      },
    );
  } finally {
    await fresh.drop();
  }

  await report.step('two deploys migrating at once apply each file exactly once', async () => {
    const racing = await createScratchDatabase(ctx.adminUrl, 'reindeer_ops_race');
    try {
      const [a, b] = await Promise.all([
        runToExit('migrate.js', migrationEnv(racing.url)),
        runToExit('migrate.js', migrationEnv(racing.url)),
      ]);
      assert.equal(a.code, 0, a.output);
      assert.equal(b.code, 0, b.output);
      const applied = [a, b].map((r) => /Applied (\d+)/.exec(r.output)?.[1]).map(Number);
      assert.equal(
        applied[0]! + applied[1]!,
        total,
        `files applied in total: ${applied.join(' + ')}`,
      );
      const rows = await racing.query('select version from supabase_migrations.schema_migrations');
      assert.equal(rows.length, total);
    } finally {
      await racing.drop();
    }
  });

  await report.step(
    'exits non-zero, quickly and readably, when the database is unreachable',
    async () => {
      const closed = withDatabase(ctx.adminUrl, 'x').replace(/:\d+\//, ':1/');
      const run = await runToExit('migrate.js', migrationEnv(closed), 30_000);
      assert.equal(run.code, 1, run.output);
      assert.match(run.output, /Migration failed/, run.output);
      assert.ok(run.ms < 15_000, `it took ${run.ms} ms to give up`);
    },
  );

  await report.step('exits non-zero without DATABASE_URL', async () => {
    const run = await runToExit('migrate.js', { NODE_ENV: 'production', DATABASE_URL: undefined });
    assert.equal(run.code, 1, run.output);
    assert.match(run.output, /DATABASE_URL is not set/, run.output);
  });
}
