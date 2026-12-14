export const ERROR_CODES = [
  'UNAUTHENTICATED',
  'TOKEN_EXPIRED',
  'FORBIDDEN',
  'INVALID_PAYLOAD',
  'NOT_FOUND',
  'UNKNOWN_CARD',
  'UNKNOWN_TEAM',
  'DUPLICATE_ANSWER',
  'QUESTION_NOT_OPEN',
  'STALE_STATE',
  'INVALID_TRANSITION',
  'GAME_PAUSED',
  'SESSION_CLOSED',
  'RATE_LIMITED',
  'PAIRING_INVALID',
  'DEVICE_REVOKED',
  'USERNAME_TAKEN',
  'INTERNAL',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export interface ApiError {
  code: ErrorCode;
  message: string;
}

/** Result of a socket command (delivered through the Socket.IO acknowledgement callback). */
export type Ack<T extends object = object> = ({ ok: true } & T) | { ok: false; error: ApiError };

export const HTTP_STATUS_BY_CODE: Record<ErrorCode, number> = {
  UNAUTHENTICATED: 401,
  TOKEN_EXPIRED: 401,
  FORBIDDEN: 403,
  INVALID_PAYLOAD: 400,
  NOT_FOUND: 404,
  UNKNOWN_CARD: 404,
  UNKNOWN_TEAM: 404,
  DUPLICATE_ANSWER: 409,
  QUESTION_NOT_OPEN: 409,
  STALE_STATE: 409,
  INVALID_TRANSITION: 409,
  GAME_PAUSED: 409,
  SESSION_CLOSED: 409,
  RATE_LIMITED: 429,
  PAIRING_INVALID: 400,
  DEVICE_REVOKED: 401,
  USERNAME_TAKEN: 409,
  INTERNAL: 500,
};

/**
 * Handshake rejections after which retrying cannot succeed without user action
 * (log in again / re-pair). The web client stops reconnecting on these.
 */
export const FATAL_CONNECT_ERRORS: readonly ErrorCode[] = [
  'UNAUTHENTICATED',
  'TOKEN_EXPIRED',
  'FORBIDDEN',
  'NOT_FOUND',
  'SESSION_CLOSED',
  'DEVICE_REVOKED',
];

export function isErrorCode(value: unknown): value is ErrorCode {
  return typeof value === 'string' && (ERROR_CODES as readonly string[]).includes(value);
}

export function fail(code: ErrorCode, message: string): { ok: false; error: ApiError } {
  return { ok: false, error: { code, message } };
}
