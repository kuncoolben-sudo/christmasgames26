import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from '../src/config/env';

const PROD = {
  NODE_ENV: 'production',
  JWT_SECRET: 'x'.repeat(40),
  PUBLIC_WEB_ORIGINS: 'https://reindeer.example.app',
  DATABASE_URL: 'postgresql://u:p@db.example.supabase.co:5432/postgres',
};

const problems = (env: Record<string, string>): string[] => {
  try {
    loadConfig(env);
  } catch (error) {
    if (error instanceof ConfigError) return error.problems;
    throw error;
  }
  return [];
};

describe('configuration', () => {
  it('has safe, working development defaults', () => {
    const config = loadConfig({});
    expect(config).toMatchObject({
      env: 'development',
      isProduction: false,
      port: 8787,
      database: null,
    });
    expect(config.jwt.ephemeralSecret).toBe(true);
    expect(config.jwt.secret.length).toBeGreaterThanOrEqual(32);
    expect(config.webOrigins).toContain('http://localhost:5173');
    expect(config.trustProxy).toBe(0);
    expect(config.contentDir).toMatch(/content$/);
    expect(config.migrationsDir).toMatch(/supabase\/migrations$/);
  });

  it('accepts a complete production configuration', () => {
    const config = loadConfig(PROD);
    expect(config.isProduction).toBe(true);
    expect(config.webOrigins).toEqual(['https://reindeer.example.app']);
    expect(config.trustProxy).toBe(1);
    expect(config.database).toMatchObject({ ssl: 'require', poolMax: 5 });
    expect(config.jwt.ephemeralSecret).toBe(false);
  });

  it('refuses to start in production without the essentials (all problems listed at once)', () => {
    const list = problems({ NODE_ENV: 'production' });
    expect(list.join('\n')).toMatch(/JWT_SECRET is required/);
    expect(list.join('\n')).toMatch(/PUBLIC_WEB_ORIGINS is required/);
    expect(list.join('\n')).toMatch(/DATABASE_URL is required/);
  });

  it('refuses weak secrets', () => {
    expect(problems({ ...PROD, JWT_SECRET: 'short' }).join()).toMatch(/at least 32/);
  });

  it('allows the in-memory store in production only when explicitly requested', () => {
    const { DATABASE_URL: _unused, ...withoutDb } = PROD;
    expect(problems(withoutDb)).not.toEqual([]);
    expect(problems({ ...withoutDb, ALLOW_MEMORY_STORE: 'true' })).toEqual([]);
  });

  it('rejects wildcard, malformed and non-origin CORS entries', () => {
    for (const bad of [
      '*',
      'https://*.example.com',
      'ftp://example.com',
      'example.com',
      'https://a.example.com/path',
    ]) {
      expect(problems({ ...PROD, PUBLIC_WEB_ORIGINS: bad }).join(), bad).toMatch(
        /PUBLIC_WEB_ORIGINS/,
      );
    }
    const ok = loadConfig({
      ...PROD,
      PUBLIC_WEB_ORIGINS: 'https://a.example.com/, https://b.example.com',
    });
    expect(ok.webOrigins).toEqual(['https://a.example.com', 'https://b.example.com']);
  });

  it('chooses database TLS by host and honours explicit settings', () => {
    expect(loadConfig({ DATABASE_URL: 'postgresql://u:p@localhost:5432/db' }).database?.ssl).toBe(
      'disable',
    );
    expect(
      loadConfig({ DATABASE_URL: 'postgresql://u:p@db.example.com:5432/db' }).database?.ssl,
    ).toBe('require');
    expect(
      loadConfig({ DATABASE_URL: 'postgresql://u:p@db.example.com/db', DATABASE_SSL: 'disable' })
        .database?.ssl,
    ).toBe('disable');
    expect(
      problems({
        DATABASE_URL: 'postgresql://u:p@db.example.com/db',
        DATABASE_SSL: 'verify',
      }).join(),
    ).toMatch(/DATABASE_SSL_CA/);
    expect(problems({ DATABASE_URL: 'mysql://u:p@db.example.com/db' }).join()).toMatch(/postgres/);
    expect(problems({ DATABASE_URL: 'not a url' }).join()).toMatch(/valid connection URL/);
  });

  it('validates the bootstrap teacher settings', () => {
    expect(problems({ BOOTSTRAP_TEACHER_USERNAME: 'ann' }).join()).toMatch(/set together/);
    expect(
      problems({
        BOOTSTRAP_TEACHER_USERNAME: 'ann',
        BOOTSTRAP_TEACHER_PASSWORD_HASH: 'plain',
      }).join(),
    ).toMatch(/scrypt hash/);
    const ok = loadConfig({
      BOOTSTRAP_TEACHER_USERNAME: ' Ann ',
      BOOTSTRAP_TEACHER_PASSWORD_HASH: 'scrypt$1024$8$1$c2FsdA==$aGFzaA==',
    });
    expect(ok.bootstrapTeacher).toMatchObject({ username: 'ann', displayName: ' Ann ' });
  });

  it('treats empty strings as unset and validates numbers', () => {
    expect(loadConfig({ PORT: '', JWT_SECRET: '' }).port).toBe(8787);
    expect(problems({ PORT: 'abc' })).not.toEqual([]);
    expect(problems({ PORT: '70000' })).not.toEqual([]);
    expect(problems({ TEACHER_TOKEN_TTL_SECONDS: '5' })).not.toEqual([]);
    expect(problems({ LOG_LEVEL: 'loud' })).not.toEqual([]);
  });

  it('adds the commit to the reported version when the host provides one', () => {
    expect(loadConfig({ RENDER_GIT_COMMIT: 'abcdef1234567890' }).version).toMatch(/\+abcdef1$/);
  });
});
