import { Router } from 'express';
import { PROTOCOL_VERSION, type HealthResponse } from '@reindeer/shared';
import type { ServerContext } from '../context';

/** A readiness probe answers "no" rather than hang when the database is silent. */
const READY_TIMEOUT_MS = 5_000;

function withTimeout<T>(work: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const limit = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(new Error(`${what} did not answer within ${String(ms)} ms`)),
      ms,
    );
  });
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}

export function healthRouter(ctx: ServerContext): Router {
  const router = Router();

  /** Liveness: cheap, no I/O — used by the host's health check. */
  router.get('/health', (_req, res) => {
    const body: HealthResponse = {
      status: 'ok',
      uptimeSec: Math.round(process.uptime()),
      protocol: PROTOCOL_VERSION,
      version: ctx.config.version,
    };
    res.json(body);
  });

  /** Readiness: includes a database round-trip. */
  router.get('/ready', async (_req, res) => {
    try {
      await withTimeout(ctx.store.ping(), READY_TIMEOUT_MS, 'the database');
      res.json({ status: 'ready', store: ctx.store.kind, persistence: ctx.queue.health() });
    } catch (error) {
      ctx.logger.error({ err: error }, 'readiness check failed');
      res.status(503).json({ status: 'unavailable', store: ctx.store.kind });
    }
  });

  return router;
}
