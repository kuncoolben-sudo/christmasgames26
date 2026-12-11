import type { DisplayQuestionView } from '@reindeer/shared';
import { t } from '../../../i18n';
import { BossStage } from './BossStage';
import { EmojiStage } from './EmojiStage';
import { PictureStage } from './PictureStage';

/**
 * The question on the projector, in place of the 3D scene while a question is on the screen. Each activity has its
 * own layout; what they share (the tiles, the progress line, the reveal) lives in the files next to this one.
 * Everything here comes from the server's view: the question is data, never written into a component.
 */
export function QuestionStage({ question }: { question: DisplayQuestionView }) {
  const { content } = question;
  return (
    <section
      aria-label={t('display.question.label')}
      data-testid="question-stage"
      data-activity={content.activity}
      data-revealed={question.reveal !== null}
      className="flex size-full min-h-0 flex-col gap-[1.2vw]"
    >
      {content.activity === 'emoji_challenge' ? (
        <EmojiStage key={content.id} content={content} question={question} />
      ) : content.activity === 'picture_quiz' ? (
        <PictureStage key={content.id} content={content} question={question} />
      ) : (
        <BossStage key={content.id} content={content} question={question} />
      )}
    </section>
  );
}
