import {
  DEFAULT_GAME_ID,
  apiErrorBodySchema,
  loginResponseSchema,
  pairingResponseSchema,
  redeemResponseSchema,
  sessionSummarySchema,
  teacherAccountSchema,
  type CreateTeacherRequest,
  type DeviceRole,
  type ErrorCode,
  type GameId,
  type HealthResponse,
  type LoginRequest,
  type LoginResponse,
  type PairingResponse,
  type RedeemResponse,
  type SessionSummary,
  type TeacherAccount,
} from '@reindeer/shared';
import { z } from 'zod';

/** Errors the HTTP client can raise: every server `ErrorCode`, plus transport-level failures. */
export type ApiFailureCode = ErrorCode | 'NETWORK' | 'TIMEOUT' | 'BAD_RESPONSE';

export class ApiClientError extends Error {
  readonly code: ApiFailureCode;
  readonly status: number | null;

  constructor(code: ApiFailureCode, message: string, status: number | null = null) {
    super(message);
    this.name = 'ApiClientError';
    this.code = code;
    this.status = status;
  }
}

export function isApiClientError(error: unknown): error is ApiClientError {
  return error instanceof ApiClientError;
}

/** Errors after which the teacher has to sign in again. */
export function isSignedOutError(error: unknown): boolean {
  return (
    isApiClientError(error) && (error.code === 'UNAUTHENTICATED' || error.code === 'TOKEN_EXPIRED')
  );
}

const healthSchema = z.object({
  status: z.literal('ok'),
  uptimeSec: z.number(),
  protocol: z.number(),
  version: z.string(),
});

const sessionListSchema = z.object({ sessions: z.array(sessionSummarySchema) });
const sessionOneSchema = z.object({ session: sessionSummarySchema });
const revokeSchema = z.object({ deviceEpoch: z.number().int().min(0) });
const teacherListSchema = z.object({ teachers: z.array(teacherAccountSchema) });
const teacherOneSchema = z.object({ teacher: teacherAccountSchema });
/** `204 No Content`: the body is empty. */
const emptySchema = z.null();

export interface ApiClient {
  health(): Promise<HealthResponse>;
  login(request: LoginRequest): Promise<LoginResponse>;
  listSessions(token: string): Promise<SessionSummary[]>;
  /**
   * Creates a game of `game` (game 1, Christmas, when left out). Game 1 is asked for without naming it, so a game server
   * older than game 2 still accepts the request.
   */
  createSession(token: string, title: string, game?: GameId): Promise<SessionSummary>;
  /** Deletes an ended game (finished or ended early) with everything stored about it. */
  deleteSession(token: string, sessionId: string): Promise<void>;
  issuePairingCode(token: string, sessionId: string, role: DeviceRole): Promise<PairingResponse>;
  revokeDevices(token: string, sessionId: string): Promise<{ deviceEpoch: number }>;
  redeemPairingCode(code: string): Promise<RedeemResponse>;
  /** Admin only: every teacher account, oldest first. */
  listTeachers(token: string): Promise<TeacherAccount[]>;
  /** Admin only: the server hashes the password. */
  createTeacher(token: string, request: CreateTeacherRequest): Promise<TeacherAccount>;
  /** Admin only. */
  setTeacherPassword(token: string, teacherId: string, password: string): Promise<void>;
  /** Admin only: turns the account's sign-in off or on. */
  setTeacherActive(token: string, teacherId: string, active: boolean): Promise<TeacherAccount>;
}

export interface ApiClientOptions {
  baseUrl: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 10_000;

function codeForStatus(status: number): ApiFailureCode {
  if (status === 429) return 'RATE_LIMITED';
  if (status >= 500) return 'INTERNAL';
  if (status === 401) return 'UNAUTHENTICATED';
  if (status === 403) return 'FORBIDDEN';
  if (status === 404) return 'NOT_FOUND';
  return 'BAD_RESPONSE';
}

export function createApiClient(options: ApiClientOptions): ApiClient {
  const baseUrl = options.baseUrl.replace(/\/+$/, '');
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const fetchImpl = options.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args));

  async function request<T>(spec: {
    method: 'GET' | 'POST' | 'DELETE';
    path: string;
    schema: z.ZodType<T>;
    token?: string;
    body?: unknown;
  }): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const headers: Record<string, string> = { accept: 'application/json' };
    if (spec.body !== undefined) headers['content-type'] = 'application/json';
    if (spec.token) headers.authorization = `Bearer ${spec.token}`;

    try {
      let response: Response;
      let text: string;
      try {
        response = await fetchImpl(`${baseUrl}/api${spec.path}`, {
          method: spec.method,
          headers,
          body: spec.body === undefined ? undefined : JSON.stringify(spec.body),
          signal: controller.signal,
          credentials: 'omit',
          cache: 'no-store',
        });
        text = await response.text();
      } catch {
        if (controller.signal.aborted) {
          throw new ApiClientError('TIMEOUT', 'The server took too long to answer');
        }
        throw new ApiClientError('NETWORK', 'Cannot reach the game server');
      }

      let json: unknown;
      try {
        json = text.length > 0 ? JSON.parse(text) : null;
      } catch {
        json = undefined;
      }

      if (!response.ok) {
        const parsed = apiErrorBodySchema.safeParse(json);
        if (parsed.success) {
          throw new ApiClientError(
            parsed.data.error.code,
            parsed.data.error.message,
            response.status,
          );
        }
        throw new ApiClientError(
          codeForStatus(response.status),
          `Unexpected response (${response.status})`,
          response.status,
        );
      }

      const parsed = spec.schema.safeParse(json);
      if (!parsed.success) {
        throw new ApiClientError('BAD_RESPONSE', 'The server sent an unexpected answer');
      }
      return parsed.data;
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    health: () => request({ method: 'GET', path: '/health', schema: healthSchema }),
    login: (body) =>
      request({ method: 'POST', path: '/auth/login', body, schema: loginResponseSchema }),
    listSessions: async (token) =>
      (await request({ method: 'GET', path: '/sessions', token, schema: sessionListSchema }))
        .sessions,
    createSession: async (token, title, game = DEFAULT_GAME_ID) =>
      (
        await request({
          method: 'POST',
          path: '/sessions',
          token,
          body: game === DEFAULT_GAME_ID ? { title } : { title, game },
          schema: sessionOneSchema,
        })
      ).session,
    deleteSession: async (token, sessionId) => {
      await request({
        method: 'DELETE',
        path: `/sessions/${encodeURIComponent(sessionId)}`,
        token,
        schema: emptySchema,
      });
    },
    issuePairingCode: (token, sessionId, role) =>
      request({
        method: 'POST',
        path: `/sessions/${encodeURIComponent(sessionId)}/pairing`,
        token,
        body: { role },
        schema: pairingResponseSchema,
      }),
    revokeDevices: (token, sessionId) =>
      request({
        method: 'POST',
        path: `/sessions/${encodeURIComponent(sessionId)}/devices/revoke`,
        token,
        schema: revokeSchema,
      }),
    redeemPairingCode: (code) =>
      request({
        method: 'POST',
        path: '/pair/redeem',
        body: { code },
        schema: redeemResponseSchema,
      }),
    listTeachers: async (token) =>
      (await request({ method: 'GET', path: '/teachers', token, schema: teacherListSchema }))
        .teachers,
    createTeacher: async (token, body) =>
      (await request({ method: 'POST', path: '/teachers', token, body, schema: teacherOneSchema }))
        .teacher,
    setTeacherPassword: async (token, teacherId, password) => {
      await request({
        method: 'POST',
        path: `/teachers/${encodeURIComponent(teacherId)}/password`,
        token,
        body: { password },
        schema: emptySchema,
      });
    },
    setTeacherActive: async (token, teacherId, active) =>
      (
        await request({
          method: 'POST',
          path: `/teachers/${encodeURIComponent(teacherId)}/active`,
          token,
          body: { active },
          schema: teacherOneSchema,
        })
      ).teacher,
  };
}
