import type { Request } from 'express';
import { ipKeyGenerator, rateLimit, type RateLimitRequestHandler } from 'express-rate-limit';

/**
 * HTTP abuse limits (docs/SECURITY.md §6). State is in-memory per process, which matches the single-instance
 * deployment (docs/DEPLOYMENT.md). Responses use the standard API error shape.
 */

export interface RateLimitSettings {
  /** Failed + successful logins per IP in the window. */
  loginPerIp: number;
  /** Failed logins per (IP, username) in the window — slows password guessing against one account. */
  loginFailuresPerAccount: number;
  /** Failed pairing-code redemptions per IP in the window. */
  redeemFailuresPerIp: number;
  /** All other API calls per IP per minute. */
  apiPerMinute: number;
  windowMs: number;
}

export const DEFAULT_RATE_LIMITS: RateLimitSettings = {
  loginPerIp: 40,
  loginFailuresPerAccount: 8,
  redeemFailuresPerIp: 15,
  apiPerMinute: 600,
  windowMs: 15 * 60 * 1000,
};

const limitedHandler = (message: string): Parameters<typeof rateLimit>[0] => ({
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({ error: { code: 'RATE_LIMITED', message } });
  },
});

function clientKey(req: Request): string {
  return ipKeyGenerator(req.ip ?? 'unknown');
}

function usernameKey(req: Request): string {
  const body = req.body as { username?: unknown } | undefined;
  const username = typeof body?.username === 'string' ? body.username.trim().toLowerCase() : '';
  return `${clientKey(req)}|${username.slice(0, 64)}`;
}

export interface RouteLimiters {
  login: RateLimitRequestHandler[];
  redeem: RateLimitRequestHandler[];
  api: RateLimitRequestHandler;
}

export function createLimiters(settings: RateLimitSettings): RouteLimiters {
  const { windowMs } = settings;
  return {
    login: [
      rateLimit({
        ...limitedHandler('Too many login attempts — wait a few minutes and try again'),
        windowMs,
        limit: settings.loginPerIp,
        keyGenerator: clientKey,
      }),
      rateLimit({
        ...limitedHandler(
          'Too many failed logins for this account — wait a few minutes and try again',
        ),
        windowMs,
        limit: settings.loginFailuresPerAccount,
        skipSuccessfulRequests: true,
        keyGenerator: usernameKey,
      }),
    ],
    redeem: [
      rateLimit({
        ...limitedHandler('Too many wrong pairing codes — wait a few minutes and try again'),
        windowMs,
        limit: settings.redeemFailuresPerIp,
        skipSuccessfulRequests: true,
        keyGenerator: clientKey,
      }),
    ],
    api: rateLimit({
      ...limitedHandler('Too many requests — slow down'),
      windowMs: 60_000,
      limit: settings.apiPerMinute,
      keyGenerator: clientKey,
    }),
  };
}
