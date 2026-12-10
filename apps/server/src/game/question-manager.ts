import {
  ACTIVITY_IDS,
  QUESTIONS_PER_ACTIVITY,
  questionSchema,
  type ActivityId,
  type PublicQuestion,
  type Question,
} from '@reindeer/shared';
import type { QuestionRecord } from '../db/repositories/types';
import type { IdGenerator } from '../util/clock';

/**
 * Question Manager — holds the session's question set (server-side only).
 *
 * The answer key (`correct`) exists only inside this class and in the `correct_option` database column.
 * Everything that leaves the server goes through `toPublic`, which removes it. Answer checking is added in Phase 3.
 */
export class QuestionManager {
  private readonly byActivity: Record<ActivityId, Question[]>;

  constructor(questions: readonly Question[]) {
    const grouped: Record<ActivityId, Question[]> = {
      emoji_challenge: [],
      picture_quiz: [],
      boss_battle: [],
    };
    for (const q of questions) grouped[q.activity].push(q);
    for (const id of ACTIVITY_IDS) {
      if (grouped[id].length !== QUESTIONS_PER_ACTIVITY[id]) {
        throw new Error(
          `Activity ${id} needs exactly ${QUESTIONS_PER_ACTIVITY[id]} questions, got ${grouped[id].length}`,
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

  /** The only way a question may leave the server before its reveal: without the answer key. */
  static toPublic(question: Question): PublicQuestion {
    const { correct: _key, ...rest } = question;
    return rest as PublicQuestion;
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
  static fromRecords(records: readonly QuestionRecord[]): QuestionManager {
    const questions = records.map((r) =>
      questionSchema.parse({ ...(r.payload as object), correct: r.correctOption }),
    );
    return new QuestionManager(questions);
  }
}
