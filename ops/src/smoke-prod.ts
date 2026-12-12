/* eslint-disable no-console */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { Report } from './lib/report';
import { adminUrlFromEnv, createScratchDatabase } from './lib/pg-admin';
import { productionEnv, TEACHER } from './lib/fixtures';
import { ROOT, runToExit, type EnvMap } from './lib/proc';
import { passwordOf } from './lib/secrets';
import type { Ctx } from './scenarios/context';
import { configRefusal } from './scenarios/refusal';
import { migrations } from './scenarios/migrate';
import { bootAndSecurity } from './scenarios/boot';
import { databaseTls } from './scenarios/tls';
import { wholeLesson } from './scenarios/lesson';
import { restarts } from './scenarios/restart';
import { databaseOutage } from './scenarios/db-outage';
import { deployOverlap } from './scenarios/overlap';
import { transportFallback } from './scenarios/transport';
import { deployedSite } from './scenarios/remote';

/**
 * Production-mode integration test: runs the BUILT server (`apps/server/dist`) the way Render does, against a real
 * PostgreSQL, and drives it with real HTTP and Socket.IO clients. Everything that can be proved about the deployment
 * without Supabase, Render or Vercel accounts is proved here; what cannot is listed in docs/PHASE6_REPORT.md.
 *
 *   TEST_DATABASE_URL=postgresql://user:pw@localhost:5432/db npm run smoke:prod
 *   npm run smoke:prod -- --only refusal,migrate      run some scenarios
 *   SMOKE_SKIP_BUILD=1 npm run smoke:prod             reuse apps/server/dist
 *
 * `TEST_DATABASE_URL` names a role that may CREATE DATABASE; every scenario makes and drops its own databases.
 */

interface Scenario {
  name: string;
  title: string;
  run(ctx: Ctx): Promise<void>;
}

const SCENARIOS: Scenario[] = [
  {
    name: 'refusal',
    title: 'The server refuses an unsafe or unusable configuration',
    run: configRefusal,
  },
  { name: 'migrate', title: 'The pre-deploy migration command', run: migrations },
  {
    name: 'boot',
    title: 'The production server: health, CORS, sign-in, rate limits, logs',
    run: bootAndSecurity,
  },
  {
    name: 'tls',
    title: 'The database connection: TLS modes and a strict pooler',
    run: databaseTls,
  },
  {
    name: 'lesson',
    title: 'A whole lesson on the built server and a real database',
    run: wholeLesson,
  },
  {
    name: 'restart',
    title: 'A deploy (SIGTERM) and a crash (SIGKILL) in the middle of a question',
    run: restarts,
  },
  {
    name: 'db-outage',
    title: 'The database refuses, then goes silent, in the middle of a lesson',
    run: databaseOutage,
  },
  { name: 'overlap', title: 'A rolling deploy: two instances on one database', run: deployOverlap },
  {
    name: 'transport',
    title: 'Networks that block WebSockets: long-polling first, then upgrade',
    run: transportFallback,
  },
  {
    name: 'remote',
    title:
      'The deployed-site smoke test, against a production web build and server on this machine',
    run: deployedSite,
  },
];

function selected(argv: string[]): Scenario[] {
  const index = argv.indexOf('--only');
  if (index < 0) return SCENARIOS;
  const names = new Set((argv[index + 1] ?? '').split(',').filter(Boolean));
  const unknown = [...names].filter((n) => !SCENARIOS.some((s) => s.name === n));
  if (unknown.length > 0) {
    throw new Error(
      `unknown scenario ${unknown.join(', ')}; choose from ${SCENARIOS.map((s) => s.name).join(', ')}`,
    );
  }
  return SCENARIOS.filter((s) => names.has(s.name));
}

function buildServer(): void {
  console.log('Building the server (esbuild)…');
  const result = spawnSync('npm', ['run', 'build', '-w', '@reindeer/server'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    throw new Error(`the server build failed:\n${result.stdout}\n${result.stderr}`);
  }
}

async function main(): Promise<number> {
  const argv = process.argv.slice(2);
  const scenarios = selected(argv);
  if (process.env['SMOKE_SKIP_BUILD'] !== '1') buildServer();

  const adminUrl = adminUrlFromEnv();
  const report = new Report('Production-mode smoke test');
  const scratch = await createScratchDatabase(adminUrl, 'reindeer_ops');
  try {
    const migrated = await runToExit('migrate.js', {
      DATABASE_URL: scratch.url,
      NODE_ENV: 'production',
    });
    if (migrated.code !== 0)
      throw new Error(`could not migrate the scratch database:\n${migrated.output}`);

    const prod = await productionEnv();
    const ctx: Ctx = {
      report,
      adminUrl,
      scratch,
      secret: prod.secret,
      hash: prod.hash,
      baseEnv: prod.env,
      serverEnv: (extra: EnvMap = {}) => ({ ...prod.env, DATABASE_URL: scratch.url, ...extra }),
      secrets: {
        jwtSecret: prod.secret,
        databasePassword: passwordOf(scratch.url),
        teacherPassword: TEACHER.password,
        teacherPasswordHash: prod.hash,
      },
    };
    for (const scenario of scenarios) {
      await report.scenario(scenario.title, () => scenario.run(ctx));
    }
  } finally {
    await scratch
      .drop()
      .catch((error: unknown) => console.log(`could not drop ${scratch.name}: ${String(error)}`));
  }
  return report.finish(path.join(ROOT, 'ops', 'artifacts', 'smoke-prod.json'));
}

main().then(
  (code) => process.exit(code),
  (error: unknown) => {
    console.error(error instanceof Error ? error.stack : error);
    process.exit(2);
  },
);
