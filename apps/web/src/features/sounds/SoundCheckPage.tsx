import { useState } from 'react';
import { CUES, MUSIC_IDS, SFX_IDS, type CueId, type MusicId, type SfxId } from '@reindeer/sound';
import { BrandMark } from '../../components/BrandMark';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Notice } from '../../components/Notice';
import { audioManager, type AudioManager } from '../audio/audio-manager';
import { useAudioState } from '../audio/use-audio';
import { SoundControl } from '../display/SoundControl';
import { t } from '../../i18n';

const EFFECTS: readonly SfxId[] = SFX_IDS.filter((id) => !CUES[id].loop);
const AMBIENCE: readonly SfxId[] = SFX_IDS.filter((id) => CUES[id].loop);

interface CueRowProps {
  id: CueId;
  playing: boolean;
  disabled: boolean;
  failed: boolean;
  onPlay: () => void;
  onStop?: () => void;
}

function CueRow({ id, playing, disabled, failed, onPlay, onStop }: CueRowProps) {
  const spec = CUES[id];
  return (
    <li
      data-cue={id}
      className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-mist py-3 last:border-b-0"
    >
      <div className="flex min-w-0 flex-1 basis-64 flex-col">
        <span className="text-lg font-semibold text-ink">{spec.label}</span>
        <span className="text-base text-ink-soft">
          <code>{id}</code> · {t('sounds.length', { seconds: spec.seconds })}
        </span>
        {failed ? (
          <span role="alert" className="text-base font-semibold text-cherry-700">
            {t('sounds.failed')}
          </span>
        ) : null}
        {playing ? (
          <span role="status" className="text-base font-semibold text-holly-800">
            {t('sounds.nowPlaying')}
          </span>
        ) : null}
      </div>
      <div className="flex gap-2">
        <Button variant="primary" icon="play" disabled={disabled} onClick={onPlay}>
          {t('sounds.play')}
        </Button>
        {onStop ? (
          <Button variant="secondary" icon="stop" disabled={disabled} onClick={onStop}>
            {t('sounds.stop')}
          </Button>
        ) : null}
      </div>
    </li>
  );
}

export interface SoundCheckPageProps {
  /** The audio engine to play on; the shared one in the app. */
  manager?: AudioManager;
}

/**
 * `/sounds` — every sound of the game, to listen to one by one before a lesson (and to decide whether a file should be
 * replaced by a recording). It uses the same engine as the game, so what is heard here is what the class will hear.
 */
export default function SoundCheckPage({ manager = audioManager }: SoundCheckPageProps) {
  const audio = useAudioState(manager);
  const [ambience, setAmbience] = useState<SfxId | null>(null);
  const failed = new Set<CueId>(manager.failedCues);
  const locked = !audio.unlocked;

  return (
    <div className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6">
      <header className="flex flex-col items-start gap-3">
        <BrandMark />
        <h1 className="text-3xl">{t('sounds.title')}</h1>
        <p className="text-lg text-ink-soft">{t('sounds.lead')}</p>
        <a href="/" className="text-base font-semibold text-ice-700 underline">
          {t('sounds.back')}
        </a>
      </header>

      <main id="main" className="flex flex-col gap-6">
        <Card heading={t('sounds.volume')} headingId="sounds-volume">
          <div className="flex flex-wrap items-center gap-4">
            <SoundControl manager={manager} />
            <label className="flex min-w-64 flex-1 items-center gap-3 text-lg font-semibold text-ink">
              <span>{t('sounds.volume')}</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={audio.volume}
                onChange={(event) => manager.setVolume(Number(event.target.value))}
                className="h-11 min-w-32 flex-1 accent-holly-600"
              />
              <output className="w-14 text-right tabular-nums">
                {t('sounds.volumeValue', { percent: Math.round(audio.volume * 100) })}
              </output>
            </label>
          </div>
          {locked ? (
            <p className="mt-3 text-base text-ink-soft">{t('sounds.enableFirst')}</p>
          ) : null}
        </Card>

        {audio.loadErrors > 0 ? (
          <Notice tone="error">{t('sounds.failedSummary', { count: audio.loadErrors })}</Notice>
        ) : null}

        <Card heading={t('sounds.group.effects')} headingId="sounds-effects">
          <ul>
            {EFFECTS.map((id) => (
              <CueRow
                key={id}
                id={id}
                playing={false}
                disabled={locked || audio.muted}
                failed={failed.has(id)}
                onPlay={() => manager.playCue(id)}
              />
            ))}
          </ul>
        </Card>

        <Card heading={t('sounds.group.ambience')} headingId="sounds-ambience">
          <ul>
            {AMBIENCE.map((id) => (
              <CueRow
                key={id}
                id={id}
                playing={ambience === id}
                disabled={locked || audio.muted}
                failed={failed.has(id)}
                onPlay={() => {
                  if (manager.playCue(id)) setAmbience(id);
                }}
                onStop={() => {
                  manager.stopCue(id, 400);
                  setAmbience(null);
                }}
              />
            ))}
          </ul>
        </Card>

        <Card heading={t('sounds.group.music')} headingId="sounds-music">
          <ul>
            {MUSIC_IDS.map((id: MusicId) => (
              <CueRow
                key={id}
                id={id}
                playing={audio.music === id}
                disabled={locked || audio.muted || !audio.musicOn}
                failed={failed.has(id)}
                onPlay={() => manager.startMusic(id)}
                onStop={() => manager.startMusic(null)}
              />
            ))}
          </ul>
        </Card>

        <p className="text-base text-ink-soft">{t('sounds.note')}</p>
      </main>
    </div>
  );
}
