import assert from 'node:assert/strict';
import { createScratchDatabase, withDatabase } from '../lib/pg-admin';
import { runToExit, type EnvMap } from '../lib/proc';
import { assertNoSecrets, passwordOf } from '../lib/secrets';
import type { Ctx } from './context';

/**
 * The server must refuse to start on an unsafe or unusable configuration, say why in plain words, and say it fast —
 * a Render deploy that starts "half configured" is the worst way to find out. Each case runs the built server in a
 * fresh process; none of them may print a secret.
 */

interface Case {
  name: string;
  /** Applied on top of `ctx.serverEnv()`; `undefined` removes a variable. */
  env: EnvMap;
  says: string[];
}

export async function configRefusal(ctx: Ctx): Promise<void> {
  const { report } = ctx;
  const cases: Case[] = [
    {
      name: 'no JWT_SECRET',
      env: { JWT_SECRET: undefined },
      says: ['JWT_SECRET is required in production'],
    },
    {
      name: 'a short JWT_SECRET',
      env: { JWT_SECRET: 'too-short' },
      says: ['JWT_SECRET must be at least 32 characters'],
    },
    {
      name: 'no PUBLIC_WEB_ORIGINS',
      env: { PUBLIC_WEB_ORIGINS: undefined },
      says: ['PUBLIC_WEB_ORIGINS is required in production'],
    },
    {
      name: 'a wildcard web origin',
      env: { PUBLIC_WEB_ORIGINS: 'https://*.vercel.app' },
      says: ['wildcards are not allowed'],
    },
    {
      name: 'a web origin with a path',
      env: { PUBLIC_WEB_ORIGINS: 'https://reindeer.example.com/game' },
      says: ['must be a bare origin'],
    },
    {
      name: 'no DATABASE_URL (and no ALLOW_MEMORY_STORE)',
      env: { DATABASE_URL: undefined },
      says: ['DATABASE_URL is required in production'],
    },
    {
      name: 'a DATABASE_URL that is not PostgreSQL',
      env: { DATABASE_URL: 'mysql://user:pw@host/db' },
      says: ['DATABASE_URL must start with postgres://'],
    },
    {
      name: 'half a bootstrap account',
      env: { BOOTSTRAP_TEACHER_PASSWORD_HASH: undefined },
      says: ['BOOTSTRAP_TEACHER_USERNAME and BOOTSTRAP_TEACHER_PASSWORD_HASH must be set together'],
    },
    {
      name: 'a bootstrap hash that is not scrypt',
      env: { BOOTSTRAP_TEACHER_PASSWORD_HASH: 'hunter2' },
      says: ['must be a scrypt hash'],
    },
    {
      name: 'DATABASE_SSL=verify without a certificate',
      env: { DATABASE_SSL: 'verify' },
      says: ['DATABASE_SSL=verify requires DATABASE_SSL_CA'],
    },
    {
      name: 'nothing set at all (every problem is listed at once)',
      env: {
        JWT_SECRET: undefined,
        PUBLIC_WEB_ORIGINS: undefined,
        DATABASE_URL: undefined,
        BOOTSTRAP_TEACHER_USERNAME: undefined,
        BOOTSTRAP_TEACHER_PASSWORD_HASH: undefined,
        BOOTSTRAP_TEACHER_NAME: undefined,
      },
      says: [
        'JWT_SECRET is required',
        'PUBLIC_WEB_ORIGINS is required',
        'DATABASE_URL is required',
      ],
    },
  ];

  for (const c of cases) {
    await report.step(`refuses to start with ${c.name}`, async () => {
      const run = await runToExit('index.js', ctx.serverEnv(c.env), 15_000);
      assert.equal(run.code, 1, `exit code (output: ${run.output.slice(0, 300)})`);
      assert.ok(run.ms < 5_000, `it took ${run.ms} ms to refuse`);
      assert.ok(!run.output.includes('server listening'), 'it must not have started listening');
      for (const phrase of c.says)
        assert.ok(run.output.includes(phrase), `output should say "${phrase}":\n${run.output}`);
      assertNoSecrets('the refusal message', run.output, ctx.secrets);
    });
  }

  await report.step(
    'refuses to start when the database cannot be reached, and says so',
    async () => {
      const closed = withDatabase(ctx.adminUrl, 'x').replace(/:\d+\//, ':1/'); // port 1: nothing listens there
      const run = await runToExit('index.js', ctx.serverEnv({ DATABASE_URL: closed }), 30_000);
      assert.equal(run.code, 1, run.output);
      assert.ok(run.ms < 15_000, `it took ${run.ms} ms to give up`);
      assert.match(run.output, /ECONNREFUSED|connect/i, run.output);
      assertNoSecrets('the refusal message', run.output, ctx.secrets);
    },
  );

  await report.step(
    'refuses to start with a wrong database password, without echoing it',
    async () => {
      const url = new URL(ctx.scratch.url);
      const wrong = 'definitely-not-the-password-9f3a';
      url.password = wrong;
      const run = await runToExit(
        'index.js',
        ctx.serverEnv({ DATABASE_URL: url.toString() }),
        30_000,
      );
      assert.equal(run.code, 1, run.output);
      assert.match(run.output, /password authentication failed|authentication/i, run.output);
      assertNoSecrets('the refusal message', run.output, {
        ...ctx.secrets,
        wrongPassword: wrong,
        realPassword: passwordOf(ctx.scratch.url),
      });
    },
  );

  await report.step(
    'refuses to start against a database nobody migrated, and names the fix',
    async () => {
      const empty = await createScratchDatabase(ctx.adminUrl, 'reindeer_ops_empty');
      try {
        const run = await runToExit('index.js', ctx.serverEnv({ DATABASE_URL: empty.url }), 30_000);
        assert.equal(run.code, 1, run.output);
        assert.match(run.output, /schema is missing/i, run.output);
        assert.match(run.output, /migrat/i, run.output);
      } finally {
        await empty.drop();
      }
    },
  );
}
