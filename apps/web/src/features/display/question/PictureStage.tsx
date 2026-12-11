import { OptionGrid } from './OptionGrid';
import { PictureTile } from './PictureTile';
import type { StageProps } from './stage-props';
import { StageFooter } from './StageFooter';
import { tileStateOf } from './tile-style';

/** Santa's Picture Quiz: a Thai question and four pictures. */
export function PictureStage({ content, question }: StageProps<'picture_quiz'>) {
  const correct = question.reveal?.correct ?? null;
  return (
    <>
      <p
        lang="th"
        data-testid="question-prompt"
        className="flex-none text-center font-display text-hud-lg font-bold text-balance text-white"
      >
        {content.prompt.textTh}
      </p>
      <OptionGrid layout="row">
        {content.options.map((option) => (
          <PictureTile
            key={option.key}
            letter={option.key}
            image={option.image}
            altTh={option.altTh}
            state={tileStateOf(option.key, correct)}
          />
        ))}
      </OptionGrid>
      <StageFooter question={question} />
    </>
  );
}
