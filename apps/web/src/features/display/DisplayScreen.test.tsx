import type { DisplayView } from '@reindeer/shared';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  bossContent,
  displayQuestion,
  displayView,
  flow,
  questionFlow,
  revealOf,
  scoredTeams,
  snapshot,
} from '../../../test/fixtures';
import type { RealtimeSnapshot } from '../../lib/realtime';
import {
  endingScript,
  endingVideoScript,
  INTRO_SCRIPT,
  INTRO_VIDEO_SCRIPT,
} from '../cinematics/scripts';
import { DisplayScreen } from './DisplayScreen';

// The real scene needs WebGL; this file is about the HUD around it. The stand-in reports whether it "failed".
const scene = vi.hoisted(() => ({ failed: false, status: 'ready' as 'loading' | 'ready' }));
vi.mock('../scene3d/SceneHost', async () => {
  const { useEffect } = await import('react');
  return {
    SceneHost: ({
      view,
      onFailedChange,
      onStatusChange,
    }: {
      view: { flow: { phase: string; paused: boolean } };
      onFailedChange?: (failed: boolean) => void;
      onStatusChange?: (status: 'loading' | 'ready' | 'failed') => void;
    }) => {
      useEffect(() => onFailedChange?.(scene.failed), [onFailedChange]);
      useEffect(() => onStatusChange?.(scene.failed ? 'failed' : scene.status), [onStatusChange]);
      return (
        <div
          data-testid="scene"
          data-phase={view.flow.phase}
          data-paused={String(view.flow.paused)}
        />
      );
    },
  };
});

function renderScreen(
  options: { view?: DisplayView | null; state?: Partial<RealtimeSnapshot<DisplayView>> } = {},
) {
  const onUnpair = vi.fn();
  const view = options.view === undefined ? displayView() : options.view;
  render(
    <DisplayScreen state={snapshot<DisplayView>({ view, ...options.state })} onUnpair={onUnpair} />,
  );
  return { onUnpair };
}

describe('DisplayScreen', () => {
  it('says it is connecting until the first snapshot arrives', () => {
    renderScreen({ view: null, state: { status: 'connecting' } });
    expect(screen.getByText('Connecting to the game…')).toBeInTheDocument();
    expect(screen.queryByTestId('scene')).not.toBeInTheDocument();
    expect(screen.queryByTestId('team-chip')).not.toBeInTheDocument();
  });

  it('announces the phase in big text and hands it to the 3D scene', () => {
    renderScreen();
    expect(screen.getByTestId('phase-headline')).toHaveTextContent('Christmas Reindeer Race');
    expect(screen.getByTestId('phase-detail')).toHaveTextContent(/teacher will start/i);
    expect(screen.getByTestId('scene')).toHaveAttribute('data-phase', 'lobby');
  });

  it('shows the question and whether answers are open', () => {
    renderScreen({ view: displayView({ flow: questionFlow('open') }) });
    expect(screen.getByTestId('phase-detail')).toHaveTextContent('Question 1 of 10 · Answer now!');
  });

  it('shows all ten teams with names and scores, ordered by team number', () => {
    // (The scene that carries the names itself is out of order here, so the strip does.)
    scene.failed = true;
    renderScreen({
      view: displayView({
        flow: flow({ phase: 'lobby' }),
        teams: [...scoredTeams([30, 0, 10, 0, 0, 0, 0, 0, 0, 20])].reverse(),
      }),
    });
    const chips = screen.getAllByTestId('team-chip');
    expect(chips).toHaveLength(10);
    expect(chips[0]).toHaveAccessibleName('Team 1: Rudolph, 30 points');
    expect(chips[9]).toHaveAccessibleName('Team 10: Holly, 20 points');
    expect(within(chips[2]!).getByText('Dancer')).toBeInTheDocument();
  });

  it('puts the question on the screen in place of the 3D scene, and brings the scene back after it', () => {
    const { rerender } = render(
      <DisplayScreen
        state={snapshot<DisplayView>({
          view: displayView({ flow: questionFlow('open'), activeQuestion: displayQuestion() }),
        })}
        onUnpair={vi.fn()}
      />,
    );
    expect(screen.getByTestId('question-stage')).toBeInTheDocument();
    expect(screen.queryByTestId('scene')).not.toBeInTheDocument();

    rerender(
      <DisplayScreen
        state={snapshot<DisplayView>({
          view: displayView({ flow: flow({ phase: 'emoji_race' }) }),
        })}
        onUnpair={vi.fn()}
      />,
    );
    expect(screen.queryByTestId('question-stage')).not.toBeInTheDocument();
    expect(screen.getByTestId('scene')).toHaveAttribute('data-phase', 'emoji_race');
  });

  it('shows who has answered on the team chips while the question is open', () => {
    renderScreen({
      view: displayView({
        flow: questionFlow('open'),
        activeQuestion: displayQuestion({ answeredTeamNos: [2, 3] }),
      }),
    });
    const chips = screen.getAllByTestId('team-chip');
    expect(chips[1]).toHaveAccessibleName('Team 2: Dasher, 0 points, Answered');
    expect(chips[2]).toHaveAttribute('data-status', 'answered');
    expect(chips[0]).toHaveAttribute('data-status', 'none-yet');
    expect(screen.getByTestId('question-progress')).toHaveTextContent(
      '2 of 10 teams have answered',
    );
  });

  it('shows each team its result at the reveal, next to the points it now has', () => {
    renderScreen({
      view: displayView({
        flow: questionFlow('revealed'),
        teams: scoredTeams([10, 0]),
        activeQuestion: displayQuestion({ reveal: revealOf('B', { 1: 'correct', 2: 'wrong' }) }),
      }),
    });
    const chips = screen.getAllByTestId('team-chip');
    expect(chips[0]).toHaveAccessibleName('Team 1: Rudolph, 10 points, Correct +10');
    expect(chips[1]).toHaveAccessibleName('Team 2: Dasher, 0 points, Wrong');
    expect(chips[2]).toHaveAccessibleName('Team 3: Dancer, 0 points, No answer');
    expect(screen.getByTestId('question-answer')).toHaveTextContent('The answer is B');
  });

  it('shows the Grinch meter under a boss question', () => {
    renderScreen({
      view: displayView({
        flow: questionFlow('open', { phase: 'boss_question' }),
        boss: { hp: 90, maxHp: 100 },
        activeQuestion: displayQuestion({ content: bossContent() }),
      }),
    });
    expect(screen.getByTestId('question-stage')).toHaveAttribute('data-activity', 'boss_battle');
    expect(screen.getByRole('meter', { name: "Grinch's strength" })).toHaveAttribute(
      'aria-valuenow',
      '90',
    );
  });

  it('shrinks the headline while a question is on the screen, so the question gets the room', () => {
    const { unmount } = render(
      <DisplayScreen
        state={snapshot<DisplayView>({
          view: displayView({ flow: questionFlow('open'), activeQuestion: displayQuestion() }),
        })}
        onUnpair={vi.fn()}
      />,
    );
    expect(screen.getByTestId('phase-headline')).toHaveClass('text-hud-md');
    unmount();

    renderScreen();
    expect(screen.getByTestId('phase-headline')).toHaveClass('text-hud-lg');
  });

  it('hides the Grinch meter outside the boss battle', () => {
    renderScreen();
    expect(screen.queryByRole('meter')).not.toBeInTheDocument();
  });

  it('shows the shared boss HP in the boss phases', () => {
    renderScreen({
      view: displayView({
        flow: questionFlow('open', { phase: 'boss_question' }),
        boss: { hp: 70, maxHp: 100 },
      }),
    });
    const meter = screen.getByRole('meter', { name: "Grinch's strength" });
    expect(meter).toHaveAttribute('aria-valuenow', '70');
    expect(meter).toHaveAttribute('aria-valuemax', '100');
    expect(screen.getByText('70 / 100')).toBeInTheDocument();
  });

  it('covers the screen while the game is paused and tells the scene to stop', () => {
    renderScreen({ view: displayView({ flow: flow({ paused: true }) }) });
    expect(screen.getByTestId('pause-overlay')).toHaveTextContent('Game paused');
    expect(screen.getByTestId('scene')).toHaveAttribute('data-paused', 'true');
  });

  it('keeps the last view and says so when the connection is lost', () => {
    scene.failed = true;
    renderScreen({
      view: displayView({ flow: flow({ phase: 'lobby' }) }),
      state: { status: 'reconnecting' },
    });
    expect(screen.getByText('Connection lost — trying to reconnect…')).toBeInTheDocument();
    expect(screen.getAllByTestId('team-chip')).toHaveLength(10);
  });

  it('asks before disconnecting the screen', async () => {
    const { onUnpair } = renderScreen();
    await userEvent.click(screen.getByRole('button', { name: 'Use a different code' }));
    const dialog = screen.getByRole('dialog', { name: 'Disconnect this screen?' });
    expect(onUnpair).not.toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Disconnect' }));
    expect(onUnpair).toHaveBeenCalledTimes(1);
  });

  it('offers the sound button the browser needs before it will play anything', () => {
    renderScreen();
    expect(screen.getByRole('button', { name: 'Enable sound' })).toBeInTheDocument();
  });
});

describe('DisplayScreen with the 3D race, battle and podium', () => {
  afterEach(() => {
    vi.useRealTimers();
    scene.failed = false;
    scene.status = 'ready';
  });

  it.each(['lobby', 'emoji_race', 'boss_result', 'podium', 'finished'] as const)(
    'brings the team strip back on %s when the 3D scene could not be shown, so names and scores are never lost',
    (phase) => {
      scene.failed = true;
      renderScreen({
        view: displayView({ flow: flow({ phase }), teams: scoredTeams([30, 20, 10]) }),
      });
      expect(screen.getAllByTestId('team-chip')).toHaveLength(10);
      expect(screen.getAllByTestId('team-chip')[0]).toHaveTextContent('30');
    },
  );

  it.each(['lobby', 'emoji_intro', 'emoji_race', 'picture_race', 'boss_result'] as const)(
    'leaves the team names to the race scene on %s, so they are not shown twice',
    (phase) => {
      renderScreen({ view: displayView({ flow: flow({ phase }) }) });
      expect(screen.getByTestId('scene')).toBeInTheDocument();
      expect(screen.queryByTestId('team-chip')).not.toBeInTheDocument();
    },
  );

  it.each(['podium', 'finished'] as const)(
    'leaves the teams to the ranking list of the podium scene on %s',
    (phase) => {
      renderScreen({ view: displayView({ flow: flow({ phase }) }) });
      expect(screen.getByTestId('scene')).toHaveAttribute('data-phase', phase);
      expect(screen.queryByTestId('team-chip')).not.toBeInTheDocument();
    },
  );

  it('tells the ending with its video, over the whole stage and with no team strip', () => {
    renderScreen({ view: displayView({ flow: flow({ phase: 'ending' }) }) });
    expect(screen.getByTestId('ending-video')).toBeInTheDocument();
    expect(screen.queryByTestId('intro-video')).not.toBeInTheDocument();
    expect(screen.queryByTestId('scene')).not.toBeInTheDocument();
    expect(screen.getByTestId('story-captions')).toBeInTheDocument();
    expect(screen.queryByTestId('team-chip')).not.toBeInTheDocument();
  });

  it('tells the opening with the video, over the whole stage and with no team strip', () => {
    renderScreen({ view: displayView({ flow: flow({ phase: 'intro' }) }) });
    expect(screen.getByTestId('intro-video')).toBeInTheDocument();
    expect(screen.queryByTestId('scene')).not.toBeInTheDocument();
    expect(screen.getByTestId('story-captions')).toBeInTheDocument();
    expect(screen.queryByTestId('team-chip')).not.toBeInTheDocument();
  });

  it('falls back to the 3D ending when its video cannot be loaded, and keeps the story going over the static picture, with the team strip back, when the 3D cannot be drawn either', () => {
    scene.failed = true;
    renderScreen({ view: displayView({ flow: flow({ phase: 'ending' }) }) });
    act(() => {
      fireEvent.error(screen.getByLabelText(/./, { selector: 'video' }));
    });
    expect(screen.queryByTestId('ending-video')).not.toBeInTheDocument();
    expect(screen.getByTestId('scene')).toHaveAttribute('data-phase', 'ending');
    expect(screen.getByTestId('story-captions')).toHaveAttribute(
      'data-shot',
      endingScript('beaten').shots[0]?.id ?? '',
    );
    expect(screen.getAllByTestId('team-chip')).toHaveLength(10);
  });

  it('keeps telling the ending when the 3D cannot be drawn: the video does not need it', () => {
    scene.failed = true;
    renderScreen({ view: displayView({ flow: flow({ phase: 'ending' }) }) });
    fireEvent.canPlay(screen.getByLabelText(/./, { selector: 'video' }));
    expect(screen.getByTestId('ending-video')).toBeInTheDocument();
    expect(screen.getByTestId('story-captions')).toHaveAttribute(
      'data-shot',
      endingVideoScript('beaten').shots[0]?.id ?? '',
    );
    expect(screen.queryByTestId('team-chip')).not.toBeInTheDocument();
  });

  it('keeps telling the opening when the 3D cannot be drawn: the video does not need it', () => {
    scene.failed = true;
    renderScreen({ view: displayView({ flow: flow({ phase: 'intro' }) }) });
    fireEvent.canPlay(screen.getByLabelText(/./, { selector: 'video' }));
    expect(screen.getByTestId('intro-video')).toBeInTheDocument();
    expect(screen.getByTestId('story-captions')).toHaveAttribute(
      'data-shot',
      INTRO_VIDEO_SCRIPT.shots[0]?.id ?? '',
    );
  });

  it('falls back to the 3D opening, with its own timing, when the video cannot be loaded', () => {
    renderScreen({ view: displayView({ flow: flow({ phase: 'intro' }) }) });
    act(() => {
      fireEvent.error(screen.getByLabelText(/./, { selector: 'video' }));
    });
    expect(screen.queryByTestId('intro-video')).not.toBeInTheDocument();
    expect(screen.getByTestId('scene')).toHaveAttribute('data-phase', 'intro');
    expect(screen.getByTestId('story-captions')).toHaveAttribute(
      'data-shot',
      INTRO_SCRIPT.shots[0]?.id ?? '',
    );
  });

  it('has no story on the other screens', () => {
    for (const phase of ['lobby', 'emoji_race', 'boss_intro', 'podium'] as const) {
      const { unmount } = render(
        <DisplayScreen
          state={snapshot<DisplayView>({ view: displayView({ flow: flow({ phase }) }) })}
          onUnpair={vi.fn()}
        />,
      );
      expect(screen.queryByTestId('story-captions'), phase).not.toBeInTheDocument();
      unmount();
    }
  });

  it('starts the opening when the video can play, not before', () => {
    vi.useFakeTimers();
    renderScreen({ view: displayView({ flow: flow({ phase: 'intro' }) }) });
    expect(screen.getByTestId('story-captions')).toHaveAttribute('data-shot', '');
    act(() => {
      fireEvent.canPlay(screen.getByLabelText(/./, { selector: 'video' }));
    });
    expect(screen.getByTestId('story-captions')).toHaveAttribute(
      'data-shot',
      INTRO_VIDEO_SCRIPT.shots[0]?.id ?? '',
    );
  });

  it('does not let a slow download hold the opening back for ever', () => {
    vi.useFakeTimers();
    renderScreen({ view: displayView({ flow: flow({ phase: 'intro' }) }) });
    expect(screen.getByTestId('story-captions')).toHaveAttribute('data-shot', '');
    act(() => {
      vi.advanceTimersByTime(5100);
    });
    expect(screen.getByTestId('story-captions')).toHaveAttribute(
      'data-shot',
      INTRO_VIDEO_SCRIPT.shots[0]?.id ?? '',
    );
  });

  it('starts the ending when its video can play, not before', () => {
    vi.useFakeTimers();
    renderScreen({ view: displayView({ flow: flow({ phase: 'ending' }) }) });
    expect(screen.getByTestId('story-captions')).toHaveAttribute('data-shot', '');
    act(() => {
      fireEvent.canPlay(screen.getByLabelText(/./, { selector: 'video' }));
    });
    expect(screen.getByTestId('story-captions')).toHaveAttribute(
      'data-shot',
      endingVideoScript('beaten').shots[0]?.id ?? '',
    );
  });

  it('shows the team strip under a question on the race screens too: it carries who has answered', () => {
    renderScreen({
      view: displayView({
        flow: questionFlow('open'),
        activeQuestion: displayQuestion({ answeredTeamNos: [1] }),
      }),
    });
    expect(screen.getAllByTestId('team-chip')).toHaveLength(10);
  });

  it('puts a boss question beside the arena, not in place of it', () => {
    renderScreen({
      view: displayView({
        flow: questionFlow('open', { phase: 'boss_question' }),
        activeQuestion: displayQuestion({ content: bossContent() }),
      }),
    });
    expect(screen.getByTestId('question-stage')).toBeInTheDocument();
    expect(screen.getByTestId('scene')).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveClass('grid');
  });

  it('does not split the screen for the question of the other activities', () => {
    renderScreen({
      view: displayView({ flow: questionFlow('open'), activeQuestion: displayQuestion() }),
    });
    expect(screen.getByRole('main')).not.toHaveClass('grid');
  });

  it('lets the strength meter drop when the baubles land, not at the moment of the reveal', () => {
    vi.useFakeTimers();
    const open = displayView({
      flow: questionFlow('open', { phase: 'boss_question' }),
      boss: { hp: 100, maxHp: 100 },
      activeQuestion: displayQuestion({ content: bossContent(), answeredTeamNos: [1, 2] }),
    });
    const { rerender } = render(
      <DisplayScreen state={snapshot<DisplayView>({ view: open })} onUnpair={vi.fn()} />,
    );
    const meter = () => screen.getByRole('meter', { name: "Grinch's strength" });
    expect(meter()).toHaveAttribute('aria-valuenow', '100');

    // The server has already counted the two hits (80 left) …
    const revealed = displayView({
      flow: questionFlow('revealed', { phase: 'boss_question' }),
      boss: { hp: 80, maxHp: 100 },
      activeQuestion: displayQuestion({
        content: bossContent(),
        reveal: revealOf('B', { 1: 'correct', 2: 'correct' }),
      }),
    });
    rerender(
      <DisplayScreen state={snapshot<DisplayView>({ view: revealed })} onUnpair={vi.fn()} />,
    );
    // … but the screen keeps showing the strength before the blows until they land.
    expect(meter()).toHaveAttribute('aria-valuenow', '100');
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(meter()).toHaveAttribute('aria-valuenow', '80');
    expect(screen.getByText('80 / 100')).toBeInTheDocument();
  });

  it('shows the published strength at once when the screen opens in the middle of a round', () => {
    renderScreen({
      view: displayView({
        flow: questionFlow('revealed', { phase: 'boss_question' }),
        boss: { hp: 60, maxHp: 100 },
        activeQuestion: displayQuestion({
          content: bossContent(),
          reveal: revealOf('B', { 1: 'correct', 2: 'correct' }),
        }),
      }),
    });
    expect(screen.getByRole('meter', { name: "Grinch's strength" })).toHaveAttribute(
      'aria-valuenow',
      '60',
    );
  });
});
