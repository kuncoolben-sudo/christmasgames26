import { z } from 'zod';
import { DEFAULT_GAME_ID, DEVICE_ROLES, GAME_IDS, SESSION_TITLE_MAX_LENGTH } from '../constants';
import { ERROR_CODES } from '../errors';
import { PHASES, SESSION_STATUSES } from '../domain/phase';

/** HTTP payloads (docs/REALTIME_PROTOCOL.md §2). */

export const loginRequestSchema = z.strictObject({
  username: z.string().trim().min(1).max(64),
  password: z.string().min(1).max(256),
});
export type LoginRequest = z.infer<typeof loginRequestSchema>;

export const teacherProfileSchema = z.object({
  id: z.string(),
  username: z.string(),
  displayName: z.string(),
  /**
   * May manage teacher accounts (`/teacher/accounts`). Optional on the wire: a server from before accounts were
   * managed on the web, or a sign-in saved by an older page, simply has no admin.
   */
  isAdmin: z.boolean().optional(),
});
export type TeacherProfile = z.infer<typeof teacherProfileSchema>;

export const loginResponseSchema = z.object({
  token: z.string(),
  expiresAt: z.string(),
  teacher: teacherProfileSchema,
});
export type LoginResponse = z.infer<typeof loginResponseSchema>;

export const sessionSummarySchema = z.object({
  id: z.string(),
  title: z.string(),
  /** Which game the session plays. A server older than game 2 sends none: game 1. */
  game: z.enum(GAME_IDS).default(DEFAULT_GAME_ID),
  status: z.enum(SESSION_STATUSES),
  phase: z.enum(PHASES),
  paused: z.boolean(),
  version: z.number().int().min(0),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type SessionSummary = z.infer<typeof sessionSummarySchema>;

export const createSessionRequestSchema = z.strictObject({
  title: z.string().trim().min(1).max(SESSION_TITLE_MAX_LENGTH),
  /** The game to play; game 1 (Christmas) when the request does not say. */
  game: z.enum(GAME_IDS).default(DEFAULT_GAME_ID),
});
/** What a client sends: `game` may be left out (a client older than game 2 never sends it). */
export type CreateSessionRequest = z.input<typeof createSessionRequestSchema>;

export const pairingRequestSchema = z.strictObject({ role: z.enum(DEVICE_ROLES) });
export type PairingRequest = z.infer<typeof pairingRequestSchema>;

export const pairingResponseSchema = z.object({
  code: z.string(),
  role: z.enum(DEVICE_ROLES),
  expiresAt: z.string(),
});
export type PairingResponse = z.infer<typeof pairingResponseSchema>;

/** Codes are 6 symbols from an alphabet without 0/O/1/I; input is case-insensitive. */
export const redeemRequestSchema = z.strictObject({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-HJ-NP-Z2-9]{6}$/, 'Pairing codes have 6 letters/digits'),
});
export type RedeemRequest = z.infer<typeof redeemRequestSchema>;

export const redeemResponseSchema = z.object({
  token: z.string(),
  role: z.enum(DEVICE_ROLES),
  sessionId: z.string(),
  expiresAt: z.string(),
});
export type RedeemResponse = z.infer<typeof redeemResponseSchema>;

/** Teacher accounts, managed by an admin teacher on the web (docs/SECURITY.md §2). */
export const TEACHER_USERNAME_PATTERN = /^[a-z0-9._-]{3,40}$/;
export const TEACHER_DISPLAY_NAME_MAX_LENGTH = 80;
export const TEACHER_PASSWORD_MIN_LENGTH = 10; // the same rule as `npm run teacher:hash`
export const TEACHER_PASSWORD_MAX_LENGTH = 256;

const teacherPasswordSchema = z
  .string()
  .min(TEACHER_PASSWORD_MIN_LENGTH)
  .max(TEACHER_PASSWORD_MAX_LENGTH);

export const teacherAccountSchema = z.object({
  id: z.string(),
  username: z.string(),
  displayName: z.string(),
  isAdmin: z.boolean(),
  isActive: z.boolean(),
  createdAt: z.string(),
  lastLoginAt: z.string().nullable(),
});
export type TeacherAccount = z.infer<typeof teacherAccountSchema>;

export const createTeacherRequestSchema = z.strictObject({
  /** Lower-cased by the schema; letters, digits, `.`, `_` and `-`, 3 to 40 of them. */
  username: z.string().trim().toLowerCase().regex(TEACHER_USERNAME_PATTERN),
  displayName: z.string().trim().min(1).max(TEACHER_DISPLAY_NAME_MAX_LENGTH),
  password: teacherPasswordSchema,
});
export type CreateTeacherRequest = z.infer<typeof createTeacherRequestSchema>;

export const setTeacherPasswordRequestSchema = z.strictObject({ password: teacherPasswordSchema });
export type SetTeacherPasswordRequest = z.infer<typeof setTeacherPasswordRequestSchema>;

export const setTeacherActiveRequestSchema = z.strictObject({ active: z.boolean() });
export type SetTeacherActiveRequest = z.infer<typeof setTeacherActiveRequestSchema>;

export const apiErrorBodySchema = z.object({
  error: z.object({ code: z.enum(ERROR_CODES), message: z.string() }),
});
export type ApiErrorBody = z.infer<typeof apiErrorBodySchema>;

export interface HealthResponse {
  status: 'ok';
  uptimeSec: number;
  protocol: number;
  version: string;
}
