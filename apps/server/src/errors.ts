import { HTTP_STATUS_BY_CODE, type ApiError, type ErrorCode } from '@reindeer/shared';

/** Expected, user-facing failure. Anything else that is thrown is a bug and becomes `INTERNAL`. */
export class AppError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'AppError';
    this.code = code;
  }

  get status(): number {
    return HTTP_STATUS_BY_CODE[this.code];
  }

  toApiError(): ApiError {
    return { code: this.code, message: this.message };
  }
}

export function isAppError(value: unknown): value is AppError {
  return value instanceof AppError;
}
