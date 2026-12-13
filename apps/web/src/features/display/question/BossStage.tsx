import { t } from '../../../i18n';
import { OptionGrid } from './OptionGrid';
import { OptionTile } from './OptionTile';
import type { StageProps } from './stage-props';
import { SpeakerButton } from './SpeakerButton';
import { StageFooter } from './StageFooter';
import { tileStateOf } from './tile-style';
import { useQuestionVoice } from './use-question-voice';
import { VoiceButton } from './VoiceButton';
import { cx } from '../../../lib/cx';

/**
 * Battle of Christmas: the Grinch's question in English with the Thai under it, and four answers in words. The question and
 * the four answers are read aloud, one after the other; whatever is being read pops up.
 */
export function BossStage({ content, question }: StageProps<'boss_battle'>) {
  const correct = question.reveal?.correct ?? null;
  const { text, textTh } = content.prompt;
  const voice = useQuestionVoice(content.id, [
    text,
    ...content.options.map((option) => option.text),
  ]);
  return (
    <>
      <div className="flex-none text-center">
        <p
          data-testid="question-prompt"
          data-speaking={voice.speaking === text ? 'true' : undefined}
          className={cx(
            'font-display text-hud-xl font-bold text-balance text-white transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)]',
            voice.speaking === text && 'scale-[1.04] text-gold-400 motion-reduce:scale-100',
          )}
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
            speaking={voice.speaking === option.text}
            aside={
              <SpeakerButton
                label={t('display.question.hearOne', { text: option.text })}
                onPress={() => voice.say([option.text])}
              />
            }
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
      <StageFooter question={question}>
        <VoiceButton voice={voice} />
      </StageFooter>
    </>
  );
}
