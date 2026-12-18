import { ensureBootstrapTeacher } from './auth/bootstrap';
import { ConfigError, loadConfig } from './config/env';
import { createServerContext } from './context';
import { startServer } from './server';
import { ContentError } from './content/loader';

const EVICTION_INTERVAL_MS = 10 * 60_000;
const CLOSED_SESSION_IDLE_MS = 30 * 60_000;
/** A lesson is under an hour; a session nobody is connected to for two hours after its last change is not coming back today. */
const ACTIVE_SESSION_IDLE_MS = 2 * 60 * 60_000;
const FORCE_EXIT_AFTER_MS = 10_000;

async function main(): Promise<void> {
  const config = loadConfig();
  const ctx = await createServerContext({ config });
  const { logger } = ctx;

  await ensureBootstrapTeacher(ctx);
  const server = await startServer(ctx);
  logger.info(
    {
      port: server.port,
      env: config.env,
      store: ctx.store.kind,
      version: config.version,
      content: Object.fromEntries(
        Object.values(ctx.content).map((c) => [c.game, { version: c.version, status: c.status }]),
      ),
    },
    'Christmas Reindeer Race server listening',
  );

  // A session only needs memory while somebody is using it; it reloads from the database on demand.
  const eviction = setInterval(() => {
    const evicted = ctx.sessions.evictIdle({
      closedIdleMs: CLOSED_SESSION_IDLE_MS,
      activeIdleMs: ACTIVE_SESSION_IDLE_MS,
      inUse: (sessionId) => server.realtime.devicesConnected(sessionId) > 0,
    });
    if (evicted > 0) logger.debug({ evicted }, 'evicted idle sessions');
  }, EVICTION_INTERVAL_MS);
  eviction.unref();

  let stopping = false;
  const shutdown = async (reason: string, exitCode: number): Promise<void> => {
    if (stopping) return;
    stopping = true;
    logger.info({ reason }, 'shutting down');
    clearInterval(eviction);
    setTimeout(() => {
      logger.error('graceful shutdown timed out — forcing exit');
      process.exit(1);
    }, FORCE_EXIT_AFTER_MS).unref();
    try {
      const flushed = await server.close();
      process.exit(flushed ? exitCode : 1);
    } catch (error) {
      logger.error({ err: error }, 'error during shutdown');
      process.exit(1);
    }
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM', 0));
  process.on('SIGINT', () => void shutdown('SIGINT', 0));
  process.on('unhandledRejection', (reason) => {
    // Log and keep serving: one failed background task must not end a lesson.
    logger.error({ err: reason }, 'unhandled promise rejection');
  });
  process.on('uncaughtException', (error) => {
    logger.fatal({ err: error }, 'uncaught exception');
    void shutdown('uncaughtException', 1);
  });
}

main().catch((error: unknown) => {
  if (error instanceof ConfigError || error instanceof ContentError) {
    console.error(error.message);
  } else {
    console.error('Server failed to start:', error);
  }
  process.exit(1);
});
