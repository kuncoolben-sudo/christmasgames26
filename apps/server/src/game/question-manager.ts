import {
  ACTIVITY_IDS,
  DEFAULT_GAME_ID,
  GAME_QUESTION_COUNTS,
  questionSchema,
  type ActivityId,
  type GameId,
  type OptionKey,
  type PublicQuestion,
  type Question,
} from '@reindeer/shared';
import type { QuestionRecord } from '../db/repositories/types';
import type { IdGenerator } from '../util/clock';

/**
 * Question Manager — holds the session's question set (server-side only).
 *
 * The answer key (`correct`) exists only inside this class and in the `correct_option` database column.
 * Everything that leaves the server before the reveal goes through `toPublic`, which removes it, and the server
 * judges every answer here (`isCorrect`) — the sender only ever says which letter it saw.
 */
export class QuestionManager {
  private readonly byActivity: Record<ActivityId, Question[]>;

  /** Each game has its own number of questions per activity (`GAME_QUESTION_COUNTS`); anything else is refused. */
  constructor(questions: readonly Question[], game: GameId = DEFAULT_GAME_ID) {
    const grouped: Record<ActivityId, Question[]> = {
      emoji_challenge: [],
      picture_quiz: [],
      boss_battle: [],
    };
    for (const q of questions) grouped[q.activity].push(q);
    const counts = GAME_QUESTION_COUNTS[game];
    for (const id of ACTIVITY_IDS) {
      if (grouped[id].length !== counts[id]) {
        throw new Error(
          `Activity ${id} of game ${game} needs exactly ${counts[id]} questions, got ${grouped[id].length}`,
        );
      }
    }
    this.byActivity = grouped;
  }

  counts(): Record<ActivityId, number> {
    return {
      emoji_challenge: this.byActivity.emoji_challenge.length,
      picture_quiz: this.byActivity.picture_quiz.length,
      boss_battle: this.byActivity.boss_battle.length,
    };
  }

  /** 0-based index within the activity. */
  get(activity: ActivityId, index: number): Question | undefined {
    return this.byActivity[activity][index];
  }

  /** Is `option` the right answer to question `index` of `activity`? `false` for a question that does not exist. */
  isCorrect(activity: ActivityId, index: number, option: OptionKey): boolean {
    return this.get(activity, index)?.correct === option;
  }

  /**
   * The only way a question may leave the server before its reveal: without the answer key.
   *
   * Built field by field instead of "everything except the key", so a field added to the content schema later
   * (an explanation, a hint…) stays on the server until it is added here on purpose.
   */
  static toPublic(question: Question): PublicQuestion {
    switch (question.activity) {
      case 'emoji_challenge':
        return {
          id: question.id,
          activity: question.activity,
          prompt: {
            emoji: question.prompt.emoji,
            ...(question.prompt.hintTh === undefined ? {} : { hintTh: question.prompt.hintTh }),
          },
          options: question.options.map((o) => ({
            key: o.key,
            text: o.text,
            ...(o.audio === undefined ? {} : { audio: o.audio }),
          })),
        };
      case 'picture_quiz':
        return {
          id: question.id,
          activity: question.activity,
          prompt: { textTh: question.prompt.textTh },
          options: question.options.map((o) => ({
            key: o.key,
            image: o.image,
            altTh: o.altTh,
          })),
        };
      case 'boss_battle':
        return {
          id: question.id,
          activity: question.activity,
          prompt: {
            text: question.prompt.text,
            ...(question.prompt.textTh === undefined ? {} : { textTh: question.prompt.textTh }),
          },
          options: question.options.map((o) => ({
            key: o.key,
            text: o.text,
            ...(o.textTh === undefined ? {} : { textTh: o.textTh }),
          })),
        };
    }
  }

  /** Rows for the per-session snapshot (`session_questions`): public payload + key in a separate field. */
  toRecords(ids: IdGenerator): QuestionRecord[] {
    return ACTIVITY_IDS.flatMap((activity) =>
      this.byActivity[activity].map((q, index) => ({
        id: ids.uuid(),
        activity,
        position: index + 1,
        questionKey: q.id,
        payload: QuestionManager.toPublic(q),
        correctOption: q.correct,
      })),
    );
  }

  /** Rebuilds (and re-validates) the question set from a stored session snapshot. */
  static fromRecords(records: readonly QuestionRecord[], game: GameId): QuestionManager {
    const questions = records.map((r) =>
      questionSchema.parse({ ...(r.payload as object), correct: r.correctOption }),
    );
    return new QuestionManager(questions, game);
  }
}
