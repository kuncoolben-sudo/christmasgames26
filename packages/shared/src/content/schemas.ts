import { z } from 'zod';
import { GAME_QUESTION_COUNTS, OPTION_KEYS, TEAM_COUNT, type GameId } from '../constants';

/**
 * Schemas for the authoring files in /content. The server validates them at start-up and refuses to run with
 * invalid content. See docs/GDD.md §11 for the authoring rules these enforce.
 */

export const CONTENT_SCHEMA_VERSION = 1;

const optionKey = z.enum(OPTION_KEYS);
/** `sample` = pipeline-validation content that a teacher has not signed off yet. */
export const contentStatusSchema = z.enum(['sample', 'approved']);
export type ContentStatus = z.infer<typeof contentStatusSchema>;

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/);

/** Exactly four options, keyed A, B, C, D in that order. */
function fourOptions<T extends z.ZodType<{ key: string }>>(
  option: T,
  label: (o: z.infer<T>) => string,
) {
  return z
    .array(option)
    .length(OPTION_KEYS.length)
    .superRefine((options, ctx) => {
      options.forEach((o, i) => {
        if (o.key !== OPTION_KEYS[i]) {
          ctx.addIssue({
            code: 'custom',
            message: `option ${i + 1} must have key "${OPTION_KEYS[i]}" (got "${o.key}")`,
            path: [i, 'key'],
          });
        }
      });
      const seen = new Set<string>();
      options.forEach((o, i) => {
        const normalised = label(o).trim().toLowerCase();
        if (seen.has(normalised)) {
          ctx.addIssue({ code: 'custom', message: `duplicate option "${label(o)}"`, path: [i] });
        }
        seen.add(normalised);
      });
    });
}

const questionId = (prefix: string) => z.string().regex(new RegExp(`^${prefix}-\\d{2}$`));

// ───────────────────────── Activity 1 — Christmas Emoji Challenge ─────────────────────────

export const emojiOptionSchema = z.strictObject({
  key: optionKey,
  text: z.string().trim().min(1).max(40),
  /** Optional audio clip key for the pronunciation; defaults to a slug of `text` (Phase 5). */
  audio: z
    .string()
    .regex(/^[a-z0-9-]+$/)
    .optional(),
});

export const emojiQuestionSchema = z.strictObject({
  id: questionId('emoji'),
  activity: z.literal('emoji_challenge'),
  prompt: z.strictObject({
    emoji: z
      .string()
      .min(1)
      .max(16)
      .regex(/\p{Extended_Pictographic}/u, 'prompt must contain an emoji'),
    hintTh: z.string().trim().min(1).max(60).optional(),
  }),
  options: fourOptions(emojiOptionSchema, (o) => o.text),
  correct: optionKey,
});
export type EmojiQuestion = z.infer<typeof emojiQuestionSchema>;

// ───────────────────────── Activity 2 — Santa's Picture Quiz (Thai) ─────────────────────────

export const pictureOptionSchema = z.strictObject({
  key: optionKey,
  /** Path below `apps/web/public/images/`. The assets themselves arrive with Phase 5/content delivery. */
  image: z.string().regex(/^[a-z0-9][a-z0-9/_-]*\.(webp|png|jpg)$/),
  altTh: z.string().trim().min(1).max(60),
});

export const pictureQuestionSchema = z.strictObject({
  id: questionId('picture'),
  activity: z.literal('picture_quiz'),
  prompt: z.strictObject({ textTh: z.string().trim().min(1).max(90) }),
  options: fourOptions(pictureOptionSchema, (o) => o.image),
  correct: optionKey,
});
export type PictureQuestion = z.infer<typeof pictureQuestionSchema>;

// ───────────────────────── Activity 3 — Battle of Christmas ─────────────────────────

export const bossOptionSchema = z.strictObject({
  key: optionKey,
  text: z.string().trim().min(1).max(40),
  textTh: z.string().trim().min(1).max(60).optional(),
});

export const bossQuestionSchema = z.strictObject({
  id: questionId('boss'),
  activity: z.literal('boss_battle'),
  prompt: z.strictObject({
    text: z.string().trim().min(1).max(100),
    textTh: z.string().trim().min(1).max(100).optional(),
  }),
  options: fourOptions(bossOptionSchema, (o) => o.text),
  correct: optionKey,
});
export type BossQuestion = z.infer<typeof bossQuestionSchema>;

export const questionSchema = z.discriminatedUnion('activity', [
  emojiQuestionSchema,
  pictureQuestionSchema,
  bossQuestionSchema,
]);
export type Question = z.infer<typeof questionSchema>;

/**
 * A question exactly as clients may see it before the reveal: the same strict shapes with the answer key removed.
 * The views carry this schema, so a client validates what it received with the definition the server built it from.
 */
export const publicQuestionSchema = z.discriminatedUnion('activity', [
  emojiQuestionSchema.omit({ correct: true }),
  pictureQuestionSchema.omit({ correct: true }),
  bossQuestionSchema.omit({ correct: true }),
]);
export type PublicQuestion = z.infer<typeof publicQuestionSchema>;

// ───────────────────────── Files ─────────────────────────

function sequentialIds(prefix: string) {
  return (questions: { id: string }[], ctx: z.RefinementCtx) => {
    questions.forEach((q, i) => {
      const expected = `${prefix}-${String(i + 1).padStart(2, '0')}`;
      if (q.id !== expected) {
        ctx.addIssue({
          code: 'custom',
          message: `question ${i + 1} must have id "${expected}" (got "${q.id}")`,
          path: [i, 'id'],
        });
      }
    });
  };
}

const fileBase = {
  schemaVersion: z.literal(CONTENT_SCHEMA_VERSION),
  status: contentStatusSchema,
};

/** The three question files of `game`: each must hold exactly that game's number of questions, numbered from 01. */
export function activityFileSchemas(game: GameId) {
  const counts = GAME_QUESTION_COUNTS[game];
  return {
    emoji: z.strictObject({
      ...fileBase,
      activity: z.literal('emoji_challenge'),
      questions: z
        .array(emojiQuestionSchema)
        .length(counts.emoji_challenge)
        .superRefine(sequentialIds('emoji')),
    }),
    picture: z.strictObject({
      ...fileBase,
      activity: z.literal('picture_quiz'),
      questions: z
        .array(pictureQuestionSchema)
        .length(counts.picture_quiz)
        .superRefine(sequentialIds('picture')),
    }),
    boss: z.strictObject({
      ...fileBase,
      activity: z.literal('boss_battle'),
      questions: z
        .array(bossQuestionSchema)
        .length(counts.boss_battle)
        .superRefine(sequentialIds('boss')),
    }),
  };
}

const christmasFiles = activityFileSchemas('christmas');
/** The question files of game 1 (the Christmas game). */
export const emojiFileSchema = christmasFiles.emoji;
export const pictureFileSchema = christmasFiles.picture;
export const bossFileSchema = christmasFiles.boss;

// ───────────────────────── Teams ─────────────────────────

export const teamTemplateSchema = z.strictObject({
  teamNo: z.number().int().min(1).max(TEAM_COUNT),
  name: z.string().trim().min(1).max(24),
  color: hexColor,
  emoji: z.string().min(1).max(16),
  /** QR card identity: `T` + zero-padded team number. */
  cardCode: z.string().regex(/^T(0[1-9]|10)$/),
});
export type TeamTemplate = z.infer<typeof teamTemplateSchema>;

export const teamsFileSchema = z
  .strictObject({
    schemaVersion: z.literal(CONTENT_SCHEMA_VERSION),
    teams: z.array(teamTemplateSchema).length(TEAM_COUNT),
  })
  .superRefine((file, ctx) => {
    const unique = <K extends keyof TeamTemplate>(field: K) => {
      const seen = new Set<unknown>();
      file.teams.forEach((t, i) => {
        const value = typeof t[field] === 'string' ? (t[field] as string).toLowerCase() : t[field];
        if (seen.has(value)) {
          ctx.addIssue({
            code: 'custom',
            message: `duplicate ${field}`,
            path: ['teams', i, field],
          });
        }
        seen.add(value);
      });
    };
    unique('teamNo');
    unique('name');
    unique('color');
    unique('emoji');
    unique('cardCode');
    file.teams.forEach((t, i) => {
      const expected = `T${String(t.teamNo).padStart(2, '0')}`;
      if (t.cardCode !== expected) {
        ctx.addIssue({
          code: 'custom',
          message: `cardCode must be "${expected}" for team ${t.teamNo}`,
          path: ['teams', i, 'cardCode'],
        });
      }
    });
  });
export type TeamsFile = z.infer<typeof teamsFileSchema>;
