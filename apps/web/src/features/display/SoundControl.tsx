import { Button } from '../../components/Button';
import { audioManager } from '../audio/audio-manager';
import { useAudioState } from '../audio/use-audio';
import { t } from '../../i18n';

/**
 * Browsers keep a page silent until the user interacts with it, so the projector shows one obvious button first.
 * Clicking it unlocks audio and plays the test jingle (which also proves the classroom speakers work).
 */
export function SoundControl() {
  const audio = useAudioState();

  if (!audio.unlocked) {
    return (
      <Button
        variant="accent"
        size="lg"
        icon="speaker-off"
        onClick={() => {
          void audioManager.unlock().then((ok) => {
            if (ok) audioManager.playTestTone();
          });
        }}
      >
        {t('display.sound.enable')}
      </Button>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        variant="secondary"
        icon={audio.muted ? 'speaker-off' : 'speaker'}
        onClick={() => audioManager.setMuted(!audio.muted)}
        aria-pressed={audio.muted}
      >
        {audio.muted ? t('display.sound.unmute') : t('display.sound.mute')}
      </Button>
      <Button
        variant="secondary"
        icon="play"
        onClick={() => audioManager.playTestTone()}
        disabled={audio.muted}
      >
        {t('display.sound.test')}
      </Button>
    </div>
  );
}
