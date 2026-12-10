import { z } from 'zod';
import { DEVICE_ROLES, SESSION_TITLE_MAX_LENGTH } from '../constants';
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
});
export type CreateSessionRequest = z.infer<typeof createSessionRequestSchema>;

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
