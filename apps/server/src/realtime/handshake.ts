import { z } from 'zod';
import type { Role } from '@reindeer/shared';
import { AppError, isAppError } from '../errors';
import type { ServerContext } from '../context';
import type { Logger } from '../logging/logger';

/**
 * Socket.IO handshake authentication (docs/REALTIME_PROTOCOL.md §3, docs/SECURITY.md §4).
 * Kept as a plain async function so every rule can be unit-tested without opening a socket.
 */

const handshakeAuthSchema = z.object({
  token: z.string().min(1).max(4096),
  sessionId: z.string().max(64).optional(),
});

export interface HandshakeResult {
  sessionId: string;
  /** Teacher id or device id — recorded as the actor of every command this socket sends. */
  actorId: string;
  /** Epoch milliseconds at which the credential expires; the gateway closes the socket then. */
  expiresAtMs: number;
}

const UNAUTHENTICATED = () => new AppError('UNAUTHENTICATED', 'Invalid or missing credentials');

export async function authenticateHandshake(
  role: Role,
  rawAuth: unknown,
  ctx: Pick<ServerContext, 'tokens' | 'sessions' | 'store'>,
): Promise<HandshakeResult> {
  const parsed = handshakeAuthSchema.safeParse(rawAuth);
  if (!parsed.success) throw UNAUTHENTICATED();
  const verified = await ctx.tokens.verify(parsed.data.token);

  if (role === 'teacher') {
    if (verified.kind !== 'teacher') {
      throw new AppError('FORBIDDEN', 'This credential cannot control a game');
    }
    if (!parsed.data.sessionId) throw new AppError('INVALID_PAYLOAD', 'sessionId is required');
    const teacher = await ctx.store.teachers.findById(verified.teacherId);
    if (!teacher?.isActive) throw UNAUTHENTICATED();
    // Missing and foreign sessions are indistinguishable on purpose (no probing of other teachers' ids).
    const engine = await ctx.sessions.getOwned(parsed.data.sessionId, verified.teacherId);
    return {
      sessionId: engine.sessionId,
      actorId: verified.teacherId,
      expiresAtMs: verified.expiresAt.getTime(),
    };
  }

  if (verified.kind !== 'device' || verified.role !== role) {
    throw new AppError('FORBIDDEN', `This credential cannot be used as a ${role}`);
  }
  const engine = await ctx.sessions.get(verified.sessionId);
  if (!engine) throw new AppError('NOT_FOUND', 'Session not found');
  if (verified.epoch < engine.state.deviceEpoch) {
    throw new AppError(
      'DEVICE_REVOKED',
      'This device was disconnected by the teacher — pair it again',
    );
  }
  if (engine.state.status === 'aborted') {
    throw new AppError('SESSION_CLOSED', 'The teacher ended this session');
  }
  return {
    sessionId: engine.sessionId,
    actorId: verified.deviceId,
    expiresAtMs: verified.expiresAt.getTime(),
  };
}

/** Error object understood by Socket.IO: `err.message` is the error code, `err.data` carries the details. */
export interface ConnectError extends Error {
  data: { code: string; message: string };
}

export function toConnectError(error: unknown, logger: Logger): ConnectError {
  const app = isAppError(error)
    ? error
    : new AppError('INTERNAL', 'The server could not complete the connection');
  if (!isAppError(error)) logger.error({ err: error }, 'socket handshake failed unexpectedly');
  const connectError = new Error(app.code) as ConnectError;
  connectError.data = { code: app.code, message: app.message };
  return connectError;
}
