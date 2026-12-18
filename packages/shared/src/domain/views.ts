import { z } from 'zod';
import {
  ACTIVITY_IDS,
  ANSWER_SOURCES,
  DEFAULT_GAME_ID,
  GAME_IDS,
  OPTION_KEYS,
  RACE_LEG_COUNT,
  RACE_TRACK_LENGTH,
  TEAM_COUNT,
} from '../constants';
import { publicQuestionSchema } from '../content/schemas';
import {
  NEXT_STEP_KEYS,
  SCANNER_COMMAND_TYPES,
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
  /**
   * How many times the teacher has asked for the opening or the ending film to play again. The projector starts the film
   * over whenever this number changes. Absent in views from a server older than this field, which reads as 0.
   */
  storyReplays: nonNegativeInt.default(0),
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

/** A position on the race track, in track units (0 = the start line, `RACE_TRACK_LENGTH` = the Grinch's lair). */
const trackPosition = z.number().int().min(0).max(RACE_TRACK_LENGTH);

/** Display: one team's place in the race. */
export const raceStandingSchema = z.object({
  teamId: z.string().min(1),
  /**
   * Where this team's reindeer starts the run that is on the screen: the end of the previous leg. Equal to `to` when
   * no race screen is up, so a scene that always animates `from → to` simply stands still.
   */
  from: trackPosition,
  /** Where the team stands: the end of the last published leg. */
  to: trackPosition,
  /** 1 = best. Follows the PUBLISHED points; teams on the same points share a rank (1, 1, 3 …). */
  rank: z.number().int().min(1).max(TEAM_COUNT),
});
export type RaceStandingView = z.infer<typeof raceStandingSchema>;

/** Display: the team(s) that answered the most questions correctly in one activity. */
export const awardSchema = z.object({
  activity: z.enum(ACTIVITY_IDS),
  /** Everybody on the best score shares the award; in team-number order. */
  teamIds: z.array(z.string().min(1)).min(1).max(TEAM_COUNT),
  /**
   * How many questions the winners answered right. (Not called `correct`: the display's view must never contain that
   * word outside a revealed question — the server tests grep for it to catch a leaked answer key.)
   */
  rightAnswers: z.number().int().min(1),
});
export type AwardView = z.infer<typeof awardSchema>;

/**
 * Display: the race. Each team's position depends only on that team's own correct answers, and a leg of the race is
 * PUBLISHED only when its race screen opens (after the activity), never while the questions are still being answered.
 */
export const raceViewSchema = z.object({
  /** How many legs have been published: 0 before the first race screen, 3 from the boss result on. */
  legs: z.number().int().min(0).max(RACE_LEG_COUNT),
  /** The leg being run on the screen right now (1-based), or `null` when no race screen is up. */
  runningLeg: z.number().int().min(1).max(RACE_LEG_COUNT).nullable(),
  /** One entry per team, in team-number order. */
  standings: z.array(raceStandingSchema).length(TEAM_COUNT),
  /** One award for every published leg in which somebody answered correctly, in the order the activities are played. */
  awards: z.array(awardSchema).max(RACE_LEG_COUNT),
});
export type RaceView = z.infer<typeof raceViewSchema>;

const baseView = {
  sessionId: z.string().min(1),
  title: z.string(),
  /** Which game the session plays (its story, look and questions). A server older than game 2 sends none: game 1. */
  game: z.enum(GAME_IDS).default(DEFAULT_GAME_ID),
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
  /** The race: positions and ranks of the legs published so far. */
  race: raceViewSchema,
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
  /**
   * What the phone's Next step button does now (the dashboard's words), or null when there is no next step. The
   * defaults keep a newer phone working with a server that does not send these yet: it shows no controls.
   */
  nextStep: z.enum(NEXT_STEP_KEYS).nullable().default(null),
  /** The commands the phone may send right now (`scan:command`): a subset of the dashboard's `allowedCommands`. */
  controls: z.array(z.enum(SCANNER_COMMAND_TYPES)).default([]),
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
