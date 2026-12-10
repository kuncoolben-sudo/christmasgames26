import pino, { type DestinationStream, type Logger } from 'pino';

export type { Logger };

export interface LoggerOptions {
  level: string;
  pretty?: boolean;
  /** Where log lines go (default: stdout). Tests pass an in-memory stream to assert on what is logged. */
  destination?: DestinationStream;
}

/** Secrets must never reach the logs: tokens, passwords, hashes and authorization headers are redacted. */
export const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'password',
  'token',
  'passwordHash',
  'auth.token',
  '*.password',
  '*.token',
  '*.passwordHash',
];

export function createLogger({ level, pretty = false, destination }: LoggerOptions): Logger {
  const options = {
    level,
    redact: { paths: REDACT_PATHS, censor: '[redacted]' },
    ...(pretty && !destination
      ? {
          transport: {
            target: 'pino-pretty',
            options: { colorize: true, translateTime: 'HH:MM:ss' },
          },
        }
      : {}),
  };
  return destination ? pino(options, destination) : pino(options);
}

export function createSilentLogger(): Logger {
  return pino({ level: 'silent' });
}
