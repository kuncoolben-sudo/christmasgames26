import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { z } from 'zod';
import { findInAncestors } from '../util/paths';

/**
 * All environment access goes through here. The process refuses to start on invalid configuration
 * (docs/SECURITY.md §7 — no weak or missing secrets in production).
 */

export class ConfigError extends Error {
  constructor(public readonly problems: string[]) {
    super(`Invalid configuration:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    this.name = 'ConfigError';
  }
}

declare const __APP_VERSION__: string | undefined;
export const APP_VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev';

export type NodeEnv = 'development' | 'test' | 'production';
export type DatabaseSslMode = 'disable' | 'require' | 'verify';

export interface Config {
  env: NodeEnv;
  isProduction: boolean;
  port: number;
  host: string;
  webOrigins: string[];
  jwt: {
    secret: string;
    ephemeralSecret: boolean;
    issuer: string;
    teacherTtlSeconds: number;
    deviceTtlSeconds: number;
  };
  pairingTtlSeconds: number;
  database: {
    url: string;
    ssl: DatabaseSslMode;
    caPem: string | undefined;
    poolMax: number;
  } | null;
  allowMemoryStore: boolean;
  bootstrapTeacher: { username: string; passwordHash: string; displayName: string } | null;
  trustProxy: number;
  logLevel: string;
  contentDir: string;
  migrationsDir: string;
  version: string;
}

const emptyToUndefined = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v);
const optionalString = z.preprocess(emptyToUndefined, z.string().optional());
const int = (def: number, min: number, max: number) =>
  z.preprocess(emptyToUndefined, z.coerce.number().int().min(min).max(max).default(def));

const envSchema = z.object({
  NODE_ENV: z.preprocess(
    emptyToUndefined,
    z.enum(['development', 'test', 'production']).default('development'),
  ),
  PORT: int(8787, 0, 65535),
  HOST: z.preprocess(emptyToUndefined, z.string().default('0.0.0.0')),
  PUBLIC_WEB_ORIGINS: optionalString,
  JWT_SECRET: optionalString,
  JWT_ISSUER: z.preprocess(emptyToUndefined, z.string().default('reindeer-race')),
  TEACHER_TOKEN_TTL_SECONDS: int(12 * 3600, 60, 7 * 86400),
  DEVICE_TOKEN_TTL_SECONDS: int(12 * 3600, 60, 7 * 86400),
  PAIRING_CODE_TTL_SECONDS: int(300, 30, 3600),
  DATABASE_URL: optionalString,
  DATABASE_SSL: z.preprocess(emptyToUndefined, z.enum(['disable', 'require', 'verify']).optional()),
  DATABASE_SSL_CA: optionalString,
  DATABASE_POOL_MAX: int(5, 1, 20),
  ALLOW_MEMORY_STORE: z.preprocess(emptyToUndefined, z.stringbool().default(false)),
  BOOTSTRAP_TEACHER_USERNAME: optionalString,
  BOOTSTRAP_TEACHER_PASSWORD_HASH: optionalString,
  BOOTSTRAP_TEACHER_NAME: optionalString,
  TRUST_PROXY: z.preprocess(emptyToUndefined, z.coerce.number().int().min(0).max(5).optional()),
  LOG_LEVEL: z.preprocess(
    emptyToUndefined,
    z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  ),
  CONTENT_DIR: optionalString,
  MIGRATIONS_DIR: optionalString,
});

const DEV_ORIGINS = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
];

function parseOrigins(raw: string, problems: string[]): string[] {
  const origins: string[] = [];
  for (const item of raw.split(',')) {
    const value = item.trim().replace(/\/+$/, '');
    if (!value) continue;
    // `new URL()` happily parses "https://*.example.com", so wildcards must be refused explicitly.
    if (value.includes('*')) {
      problems.push(
        `PUBLIC_WEB_ORIGINS entry "${value}" is not valid (wildcards are not allowed — list each origin)`,
      );
      continue;
    }
    try {
      const url = new URL(value);
      if ((url.protocol !== 'http:' && url.protocol !== 'https:') || url.origin !== value) {
        problems.push(
          `PUBLIC_WEB_ORIGINS entry "${value}" must be a bare origin like https://app.example.com`,
        );
      } else {
        origins.push(url.origin);
      }
    } catch {
      problems.push(
        `PUBLIC_WEB_ORIGINS entry "${value}" is not a valid URL (wildcards are not allowed)`,
      );
    }
  }
  return origins;
}

function isLocalHost(hostname: string): boolean {
  return ['localhost', '127.0.0.1', '::1', '[::1]'].includes(hostname) || hostname.startsWith('/');
}

export function loadConfig(source: NodeJS.ProcessEnv = process.env): Config {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    throw new ConfigError(
      parsed.error.issues.map((i) => `${i.path.join('.') || '(env)'}: ${i.message}`),
    );
  }
  const e = parsed.data;
  const isProduction = e.NODE_ENV === 'production';
  const problems: string[] = [];

  // --- JWT secret ---
  let secret = e.JWT_SECRET;
  let ephemeralSecret = false;
  if (!secret) {
    if (isProduction) {
      problems.push('JWT_SECRET is required in production (at least 32 characters)');
    } else {
      secret = randomBytes(48).toString('base64url');
      ephemeralSecret = true;
    }
  } else if (secret.length < 32) {
    problems.push('JWT_SECRET must be at least 32 characters');
  }

  // --- CORS origins ---
  let webOrigins: string[];
  if (e.PUBLIC_WEB_ORIGINS) {
    webOrigins = parseOrigins(e.PUBLIC_WEB_ORIGINS, problems);
  } else if (isProduction) {
    problems.push('PUBLIC_WEB_ORIGINS is required in production (comma-separated web origins)');
    webOrigins = [];
  } else {
    webOrigins = DEV_ORIGINS;
  }

  // --- Database ---
  let database: Config['database'] = null;
  if (e.DATABASE_URL) {
    try {
      const url = new URL(e.DATABASE_URL);
      if (url.protocol !== 'postgres:' && url.protocol !== 'postgresql:') {
        problems.push('DATABASE_URL must start with postgres:// or postgresql://');
      }
      const ssl: DatabaseSslMode =
        e.DATABASE_SSL ?? (isLocalHost(url.hostname) ? 'disable' : 'require');
      if (ssl === 'verify' && !e.DATABASE_SSL_CA) {
        problems.push('DATABASE_SSL=verify requires DATABASE_SSL_CA (PEM certificate)');
      }
      database = {
        url: e.DATABASE_URL,
        ssl,
        caPem: e.DATABASE_SSL_CA,
        poolMax: e.DATABASE_POOL_MAX,
      };
    } catch {
      problems.push('DATABASE_URL is not a valid connection URL');
    }
  } else if (isProduction && !e.ALLOW_MEMORY_STORE) {
    problems.push(
      'DATABASE_URL is required in production (set ALLOW_MEMORY_STORE=true only for throw-away demos)',
    );
  }

  // --- Bootstrap teacher ---
  let bootstrapTeacher: Config['bootstrapTeacher'] = null;
  if (e.BOOTSTRAP_TEACHER_USERNAME || e.BOOTSTRAP_TEACHER_PASSWORD_HASH) {
    if (!e.BOOTSTRAP_TEACHER_USERNAME || !e.BOOTSTRAP_TEACHER_PASSWORD_HASH) {
      problems.push(
        'BOOTSTRAP_TEACHER_USERNAME and BOOTSTRAP_TEACHER_PASSWORD_HASH must be set together',
      );
    } else if (!e.BOOTSTRAP_TEACHER_PASSWORD_HASH.startsWith('scrypt$')) {
      problems.push('BOOTSTRAP_TEACHER_PASSWORD_HASH must be a scrypt hash (npm run teacher:hash)');
    } else {
      bootstrapTeacher = {
        username: e.BOOTSTRAP_TEACHER_USERNAME.trim().toLowerCase(),
        passwordHash: e.BOOTSTRAP_TEACHER_PASSWORD_HASH,
        displayName: e.BOOTSTRAP_TEACHER_NAME ?? e.BOOTSTRAP_TEACHER_USERNAME,
      };
    }
  }

  // --- Directories ---
  let contentDir = e.CONTENT_DIR;
  if (!contentDir) {
    const root = findInAncestors('content/teams.json');
    if (root) contentDir = path.join(root, 'content');
    else problems.push('content directory not found (set CONTENT_DIR)');
  }
  let migrationsDir = e.MIGRATIONS_DIR;
  if (!migrationsDir) {
    const root = findInAncestors('supabase/migrations');
    migrationsDir = root ? path.join(root, 'supabase', 'migrations') : undefined;
  }

  if (problems.length > 0) throw new ConfigError(problems);

  const commit = source['RENDER_GIT_COMMIT'] ?? source['GIT_COMMIT'];
  return {
    env: e.NODE_ENV,
    isProduction,
    port: e.PORT,
    host: e.HOST,
    webOrigins,
    jwt: {
      secret: secret as string,
      ephemeralSecret,
      issuer: e.JWT_ISSUER,
      teacherTtlSeconds: e.TEACHER_TOKEN_TTL_SECONDS,
      deviceTtlSeconds: e.DEVICE_TOKEN_TTL_SECONDS,
    },
    pairingTtlSeconds: e.PAIRING_CODE_TTL_SECONDS,
    database,
    allowMemoryStore: e.ALLOW_MEMORY_STORE,
    bootstrapTeacher,
    trustProxy: e.TRUST_PROXY ?? (isProduction ? 1 : 0),
    logLevel: e.LOG_LEVEL,
    contentDir: contentDir as string,
    migrationsDir: migrationsDir ?? '',
    version: commit ? `${APP_VERSION}+${commit.slice(0, 7)}` : APP_VERSION,
  };
}
