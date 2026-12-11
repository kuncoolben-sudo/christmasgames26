import type { DisplayQuestionView, PublicQuestion } from '@reindeer/shared';

/** What every stage needs: its own kind of question, and the whole view (answer ticks, the reveal). */
export interface StageProps<Activity extends PublicQuestion['activity']> {
  content: Extract<PublicQuestion, { activity: Activity }>;
  question: DisplayQuestionView;
}
