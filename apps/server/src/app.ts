import cors from 'cors';
import express, { type ErrorRequestHandler, type Express, type RequestHandler } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import type { ApiErrorBody, ErrorCode } from '@reindeer/shared';
import type { ServerContext } from './context';
import { isAppError } from './errors';
import { apiRouter } from './routes';
import type { RateLimitSettings } from './routes/rate-limits';

export interface AppOptions {
  rateLimits?: Partial<RateLimitSettings>;
}

/** HTTP error bodies are `{ error: { code, message } }` (the socket ack shape adds `ok:false`; HTTP does not). */
const errorBody = (code: ErrorCode, message: string): ApiErrorBody => ({
  error: { code, message },
});

const notFound: RequestHandler = (_req, res) => {
  res.status(404).json(errorBody('NOT_FOUND', 'Not found'));
};

interface HttpishError {
  status?: unknown;
  statusCode?: unknown;
  type?: unknown;
}

function clientErrorStatus(error: unknown): number | null {
  if (typeof error !== 'object' || error === null) return null;
  const { status, statusCode } = error as HttpishError;
  const value = typeof status === 'number' ? status : statusCode;
  return typeof value === 'number' && value >= 400 && value < 500 ? value : null;
}

function errorHandler(ctx: ServerContext): ErrorRequestHandler {
  return (error: unknown, _req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }
    if (isAppError(error)) {
      res.status(error.status).json({ error: error.toApiError() });
      return;
    }
    // Malformed / oversized JSON bodies are reported by the body parser with a 4xx status.
    const status = clientErrorStatus(error);
    if (status !== null) {
      res
        .status(status)
        .json(errorBody('INVALID_PAYLOAD', 'The request body is invalid or too large'));
      return;
    }
    ctx.logger.error({ err: error }, 'unhandled error in request');
    res.status(500).json(errorBody('INTERNAL', 'Something went wrong on the server'));
  };
}

export function createApp(ctx: ServerContext, options: AppOptions = {}): Express {
  const { config, logger } = ctx;
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);

  app.use(
    pinoHttp({
      logger,
      autoLogging: { ignore: (req) => req.url === '/api/health' },
      // Never log authorization headers, bodies or query strings that may carry secrets. The response is cut down the
      // same way: pino-http's default writes every response header (the CSP, the rate-limit partition key, any future
      // Set-Cookie) into every line, about 1 KB each, which is noise at best and a leak waiting to happen at worst.
      serializers: {
        req: (req: { method?: string; url?: string; id?: unknown }) => ({
          id: req.id,
          method: req.method,
          url: req.url?.split('?')[0],
        }),
        res: (res: { statusCode?: number }) => ({ statusCode: res.statusCode }),
      },
    }),
  );
  app.use(helmet());
  app.use(
    cors({
      // Requests without an Origin header (curl, health checks, server-to-server) are allowed; browsers must match.
      origin: (origin, callback) => {
        callback(null, !origin || config.webOrigins.includes(origin));
      },
      methods: ['GET', 'POST', 'DELETE'],
      allowedHeaders: ['Authorization', 'Content-Type'],
      maxAge: 600,
    }),
  );
  app.use(express.json({ limit: '10kb' }));

  app.use('/api', apiRouter(ctx, options.rateLimits));
  app.use(notFound);
  app.use(errorHandler(ctx));
  return app;
}
