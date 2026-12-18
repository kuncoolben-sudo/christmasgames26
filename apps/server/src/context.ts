import { TokenService } from './auth/tokens';
import { PairingStore } from './auth/pairing';
import type { Config } from './config/env';
import { loadContent, type ContentLibrary } from './content/loader';
import { createPgDb } from './db/pg-db';
import { assertSchemaReady } from './db/migrate';
import { createMemoryStore } from './db/repositories/memory';
import { createPostgresStore } from './db/repositories/postgres';
import type { Store } from './db/repositories/types';
import { PersistenceQueue } from './game/persistence-queue';
import { SessionManager } from './game/session-manager';
import { createLogger, type Logger } from './logging/logger';
import { randomIds, systemClock, type Clock, type IdGenerator } from './util/clock';

/**
 * The composition root: every long-lived collaborator of the server, built once and handed to the HTTP routes and
 * the realtime gateway. Tests build the same context with an in-memory store, a fixed clock and a silent logger.
 */
export interface ServerContext {
  config: Config;
  logger: Logger;
  clock: Clock;
  ids: IdGenerator;
  store: Store;
  tokens: TokenService;
  pairing: PairingStore;
  queue: PersistenceQueue;
  sessions: SessionManager;
  /** The content of every game. */
  content: ContentLibrary;
  /** Flushes pending writes and releases the database. Call after the HTTP/Socket.IO server has been closed. */
  close(options?: { drainTimeoutMs?: number }): Promise<boolean>;
}

export interface ContextOptions {
  config: Config;
  logger?: Logger;
  clock?: Clock;
  ids?: IdGenerator;
  /** Defaults to PostgreSQL when `config.database` is set, otherwise the in-memory store. */
  store?: Store;
  /** Defaults to the files in `config.contentDir`. */
  content?: ContentLibrary;
}

async function createStore(config: Config, logger: Logger, clock: Clock): Promise<Store> {
  if (!config.database) {
    logger.warn(
      'DATABASE_URL is not set — using the IN-MEMORY store. Data is lost on restart. Never use this for a real lesson.',
    );
    return createMemoryStore(clock);
  }
  const db = createPgDb({ ...config.database, logger });
  try {
    await assertSchemaReady(db);
    const store = createPostgresStore(db);
    await store.ping();
    return store;
  } catch (error) {
    await db.close().catch(() => undefined);
    throw error;
  }
}

export async function createServerContext(options: ContextOptions): Promise<ServerContext> {
  const { config } = options;
  const logger =
    options.logger ?? createLogger({ level: config.logLevel, pretty: !config.isProduction });
  const clock = options.clock ?? systemClock;
  const ids = options.ids ?? randomIds;

  const content = options.content ?? (await loadContent(config.contentDir));
  for (const game of Object.values(content)) {
    if (game.status === 'sample') {
      logger.warn(
        { game: game.game, contentVersion: game.version },
        'quiz content is marked "sample" (placeholder questions) — replace it with approved lesson content',
      );
    }
  }
  const store = options.store ?? (await createStore(config, logger, clock));

  const tokens = new TokenService(
    {
      secret: config.jwt.secret,
      issuer: config.jwt.issuer,
      teacherTtlSeconds: config.jwt.teacherTtlSeconds,
      deviceTtlSeconds: config.jwt.deviceTtlSeconds,
    },
    clock,
  );
  if (config.jwt.ephemeralSecret) {
    logger.warn(
      'JWT_SECRET is not set — using a random secret; every token becomes invalid on restart.',
    );
  }
  const pairing = new PairingStore(config.pairingTtlSeconds * 1000, clock);
  const queue = new PersistenceQueue({ sessions: store.sessions, logger });
  const sessions = new SessionManager({ store, queue, content, clock, ids, logger });

  return {
    config,
    logger,
    clock,
    ids,
    store,
    tokens,
    pairing,
    queue,
    sessions,
    content,
    async close(closeOptions) {
      const flushed = await queue.drain(closeOptions?.drainTimeoutMs ?? 5_000);
      if (!flushed) logger.error('shutdown: some changes could not be written to the database');
      queue.close();
      await store.close();
      return flushed;
    },
  };
}
