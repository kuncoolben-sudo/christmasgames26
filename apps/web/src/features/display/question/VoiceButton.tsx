import { Button } from '../../../components/Button';
import { t } from '../../../i18n';
import type { QuestionVoice } from './use-question-voice';

/** "Hear the words", and the reason when nothing could be heard. */
export function VoiceButton({ voice }: { voice: QuestionVoice }) {
  return (
    <div className="flex items-center gap-[1vw]">
      {voice.problem ? (
        <p role="status" data-testid="voice-problem" className="text-hud-sm text-gold-400">
          {t(
            voice.problem === 'unsupported'
              ? 'display.question.hearUnavailable'
              : 'display.question.hearSoundOff',
          )}
        </p>
      ) : null}
      <Button variant="accent" size="lg" icon="speaker" onClick={voice.sayAll}>
        {t('display.question.hear')}
      </Button>
    </div>
  );
}
