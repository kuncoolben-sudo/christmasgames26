import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { hashPassword } from '../src/auth/password';
import { ConfigError, loadConfig } from '../src/config/env';
import { createTestContext } from './helpers';

/**
 * `render.yaml` is the only description of how the server is deployed, and nothing runs it before a teacher does. These
 * tests keep it from drifting away from the code it deploys: the variables it sets are ones the server reads, the ones
 * a production server cannot start without are all in it, its commands and its health check name things that exist.
 */

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const blueprint = readFileSync(path.join(ROOT, 'render.yaml'), 'utf8');

interface EnvVar {
  key: string;
  value?: string;
  generateValue?: boolean;
  sync?: boolean;
}

/** The blueprint's `envVars` list. The file is regular enough for a line reader; a YAML parser is not a dependency. */
function envVars(text: string): EnvVar[] {
  const vars: EnvVar[] = [];
  let inside = false;
  for (const line of text.split('\n')) {
    if (/^\s*envVars:\s*$/.test(line)) {
      inside = true;
      continue;
    }
    if (!inside) continue;
    const key = /^\s*-\s*key:\s*(\S+)\s*(?:#.*)?$/.exec(line);
    if (key) {
      vars.push({ key: key[1] ?? '' });
      continue;
    }
    const current = vars[vars.length - 1];
    if (!current) continue;
    const value = /^\s+value:\s*(?:'([^']*)'|"([^"]*)"|([^#\s][^#]*?))\s*(?:#.*)?$/.exec(line);
    if (value) current.value = value[1] ?? value[2] ?? value[3] ?? '';
    if (/^\s+generateValue:\s*true\b/.test(line)) current.generateValue = true;
    if (/^\s+sync:\s*false\b/.test(line)) current.sync = false;
  }
  return vars;
}

/** Variables Render sets or reads itself; the server does not. */
const RENDER_OWN = new Set(['NODE_VERSION']);

/** What an owner types into the dashboard for the values the blueprint asks for (`sync: false`). */
async function ownersValues(): Promise<Record<string, string>> {
  return {
    PUBLIC_WEB_ORIGINS: 'https://reindeer-race.vercel.app',
    DATABASE_URL:
      'postgresql://postgres.abcdefgh:secret@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres',
    BOOTSTRAP_TEACHER_USERNAME: 'teacher',
    BOOTSTRAP_TEACHER_PASSWORD_HASH: await hashPassword('a long classroom password', {
      N: 1024,
      r: 8,
      p: 1,
    }),
    BOOTSTRAP_TEACHER_NAME: 'Teacher',
  };
}

async function deployedEnvironment(): Promise<Record<string, string>> {
  const owner = await ownersValues();
  const env: Record<string, string> = {};
  for (const variable of envVars(blueprint)) {
    if (variable.generateValue)
      env[variable.key] = 'g'.repeat(43); // what Render generates: random, long
    else if (variable.sync === false) {
      const value = owner[variable.key];
      expect(value, `${variable.key} is asked for but this test has no example`).toBeDefined();
      env[variable.key] = value ?? '';
    } else env[variable.key] = variable.value ?? '';
  }
  return env;
}

describe('render.yaml: the environment', () => {
  it('lists every variable of the service', () => {
    expect(envVars(blueprint).map((v) => v.key)).toEqual([
      'NODE_VERSION',
      'NODE_ENV',
      'LOG_LEVEL',
      'TRUST_PROXY',
      'DATABASE_SSL',
      'JWT_SECRET',
      'PUBLIC_WEB_ORIGINS',
      'DATABASE_URL',
      'BOOTSTRAP_TEACHER_USERNAME',
      'BOOTSTRAP_TEACHER_PASSWORD_HASH',
      'BOOTSTRAP_TEACHER_NAME',
    ]);
  });

  it('sets only variables the server reads (a misspelt one would silently do nothing)', () => {
    const source = readFileSync(path.join(ROOT, 'apps/server/src/config/env.ts'), 'utf8');
    for (const { key } of envVars(blueprint)) {
      if (RENDER_OWN.has(key)) continue;
      expect(source, `${key} is in render.yaml but config/env.ts does not read it`).toMatch(
        new RegExp(`\\b${key}\\b`),
      );
    }
  });

  it('keeps secrets out of the file: what the owner or Render provides has no value here', () => {
    for (const variable of envVars(blueprint)) {
      if (variable.sync === false || variable.generateValue) {
        expect(variable.value, `${variable.key} has a value in the file`).toBeUndefined();
      }
    }
    expect(blueprint).not.toMatch(/postgres(ql)?:\/\//);
    expect(blueprint).not.toMatch(/scrypt\$/);
  });

  it('is accepted by the server in production once the owner has filled in what it asks for', async () => {
    const config = loadConfig(await deployedEnvironment());
    expect(config).toMatchObject({
      isProduction: true,
      trustProxy: 1,
      webOrigins: ['https://reindeer-race.vercel.app'],
      database: { ssl: 'require' },
      jwt: { ephemeralSecret: false },
      bootstrapTeacher: { username: 'teacher' },
    });
  });

  it('runs the server in production mode', () => {
    // Without it the server would start in development mode: dev origins, a throw-away signing secret, no database.
    expect(envVars(blueprint).find((v) => v.key === 'NODE_ENV')?.value).toBe('production');
  });

  it('declares everything a production server cannot start without', () => {
    const required = {
      JWT_SECRET: 'j'.repeat(40),
      PUBLIC_WEB_ORIGINS: 'https://reindeer-race.vercel.app',
      DATABASE_URL: 'postgresql://u:p@db.example.test:5432/postgres',
    };
    const minimal = { NODE_ENV: 'production', ...required };
    // If this fails, the server has a new required setting: add it to render.yaml (and docs/DEPLOYMENT.md §3) first.
    expect(() => loadConfig(minimal)).not.toThrow();
    const declared = new Set(envVars(blueprint).map((v) => v.key));
    for (const key of Object.keys(required)) {
      expect(() => loadConfig({ ...minimal, [key]: '' }), `without ${key}`).toThrow(ConfigError);
      expect(declared.has(key), `${key} is required but render.yaml does not declare it`).toBe(
        true,
      );
    }
  });
});

describe('render.yaml: the commands', () => {
  const build = readFileSync(path.join(ROOT, 'apps/server/scripts/build.mjs'), 'utf8');
  const command = (name: string): string =>
    new RegExp(`^\\s*${name}:\\s*(.+?)\\s*$`, 'm').exec(blueprint)?.[1] ?? '';

  it('starts the file the build writes', () => {
    expect(command('startCommand')).toBe('node apps/server/dist/index.js');
    expect(build).toMatch(/index: 'src\/index\.ts'/);
    expect(build).toMatch(/outdir: 'dist'/);
  });

  it('migrates the database before each deploy, with the file the build writes', () => {
    expect(command('preDeployCommand')).toBe('node apps/server/dist/migrate.js');
    expect(build).toMatch(/migrate: 'src\/db\/migrate-cli\.ts'/);
  });

  it('builds the server from the repository root, where the workspaces resolve', () => {
    expect(command('buildCommand')).toBe(
      'npm ci --include=dev && npm run build -w @reindeer/server',
    );
  });

  it('redeploys only for what the server is made of, and names paths that exist', () => {
    const section =
      /buildFilter:\s*\n\s*paths:\s*\n((?:\s+-\s+\S+\s*\n)+)/.exec(blueprint)?.[1] ?? '';
    const paths = [...section.matchAll(/-\s+(\S+)/g)].map((m) => m[1] ?? '');
    expect(paths).toEqual([
      'apps/server/**',
      'packages/shared/**',
      'content/**',
      'supabase/migrations/**',
      'package.json',
      'package-lock.json',
      'tsconfig.base.json',
    ]);
    for (const entry of paths) {
      const target = path.join(ROOT, entry.replace(/\/\*\*$/, ''));
      expect(existsSync(target), `${entry} names nothing in the repository`).toBe(true);
    }
  });

  it('only lists workspaces the server really depends on', () => {
    const pkg = JSON.parse(readFileSync(path.join(ROOT, 'apps/server/package.json'), 'utf8')) as {
      dependencies: Record<string, string>;
    };
    const workspaces = Object.keys(pkg.dependencies).filter((name) =>
      name.startsWith('@reindeer/'),
    );
    expect(workspaces).toEqual(['@reindeer/shared']);
  });

  it('health-checks a path the server answers without touching the database', async () => {
    const path_ = command('healthCheckPath');
    expect(path_).toBe('/api/health');
    const ctx = await createTestContext();
    const response = await request(createApp(ctx)).get(path_);
    expect(response.status).toBe(200);
  });
});
