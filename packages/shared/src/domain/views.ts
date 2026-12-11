import { z } from 'zod';
import { ACTIVITY_IDS, ANSWER_SOURCES, OPTION_KEYS, TEAM_COUNT } from '../constants';
import { publicQuestionSchema } from '../content/schemas';
import {
  NEXT_STEP_KEYS,
  PHASES,
  QUESTION_STATUSES,
  SESSION_STATUSES,
  TEACHER_COMMAND_TYPES,
} from './phase';

/**
 * Role-specific projections of the game state — the ONLY shapes that ever leave the server.
 *
 * Who may see what (docs/REALTIME_PROTOCOL.md §4):
 *  - the teacher's view carries the answer key and what each team answered — it is the teacher's private panel;
 *  - the display carries the question WITHOUT the key and only "who has answered" until the reveal, then the key and
 *    each team's result — never before, because the projector is looking at the pupils;
 *  - the scanner carries no question content at all, only who has answered.
 * Scores and boss HP on the display are the PUBLISHED ones: answers of a question that has not been revealed yet
 * are not counted in them.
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

const optionKeySchema = z.enum(OPTION_KEYS);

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

/** Teacher: what one team answered on the current question (all `null` while it has not answered). */
export const teacherAnswerSchema = z.object({
  teamId: z.string().min(1),
  option: optionKeySchema.nullable(),
  /** Whether that answer is right (the teacher knows the key). */
  correct: z.boolean().nullable(),
  source: z.enum(ANSWER_SOURCES).nullable(),
  /** The teacher reopened this team's answer: it may answer once more, even after the question closed. */
  reopened: z.boolean(),
});
export type TeacherAnswerView = z.infer<typeof teacherAnswerSchema>;

/** Teacher: the current question, its key and the ten teams' answers (in team-number order). */
export const teacherQuestionSchema = z.object({
  content: publicQuestionSchema,
  correct: optionKeySchema,
  answers: z.array(teacherAnswerSchema).length(TEAM_COUNT),
});
export type TeacherQuestionView = z.infer<typeof teacherQuestionSchema>;

export const ANSWER_OUTCOMES = ['correct', 'wrong', 'none'] as const;
export type AnswerOutcome = (typeof ANSWER_OUTCOMES)[number];

/** Display: one team's result, shown only at the reveal. */
export const revealResultSchema = z.object({
  teamId: z.string().min(1),
  option: optionKeySchema.nullable(),
  outcome: z.enum(ANSWER_OUTCOMES),
  points: nonNegativeInt,
});
export type RevealResultView = z.infer<typeof revealResultSchema>;

/** Display: the current question. `reveal` is `null` until the question has been revealed. */
export const displayQuestionSchema = z.object({
  content: publicQuestionSchema,
  /** Teams that have answered — a tick each, with no hint whether the answer was right. */
  answeredTeamIds: z.array(z.string()),
  reveal: z
    .object({
      correct: optionKeySchema,
      results: z.array(revealResultSchema).length(TEAM_COUNT),
    })
    .nullable(),
});
export type DisplayQuestionView = z.infer<typeof displayQuestionSchema>;

const baseView = {
  sessionId: z.string().min(1),
  title: z.string(),
  version: nonNegativeInt,
  flow: flowViewSchema,
};

export const displayViewSchema = z.object({
  role: z.literal('display'),
  ...baseView,
  /** Published scores: a question's answers count here only once it has been revealed. */
  teams: z.array(scoredTeamSchema).length(TEAM_COUNT),
  /** Published boss HP (same rule). */
  boss: bossViewSchema,
  activeQuestion: displayQuestionSchema.nullable(),
});
export type DisplayView = z.infer<typeof displayViewSchema>;

export const scannerViewSchema = z.object({
  role: z.literal('scanner'),
  ...baseView,
  teams: z.array(publicTeamSchema).length(TEAM_COUNT),
  /** True only while a question is open and the game is not paused. */
  acceptingAnswers: z.boolean(),
  /** Teams with an answer on the current question (a tick on their tile). */
  answeredTeamIds: z.array(z.string()),
  /** Teams the teacher reopened: each may send one more answer even though answers are closed. */
  reopenedTeamIds: z.array(z.string()),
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
  activeQuestion: teacherQuestionSchema.nullable(),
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
