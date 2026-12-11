import { t } from '../../../i18n';
import { OptionGrid } from './OptionGrid';
import { OptionTile } from './OptionTile';
import type { StageProps } from './stage-props';
import { StageFooter } from './StageFooter';
import { tileStateOf } from './tile-style';

/** Battle of Christmas: the Grinch's question in English with the Thai under it, and four answers in words. */
export function BossStage({ content, question }: StageProps<'boss_battle'>) {
  const correct = question.reveal?.correct ?? null;
  const { text, textTh } = content.prompt;
  return (
    <>
      <div className="flex-none text-center">
        <p
          data-testid="question-prompt"
          className="font-display text-hud-xl font-bold text-balance text-white"
        >
          {text}
        </p>
        {textTh ? (
          <p lang="th" data-testid="question-prompt-th" className="text-hud-md text-gold-400">
            {textTh}
          </p>
        ) : null}
      </div>
      <OptionGrid>
        {content.options.map((option) => (
          <OptionTile
            key={option.key}
            letter={option.key}
            label={t('display.question.option', { letter: option.key, text: option.text })}
            state={tileStateOf(option.key, correct)}
          >
            <span className="font-display text-hud-lg font-bold text-balance">{option.text}</span>
            {option.textTh ? (
              <span lang="th" className="text-hud-sm">
                {option.textTh}
              </span>
            ) : null}
          </OptionTile>
        ))}
      </OptionGrid>
      <StageFooter question={question} />
    </>
  );
}
