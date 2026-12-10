import { Router } from 'express';
import { PROTOCOL_VERSION, type HealthResponse } from '@reindeer/shared';
import type { ServerContext } from '../context';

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
      await ctx.store.ping();
      res.json({ status: 'ready', store: ctx.store.kind, persistence: ctx.queue.health() });
    } catch (error) {
      ctx.logger.error({ err: error }, 'readiness check failed');
      res.status(503).json({ status: 'unavailable', store: ctx.store.kind });
    }
  });

  return router;
}
