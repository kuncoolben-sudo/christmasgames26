import { z } from 'zod';
import { ACTIVITY_IDS, TEAM_COUNT } from '../constants';
import {
  NEXT_STEP_KEYS,
  PHASES,
  QUESTION_STATUSES,
  SESSION_STATUSES,
  TEACHER_COMMAND_TYPES,
} from './phase';

/**
 * Role-specific projections of the game state — the ONLY shapes that ever leave the server.
 * Answer keys are deliberately absent from every view in Phase 1 (see docs/REALTIME_PROTOCOL.md §4).
 */

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const nonNegativeInt = z.number().int().min(0);

export const questionCursorSchema = z.object({
  activity: z.enum(ACTIVITY_IDS),
  /** 0-based position of the current question. */
  index: nonNegativeInt,
  total: z.number().int().min(1),
  status: z.enum(QUESTION_STATUSES),
});
export type QuestionCursorView = z.infer<typeof questionCursorSchema>;

export const flowViewSchema = z.object({
  phase: z.enum(PHASES),
  paused: z.boolean(),
  status: z.enum(SESSION_STATUSES),
  question: questionCursorSchema.nullable(),
});
export type FlowView = z.infer<typeof flowViewSchema>;

export const publicTeamSchema = z.object({
  id: z.string().min(1),
  teamNo: z.number().int().min(1).max(TEAM_COUNT),
  name: z.string(),
  color: hexColor,
  emoji: z.string(),
});
export type PublicTeamView = z.infer<typeof publicTeamSchema>;

export const scoredTeamSchema = publicTeamSchema.extend({ score: nonNegativeInt });
export type ScoredTeamView = z.infer<typeof scoredTeamSchema>;

export const teacherTeamSchema = scoredTeamSchema.extend({
  cardCode: z.string(),
  correctCount: nonNegativeInt,
});
export type TeacherTeamView = z.infer<typeof teacherTeamSchema>;

export const bossViewSchema = z.object({
  hp: nonNegativeInt,
  maxHp: z.number().int().min(1),
});
export type BossView = z.infer<typeof bossViewSchema>;

export const auditEventViewSchema = z.object({
  id: nonNegativeInt,
  version: nonNegativeInt,
  at: z.string(),
  type: z.string(),
  actorRole: z.enum(['teacher', 'scanner', 'display', 'system']),
  data: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])),
});
export type AuditEventView = z.infer<typeof auditEventViewSchema>;

const baseView = {
  sessionId: z.string().min(1),
  title: z.string(),
  version: nonNegativeInt,
  flow: flowViewSchema,
};

export const displayViewSchema = z.object({
  role: z.literal('display'),
  ...baseView,
  teams: z.array(scoredTeamSchema).length(TEAM_COUNT),
  boss: bossViewSchema,
});
export type DisplayView = z.infer<typeof displayViewSchema>;

export const scannerViewSchema = z.object({
  role: z.literal('scanner'),
  ...baseView,
  teams: z.array(publicTeamSchema).length(TEAM_COUNT),
  /** True only while a question is open and the game is not paused. */
  acceptingAnswers: z.boolean(),
});
export type ScannerView = z.infer<typeof scannerViewSchema>;

export const teacherViewSchema = z.object({
  role: z.literal('teacher'),
  ...baseView,
  teams: z.array(teacherTeamSchema).length(TEAM_COUNT),
  boss: bossViewSchema,
  allowedCommands: z.array(z.enum(TEACHER_COMMAND_TYPES)),
  nextStep: z.enum(NEXT_STEP_KEYS).nullable(),
  persistence: z.enum(['ok', 'degraded']),
  deviceEpoch: nonNegativeInt,
  recentEvents: z.array(auditEventViewSchema),
});
export type TeacherView = z.infer<typeof teacherViewSchema>;

export type AnyView = TeacherView | DisplayView | ScannerView;

/** Live socket counts per role for one session. */
export const presenceSchema = z.object({
  display: nonNegativeInt,
  scanner: nonNegativeInt,
  teacher: nonNegativeInt,
});
export type Presence = z.infer<typeof presenceSchema>;

/** Envelope of every `state:sync` message. */
export const stateSyncSchema = <V extends z.ZodType>(view: V) =>
  z.object({
    protocol: z.number().int(),
    version: nonNegativeInt,
    serverTime: z.number().int(),
    view,
  });

export interface StateSyncPayload<V> {
  protocol: number;
  version: number;
  serverTime: number;
  view: V;
}
