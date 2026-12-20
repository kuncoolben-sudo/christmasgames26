import { useEffect, useRef, useState } from 'react';
import type { DisplayView } from '@reindeer/shared';
import { audioManager, type AudioManager } from '../../audio/audio-manager';
import type { BattleDirector } from '../../scene3d/boss/BattleDirector';
import { MomentScheduler, type SchedulerTimers } from './moment-scheduler';
import { battleMoments, momentsBetween } from './moments';
import { musicForPhase } from './music-plan';

/** What the soundtrack needs from the audio engine: a seam, so a test can watch without making a sound. */
export type SoundtrackAudio = Pick<AudioManager, 'startMusic' | 'playCue' | 'setPaused'>;

export interface SoundtrackOptions extends SchedulerTimers {
  audio?: SoundtrackAudio;
}

/**
 * The projector's soundtrack. It watches the views the main screen receives and the boss battle's show, and tells the
 * audio engine what to play: the music of the phase, and a sound for each thing that happens (a question appears, an
 * answer arrives, answers close, the reveal, the race, every blow of the battle, the podium).
 *
 * Sounds come from changes that are SEEN live: opening the screen mid-game starts the music of that moment and nothing
 * else. Sounds planned for later (the race arriving, a bauble landing) are dropped when the phase moves on, so nothing
 * from the last screen is heard on the next one.
 */
export function useSoundtrack(
  view: DisplayView | null,
  battle: BattleDirector,
  options: SoundtrackOptions = {},
): void {
  const { audio = audioManager, setTimer, clearTimer } = options;
  const [scheduler] = useState(
    () =>
      new MomentScheduler(
        (moment) => {
          audio.playCue(moment.cue, { rate: moment.rate, volume: moment.volume });
        },
        { setTimer, clearTimer },
      ),
  );
  const previous = useRef<DisplayView | null>(null);

  useEffect(() => {
    if (!view) return;
    const before = previous.current;
    previous.current = view;

    const music = musicForPhase(view.flow.phase, view.flow.status, view.game);
    if (music !== 'cinematic') audio.startMusic(music);
    audio.setPaused(view.flow.paused);

    if (before && before.flow.phase !== view.flow.phase) scheduler.cancel();
    scheduler.schedule(momentsBetween(before, view));
  }, [view, audio, scheduler]);

  // The battle plays its own show; its blows are sounded at the moments the show lands them.
  useEffect(() => {
    let round = battle.getSnapshot().round;
    return battle.subscribe(() => {
      const snapshot = battle.getSnapshot();
      if (snapshot.round === round) return;
      round = snapshot.round;
      if (snapshot.plan) scheduler.schedule(battleMoments(snapshot.plan), battle.elapsed() * 1000);
    });
  }, [battle, scheduler]);

  useEffect(() => () => scheduler.cancel(), [scheduler]);
}
