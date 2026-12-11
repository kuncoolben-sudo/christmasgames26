import { Button } from '../../components/Button';
import { audioManager, type AudioManager } from '../audio/audio-manager';
import { useAudioState } from '../audio/use-audio';
import { t } from '../../i18n';

/**
 * Browsers keep a page silent until the user interacts with it, so the projector shows one obvious button first.
 * Clicking it unlocks audio and plays the test jingle (which also proves the classroom speakers work); from then on
 * the soundtrack follows the game. The `data-*` attributes say what the sound engine is doing, for the browser tests.
 */
export function SoundControl({ manager = audioManager }: { manager?: AudioManager } = {}) {
  const audio = useAudioState(manager);
  const state = {
    'data-sound': audio.unlocked ? (audio.muted ? 'muted' : 'on') : 'off',
    'data-music': audio.music ?? 'none',
    'data-sound-errors': audio.loadErrors,
  };

  if (!audio.unlocked) {
    return (
      <div {...state}>
        <Button
          variant="accent"
          size="lg"
          icon="speaker-off"
          onClick={() => {
            void manager.unlock().then((ok) => {
              if (ok) manager.playTestTone();
            });
          }}
        >
          {t('display.sound.enable')}
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-end gap-2" {...state}>
      <Button
        variant="secondary"
        icon={audio.muted ? 'speaker-off' : 'speaker'}
        onClick={() => manager.setMuted(!audio.muted)}
        aria-pressed={audio.muted}
      >
        {audio.muted ? t('display.sound.unmute') : t('display.sound.mute')}
      </Button>
      <Button
        variant="secondary"
        icon={audio.musicOn ? 'music-off' : 'music'}
        onClick={() => manager.setMusicOn(!audio.musicOn)}
        aria-pressed={!audio.musicOn}
        disabled={audio.muted}
      >
        {audio.musicOn ? t('display.sound.musicOff') : t('display.sound.musicOn')}
      </Button>
      <Button
        variant="secondary"
        icon="play"
        onClick={() => manager.playTestTone()}
        disabled={audio.muted}
      >
        {t('display.sound.test')}
      </Button>
    </div>
  );
}
