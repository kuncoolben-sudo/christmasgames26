import { act, render } from '@testing-library/react';
import { StrictMode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DisplayView } from '@reindeer/shared';
import {
  bossContent,
  displayQuestion,
  displayView,
  flow,
  questionFlow,
  raceView,
  revealOf,
} from '../../../../test/fixtures';
import { ManualTimers } from '../../audio/testing/fakes';
import { BattleDirector } from '../../scene3d/boss/BattleDirector';
import { useSoundtrack, type SoundtrackAudio } from './use-soundtrack';

function setup() {
  const timers = new ManualTimers();
  const audio = {
    startMusic: vi.fn<SoundtrackAudio['startMusic']>(),
    playCue: vi.fn<SoundtrackAudio['playCue']>(() => true),
    setPaused: vi.fn<SoundtrackAudio['setPaused']>(),
  };
  const battle = new BattleDirector({
    now: () => timers.time,
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
    reducedMotion: () => false,
  });

  function Harness({ view }: { view: DisplayView | null }) {
    useSoundtrack(view, battle, {
      audio,
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });
    return null;
  }
  const screen = render(<Harness view={null} />);
  const show = (view: DisplayView | null) => {
    screen.rerender(<Harness view={view} />);
  };
  const played = () => audio.playCue.mock.calls.map(([cue]) => cue);
  return { timers, audio, battle, show, played, unmount: screen.unmount, screen, Harness };
}

const emojiQuestion = (
  status: 'presenting' | 'open' | 'closed' | 'revealed',
  answeredTeamNos: readonly number[] = [],
): DisplayView =>
  displayView({
    flow: questionFlow(status),
    activeQuestion: displayQuestion({ answeredTeamNos }),
  });

const bossRound = (
  status: 'closed' | 'revealed',
  hp: number,
  winners: readonly number[],
): DisplayView =>
  displayView({
    flow: flow({
      phase: 'boss_question',
      question: { activity: 'boss_battle', index: 0, total: 5, status },
    }),
    boss: { hp, maxHp: 100 },
    activeQuestion: displayQuestion({
      content: bossContent(),
      reveal:
        status === 'revealed'
          ? revealOf('B', Object.fromEntries(winners.map((team) => [team, 'correct' as const])))
          : null,
    }),
  });

beforeEach(() => {
  vi.restoreAllMocks();
});

describe('the projector soundtrack', () => {
  it('starts the music of the screen it opens on and makes no sound of it', () => {
    const { show, audio, played } = setup();
    show(emojiQuestion('open'));
    expect(audio.startMusic).toHaveBeenCalledWith('music-quiz');
    expect(played()).toEqual([]);
  });

  it('does nothing while there is no view yet', () => {
    const { show, audio } = setup();
    show(null);
    expect(audio.startMusic).not.toHaveBeenCalled();
    expect(audio.setPaused).not.toHaveBeenCalled();
  });

  it('changes the music with the phase and plays the sounds of what happens', () => {
    const { show, audio, played } = setup();
    show(displayView({ flow: flow({ phase: 'emoji_intro' }) }));
    expect(audio.startMusic).toHaveBeenLastCalledWith('music-lobby');

    show(emojiQuestion('presenting'));
    expect(audio.startMusic).toHaveBeenLastCalledWith('music-quiz');
    expect(played()).toEqual(['sfx-question']);

    show(emojiQuestion('open', [3]));
    show(emojiQuestion('closed', [3]));
    expect(played()).toEqual(['sfx-question', 'sfx-answer-in', 'sfx-lock']);
    expect(audio.playCue).toHaveBeenCalledWith('sfx-answer-in', { rate: 0.92, volume: undefined });
  });

  it('leaves the music of the two stories to the cinematics', () => {
    const { show, audio } = setup();
    show(displayView({ flow: flow({ phase: 'lobby' }) }));
    audio.startMusic.mockClear();
    show(displayView({ flow: flow({ phase: 'intro' }) }));
    show(displayView({ flow: flow({ phase: 'ending' }) }));
    expect(audio.startMusic).not.toHaveBeenCalled();
    show(displayView({ flow: flow({ phase: 'podium' }) }));
    expect(audio.startMusic).toHaveBeenCalledWith('music-victory');
  });

  it('turns the music off at the end of the lesson', () => {
    const { show, audio } = setup();
    show(displayView({ flow: flow({ phase: 'podium' }) }));
    show(displayView({ flow: flow({ phase: 'finished', status: 'finished' }) }));
    expect(audio.startMusic).toHaveBeenLastCalledWith(null);
  });

  it('follows a pause and a resume', () => {
    const { show, audio } = setup();
    show(displayView({ flow: flow({ phase: 'lobby', paused: false }) }));
    expect(audio.setPaused).toHaveBeenLastCalledWith(false);
    show(displayView({ flow: flow({ phase: 'lobby', paused: true }) }));
    expect(audio.setPaused).toHaveBeenLastCalledWith(true);
  });

  it('sounds the race start now and the arrival when the last reindeer stops, but not on another screen', () => {
    const { show, played, timers } = setup();
    show(emojiQuestion('revealed'));
    const race = displayView({
      flow: flow({ phase: 'emoji_race' }),
      race: raceView({ legs: 1, runningLeg: 1, to: [20, 10], from: [0, 0] }),
    });
    show(race);
    expect(played()).toEqual([]); // the starting call is a moment before the first reindeer sets off
    timers.advance(300);
    expect(played()).toEqual(['sfx-race-start']);
    timers.advance(2600);
    expect(played()).toEqual(['sfx-race-start', 'sfx-race-finish']);
  });

  it('drops the sounds still waiting when the lesson moves on', () => {
    const { show, played, timers } = setup();
    show(emojiQuestion('revealed'));
    show(
      displayView({
        flow: flow({ phase: 'emoji_race' }),
        race: raceView({ legs: 1, runningLeg: 1, to: [20], from: [0] }),
      }),
    );
    timers.advance(300);
    show(displayView({ flow: flow({ phase: 'picture_intro' }) }));
    timers.advance(10_000);
    expect(played()).toEqual(['sfx-race-start']);
  });

  it('drops the sounds still waiting when the screen closes', () => {
    const { show, played, timers, unmount } = setup();
    show(displayView({ flow: flow({ phase: 'boss_question' }) }));
    show(displayView({ flow: flow({ phase: 'podium' }) }));
    expect(played()).toEqual(['sfx-victory']);
    unmount();
    timers.advance(10_000);
    expect(played()).toEqual(['sfx-victory']);
  });

  it('sounds every blow of the battle when the show lands it, then the fall', () => {
    const { show, battle, played, timers } = setup();
    const before = bossRound('closed', 20, []);
    const after = bossRound('revealed', 0, [1, 2]);
    show(before);
    act(() => battle.observe(before));
    expect(played()).toEqual([]); // the first view is only music

    show(after);
    act(() => battle.observe(after));
    expect(played()).toEqual(['sfx-reveal']);

    // The first bauble leaves at 0.5 s and lands at 1.35 s; the second 0.38 s behind; he falls 0.35 s after the last.
    timers.advance(1000);
    expect(played().slice(1)).toEqual(['sfx-throw', 'sfx-throw']);
    timers.advance(1200);
    expect(played().slice(1)).toEqual([
      'sfx-throw',
      'sfx-throw',
      'sfx-hit',
      'sfx-hit',
      'sfx-boss-down',
    ]);
  });

  it('plays nothing twice when React runs its effects twice (development)', () => {
    const timers = new ManualTimers();
    const audio = {
      startMusic: vi.fn<SoundtrackAudio['startMusic']>(),
      playCue: vi.fn<SoundtrackAudio['playCue']>(() => true),
      setPaused: vi.fn<SoundtrackAudio['setPaused']>(),
    };
    const battle = new BattleDirector({
      now: () => timers.time,
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
      reducedMotion: () => false,
    });
    function Harness({ view }: { view: DisplayView }) {
      useSoundtrack(view, battle, {
        audio,
        setTimer: timers.setTimer,
        clearTimer: timers.clearTimer,
      });
      return null;
    }
    const { rerender } = render(
      <StrictMode>
        <Harness view={emojiQuestion('presenting')} />
      </StrictMode>,
    );
    expect(audio.playCue).not.toHaveBeenCalled(); // the first view is only music
    rerender(
      <StrictMode>
        <Harness view={emojiQuestion('open', [2])} />
      </StrictMode>,
    );
    expect(audio.playCue).toHaveBeenCalledTimes(1);
  });
});
