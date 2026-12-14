import { Router } from 'express';
import type { ServerContext } from '../context';
import { authRouter } from './auth';
import { healthRouter } from './health';
import { createLimiters, DEFAULT_RATE_LIMITS, type RateLimitSettings } from './rate-limits';
import { pairingRouter, sessionsRouter } from './sessions';
import { teachersRouter } from './teachers';

export function apiRouter(ctx: ServerContext, rateLimits: Partial<RateLimitSettings> = {}): Router {
  const limiters = createLimiters({ ...DEFAULT_RATE_LIMITS, ...rateLimits });
  const router = Router();

  router.use(healthRouter(ctx)); // before the general limiter: health checks must never be throttled
  router.use(limiters.api);
  router.use(authRouter(ctx, limiters));
  router.use(sessionsRouter(ctx));
  router.use(teachersRouter(ctx));
  router.use(pairingRouter(ctx, limiters));
  return router;
}
