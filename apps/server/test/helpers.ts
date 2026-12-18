import type { GameId } from '@reindeer/shared';
import { loadConfig, type Config } from '../src/config/env';
import { hashPassword } from '../src/auth/password';
import { loadContent, type ContentLibrary, type LoadedContent } from '../src/content/loader';
import { createServerContext, type ServerContext } from '../src/context';
import { createMemoryStore } from '../src/db/repositories/memory';
import type { Store, TeacherRecord } from '../src/db/repositories/types';
import { createSilentLogger } from '../src/logging/logger';
import { startServer, type RunningServer } from '../src/server';
import type { RateLimitSettings } from '../src/routes/rate-limits';
import type { Clock } from '../src/util/clock';

/** A clock the test moves by hand. */
export class TestClock implements Clock {
  private ms: number;

  constructor(startIso = '2026-12-10T09:00:00.000Z') {
    this.ms = Date.parse(startIso);
  }

  now(): Date {
    return new Date(this.ms);
  }

  advance(milliseconds: number): void {
    this.ms += milliseconds;
  }
}

export const TEST_SECRET = 'test-secret-test-secret-test-secret-0123456789';

export function testConfig(env: Record<string, string> = {}): Config {
  return loadConfig({
    NODE_ENV: 'test',
    JWT_SECRET: TEST_SECRET,
    LOG_LEVEL: 'silent',
    PUBLIC_WEB_ORIGINS: 'http://localhost:5173',
    ...env,
  });
}

let cachedLibrary: Promise<ContentLibrary> | undefined;
/** The real sample content of every game shipped in /content — tests exercise the same files the app serves. */
export function sampleLibrary(): Promise<ContentLibrary> {
  cachedLibrary ??= loadContent(testConfig().contentDir);
  return cachedLibrary;
}

/** One game's sample content (game 1 unless asked otherwise). */
export async function sampleContent(game: GameId = 'christmas'): Promise<LoadedContent> {
  return (await sampleLibrary())[game];
}

/** Cheap scrypt parameters keep the suite fast; the stored hash carries them, so verification still works. */
export const FAST_SCRYPT = { N: 1024, r: 8, p: 1 } as const;

export async function seedTeacher(
  store: Store,
  username = 'teacher',
  password = 'correct horse battery',
  displayName = 'Test Teacher',
  isAdmin = false,
): Promise<TeacherRecord> {
  return store.teachers.create({
    username,
    displayName,
    passwordHash: await hashPassword(password, FAST_SCRYPT),
    isAdmin,
  });
}

export interface TestContextOptions {
  clock?: Clock;
  store?: Store;
  env?: Record<string, string>;
}

export async function createTestContext(options: TestContextOptions = {}): Promise<ServerContext> {
  const clock = options.clock;
  return createServerContext({
    config: testConfig(options.env),
    logger: createSilentLogger(),
    store: options.store ?? createMemoryStore(clock),
    content: await sampleLibrary(),
    ...(clock ? { clock } : {}),
  });
}

export interface TestServer {
  ctx: ServerContext;
  server: RunningServer;
  url: string;
  close(): Promise<void>;
}

export async function startTestServer(
  options: TestContextOptions & {
    rateLimits?: Partial<RateLimitSettings>;
    ctx?: ServerContext;
  } = {},
): Promise<TestServer> {
  const ctx = options.ctx ?? (await createTestContext(options));
  const server = await startServer(ctx, {
    port: 0,
    host: '127.0.0.1',
    ...(options.rateLimits ? { app: { rateLimits: options.rateLimits } } : {}),
  });
  return {
    ctx,
    server,
    url: server.url,
    close: async () => {
      await server.close();
    },
  };
}
