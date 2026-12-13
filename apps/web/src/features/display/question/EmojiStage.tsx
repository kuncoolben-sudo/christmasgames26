import { t } from '../../../i18n';
import { OptionGrid } from './OptionGrid';
import { OptionTile } from './OptionTile';
import { SpeakerButton } from './SpeakerButton';
import type { StageProps } from './stage-props';
import { StageFooter } from './StageFooter';
import { tileStateOf } from './tile-style';
import { useQuestionVoice } from './use-question-voice';
import { VoiceButton } from './VoiceButton';

/** Christmas Emoji Challenge: a big emoji, four English words, and the words read aloud. */
export function EmojiStage({ content, question }: StageProps<'emoji_challenge'>) {
  const correct = question.reveal?.correct ?? null;
  const voice = useQuestionVoice(
    content.id,
    content.options.map((option) => option.text),
  );
  const { emoji, hintTh } = content.prompt;
  return (
    <>
      <div className="flex flex-none items-center justify-center gap-[2.4vw]">
        <p
          role="img"
          aria-label={`${t('display.question.emojiLabel')}: ${emoji}`}
          data-testid="question-emoji"
          className="font-display text-[min(9vw,15vh)] leading-none"
        >
          {emoji}
        </p>
        {hintTh ? (
          <p lang="th" data-testid="question-hint" className="text-hud-lg text-gold-400">
            {hintTh}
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
          </OptionTile>
        ))}
      </OptionGrid>
      <StageFooter question={question}>
        <VoiceButton voice={voice} />
      </StageFooter>
    </>
  );
}
