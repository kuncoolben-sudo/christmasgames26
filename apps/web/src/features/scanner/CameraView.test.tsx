import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { detection, trackedCard } from '../../../test/scan-fixtures';
import type { CameraErrorKind } from './camera/camera';
import { EMPTY_CHECK } from './card-check';
import { CameraView, type CameraViewProps } from './CameraView';
import type { ScanSnapshot } from './pipeline/scan-pipeline';
import type { TeamInfo } from './TeamReadings';
import type { Verdict } from './use-card-verification';

const TEAMS: TeamInfo[] = Array.from({ length: 10 }, (_, i) => ({
  teamNo: i + 1,
  name:
    [
      'Rudolph',
      'Dasher',
      'Dancer',
      'Prancer',
      'Vixen',
      'Comet',
      'Cupid',
      'Donner',
      'Blitzen',
      'Holly',
    ][i] ?? '',
  emoji: '⭐',
  color: '#d94b8c',
}));

const STATS: ScanSnapshot['stats'] = {
  fps: 12.4,
  decodeMs: 9,
  totalMs: 13,
  frame: { width: 1280, height: 720 },
  decoder: 'zxing',
  enhancement: null,
  boost: 'off',
  framesAnalyzed: 40,
  resolutionLimited: false,
};

function snapshot(overrides: Partial<ScanSnapshot> = {}): ScanSnapshot {
  return { cards: [], frameHints: [], detections: [], rejected: [], stats: STATS, ...overrides };
}

function props(overrides: Partial<CameraViewProps> = {}): CameraViewProps {
  return {
    videoRef: createRef<HTMLVideoElement>(),
    camera: { status: 'idle', error: null, settings: null },
    engine: { status: 'idle', decoder: null, error: null },
    snapshot: null,
    boostMode: 'auto',
    boostState: 'off',
    teams: TEAMS,
    verdicts: new Map(),
    check: { active: false, state: EMPTY_CHECK },
    onStart: vi.fn(),
    onStop: vi.fn(),
    onBoostMode: vi.fn(),
    onToggleCheck: vi.fn(),
    onResetCheck: vi.fn(),
    ...overrides,
  };
}

const LIVE = {
  camera: {
    status: 'live' as const,
    error: null,
    settings: { width: 1920, height: 1080, frameRate: 30, deviceId: 'x', label: 'Back Camera' },
  },
  engine: { status: 'ready' as const, decoder: 'zxing' as const, error: null },
};

describe('before the camera starts', () => {
  it('explains, promises privacy, and starts only when tapped', async () => {
    const p = props();
    render(<CameraView {...p} />);
    expect(screen.getByText(/Hold the phone upright/)).toBeInTheDocument();
    expect(screen.getByText(/Nothing is recorded or uploaded/)).toBeInTheDocument();
    expect(p.onStart).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Start camera' }));
    expect(p.onStart).toHaveBeenCalledTimes(1);
  });

  it('shows progress while the camera starts', () => {
    render(
      <CameraView {...props({ camera: { status: 'starting', error: null, settings: null } })} />,
    );
    expect(screen.getByRole('status')).toHaveTextContent('Starting the camera');
    expect(screen.queryByRole('button', { name: 'Start camera' })).not.toBeInTheDocument();
  });
});

describe('when the camera cannot be used', () => {
  it.each<[CameraErrorKind, RegExp, boolean]>([
    ['denied', /camera is blocked/i, true],
    ['in-use', /camera is busy/i, true],
    ['interrupted', /camera stopped/i, true],
    ['insecure', /page is not secure/i, false],
    ['unsupported', /cannot use the camera/i, false],
    ['in-app-browser', /open this page in your browser/i, false],
  ])('%s: says what is wrong in words%s', async (error, title, retry) => {
    const p = props({ camera: { status: 'error', error, settings: null } });
    render(<CameraView {...p} />);
    const alert = screen.getByRole('alert');
    expect(within(alert).getByText(title)).toBeInTheDocument();
    const button = within(alert).queryByRole('button', { name: 'Try again' });
    expect(button !== null).toBe(retry);
    if (button) {
      await userEvent.click(button);
      expect(p.onStart).toHaveBeenCalledTimes(1);
    }
  });

  it('tells an iPhone user exactly where to allow the camera', () => {
    render(
      <CameraView {...props({ camera: { status: 'error', error: 'denied', settings: null } })} />,
    );
    expect(screen.getByText(/aA/)).toBeInTheDocument();
    expect(screen.getByText(/Website Settings/)).toBeInTheDocument();
  });

  it('reports a card reader that stopped, with a way to restart it', async () => {
    const p = props({
      ...LIVE,
      engine: { status: 'failed', decoder: null, error: 'boom' },
    });
    render(<CameraView {...p} />);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('The card reader stopped');
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(p.onStart).toHaveBeenCalled();
  });
});

describe('with the camera live', () => {
  it('shows the picture, an outline and a letter badge on each card, and the readings per team', () => {
    const cards = [
      trackedCard('T07', 'steady', 'C'),
      trackedCard('T02', 'settling', 'B'),
      trackedCard('T05', 'ambiguous', null),
    ];
    render(<CameraView {...props({ ...LIVE, snapshot: snapshot({ cards }) })} />);

    expect(screen.getByLabelText('Live picture from the phone camera')).toBeInTheDocument();
    expect(screen.getByTestId('overlay-T07')).toHaveTextContent('C');
    expect(screen.getByTestId('overlay-T07')).toHaveAttribute('data-state', 'steady');
    expect(screen.getByTestId('overlay-T02')).toHaveAttribute('data-state', 'settling');
    expect(screen.getByTestId('overlay-T05')).toHaveTextContent('?');

    expect(screen.getByLabelText('Team 7 Cupid: answer C')).toBeInTheDocument();
    expect(screen.getByLabelText('Team 2 Dasher: reading')).toBeInTheDocument();
    expect(screen.getByLabelText('Team 5 Vixen: between two letters')).toBeInTheDocument();
    expect(screen.getByLabelText('Team 1 Rudolph: no card seen')).toBeInTheDocument();
    expect(screen.getByTestId('scan-status')).toHaveTextContent('1 of 10 cards read');
  });

  it('does not draw a card that is only remembered', () => {
    const gone = trackedCard('T07', 'steady', 'C', { visible: false });
    render(<CameraView {...props({ ...LIVE, snapshot: snapshot({ cards: [gone] }) })} />);
    expect(screen.queryByTestId('overlay-T07')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Team 7 Cupid: answer C')).toBeInTheDocument();
  });

  it('says it is looking when nothing is in view', () => {
    render(<CameraView {...props({ ...LIVE, snapshot: snapshot() })} />);
    expect(screen.getByTestId('scan-status')).toHaveTextContent('Looking for cards');
  });

  it('turns problems into advice, most urgent first', () => {
    const card = trackedCard('T03', 'ambiguous', null, { hints: ['turn-straighter', 'tilted'] });
    render(
      <CameraView
        {...props({ ...LIVE, snapshot: snapshot({ cards: [card], frameHints: ['misprinted'] }) })}
      />,
    );
    const lines = within(screen.getByTestId('scan-status')).getAllByText(/./);
    expect(lines[0]).toHaveTextContent(/put together wrongly/);
    expect(lines[1]).toHaveTextContent(/tilted/);
  });

  it('can be stopped', async () => {
    const p = props({ ...LIVE, snapshot: snapshot() });
    render(<CameraView {...p} />);
    await userEvent.click(screen.getByRole('button', { name: 'Stop camera' }));
    expect(p.onStop).toHaveBeenCalled();
  });

  it('warns when the game server refused a card, or could not be asked', () => {
    const verdicts = new Map([
      [
        'T05',
        {
          status: 'refused',
          code: 'UNKNOWN_CARD',
          message: 'This card does not belong to a team in this game',
        } as const,
      ],
      ['T06', { status: 'unreachable' } as const],
      ['T07', { status: 'pending' } as const],
    ]);
    render(<CameraView {...props({ ...LIVE, snapshot: snapshot(), verdicts })} />);
    expect(screen.getByText(/Team card 5: This card does not belong/)).toBeInTheDocument();
    expect(screen.getByText(/could not check team card 6/)).toBeInTheDocument();
    expect(
      screen.getAllByRole('status').some((n) => /team card 7/i.test(n.textContent ?? '')),
    ).toBe(false);
  });

  it('marks the teams whose card the game has recognised, and only those', () => {
    const cards = [
      trackedCard('T07', 'steady', 'C'),
      trackedCard('T02', 'steady', 'B'),
      trackedCard('T05', 'steady', 'A'),
    ];
    const verdicts = new Map<string, Verdict>([
      ['T07', { status: 'ok', team: { teamNo: 7, name: 'Cupid', emoji: '⭐', color: '#d94b8c' } }],
      ['T02', { status: 'pending' }],
      ['T05', { status: 'refused', code: 'UNKNOWN_CARD', message: 'Not in this game' }],
    ]);
    render(<CameraView {...props({ ...LIVE, snapshot: snapshot({ cards }), verdicts })} />);

    expect(screen.getByTestId('reading-7')).toHaveAttribute('data-verified', 'true');
    expect(
      screen.getByLabelText(/^Team 7 Cupid: answer C.*Checked with the game\.$/),
    ).toBeInTheDocument();
    expect(screen.getByTestId('reading-2')).toHaveAttribute('data-verified', 'false');
    expect(screen.getByTestId('reading-5')).toHaveAttribute('data-verified', 'false');
    expect(screen.getByLabelText('Team 2 Dasher: answer B')).toBeInTheDocument();
  });

  it('shows the technical details when asked, including the dots check', () => {
    const d = detection('T07', 'C', { moduleSizePx: 5.5, angleDeg: 178.6 });
    render(
      <CameraView
        {...props({
          ...LIVE,
          snapshot: snapshot({ detections: [d], cards: [trackedCard('T07', 'steady', 'C')] }),
        })}
      />,
    );
    const stats = screen.getByTestId('scan-stats');
    expect(stats).toHaveTextContent('1920×1080 @ 30');
    expect(stats).toHaveTextContent('12.4');
    expect(stats).toHaveTextContent('zxing');
    expect(screen.getByTestId('scan-cards')).toHaveTextContent(
      'Team 7: C · 5.5 px per square · 179° · dots confirmed',
    );
  });

  it('says why the extra clean-up is not available, once the details are open', () => {
    const { rerender } = render(
      <CameraView
        {...props({
          ...LIVE,
          snapshot: snapshot(),
          boostState: 'failed',
          boostReason: 'Evaluating a string as JavaScript violates the page policy',
        })}
      />,
    );
    const stats = screen.getByTestId('scan-stats');
    expect(stats).toHaveTextContent('Not available');
    expect(stats).toHaveTextContent('Evaluating a string as JavaScript violates the page policy');

    // A reason only means something when the clean-up failed.
    rerender(
      <CameraView
        {...props({
          ...LIVE,
          snapshot: snapshot(),
          boostState: 'ready',
          boostReason: 'stale reason',
        })}
      />,
    );
    expect(screen.getByTestId('scan-stats')).not.toHaveTextContent('stale reason');
  });

  it('lets the extra clean-up be switched', async () => {
    const p = props({ ...LIVE, snapshot: snapshot() });
    render(<CameraView {...p} />);
    expect(screen.getByRole('button', { name: 'Automatic' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Always' }));
    expect(p.onBoostMode).toHaveBeenCalledWith('on');
  });
});

describe('answering (Phase 3)', () => {
  function answering(
    overrides: Partial<NonNullable<CameraViewProps['answering']>> = {},
  ): NonNullable<CameraViewProps['answering']> {
    return {
      submissions: new Map(),
      answered: new Set<number>(),
      reopened: new Set<number>(),
      canAnswer: new Set(TEAMS.map((team) => team.teamNo)),
      questionOnScreen: true,
      note: null,
      onSend: vi.fn(),
      ...overrides,
    };
  }

  it('counts the teams that have answered, so the teacher knows who is still missing', () => {
    render(
      <CameraView
        {...props({
          ...LIVE,
          snapshot: snapshot(),
          answering: answering({ answered: new Set([1, 4, 7]) }),
        })}
      />,
    );
    expect(screen.getByTestId('answered-summary')).toHaveTextContent('3 of 10 teams have answered');
  });

  it('does not count answers while no question is on the screen', () => {
    render(
      <CameraView
        {...props({
          ...LIVE,
          snapshot: snapshot(),
          answering: answering({ questionOnScreen: false }),
        })}
      />,
    );
    expect(screen.queryByTestId('answered-summary')).not.toBeInTheDocument();
  });

  it('says what just happened, in a line that is announced', () => {
    render(
      <CameraView
        {...props({
          ...LIVE,
          snapshot: snapshot(),
          answering: answering({ note: 'Team 7 Cupid: answer C sent.' }),
        })}
      />,
    );
    const note = screen.getByTestId('answer-note');
    expect(note).toHaveTextContent('Team 7 Cupid: answer C sent.');
    expect(note.parentElement).toHaveAttribute('aria-live', 'polite');
  });

  it('has no note line when nothing happened yet', () => {
    render(<CameraView {...props({ ...LIVE, snapshot: snapshot(), answering: answering() })} />);
    expect(screen.queryByTestId('answer-note')).not.toBeInTheDocument();
  });

  it('sends a team card when its tile is tapped', async () => {
    const onSend = vi.fn();
    render(
      <CameraView
        {...props({
          ...LIVE,
          snapshot: snapshot({ cards: [trackedCard('T07', 'steady', 'C')] }),
          answering: answering({ onSend }),
        })}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Team 7 Cupid: send answer C' }));
    expect(onSend).toHaveBeenCalledExactlyOnceWith({ cardCode: 'T07', teamNo: 7, option: 'C' });
  });

  it('explains how answers are sent while answering, and calls it practice otherwise', () => {
    const { rerender } = render(
      <CameraView {...props({ ...LIVE, snapshot: snapshot(), answering: answering() })} />,
    );
    expect(screen.getByText(/a card is sent as soon as it holds still/)).toBeInTheDocument();
    expect(screen.queryByText(/Practice mode/)).not.toBeInTheDocument();

    rerender(<CameraView {...props({ ...LIVE, snapshot: snapshot() })} />);
    expect(screen.getByText(/Practice mode/)).toBeInTheDocument();
  });
});

describe('the card check', () => {
  it('opens from the readings and shows how many cards are in order', async () => {
    const p = props({ ...LIVE, snapshot: snapshot() });
    const { rerender } = render(<CameraView {...p} />);
    await userEvent.click(screen.getByRole('button', { name: 'Start card check' }));
    expect(p.onToggleCheck).toHaveBeenCalled();

    rerender(
      <CameraView
        {...p}
        check={{
          active: true,
          state: new Map([
            [1, 'ok'],
            [2, 'seen'],
            [3, 'faulty'],
          ] as const),
        }}
      />,
    );
    expect(screen.getByTestId('check-summary')).toHaveTextContent('1 of 10 cards OK');
    expect(screen.getByTestId('check-1')).toHaveAttribute('data-status', 'ok');
    expect(screen.getByTestId('check-2')).toHaveTextContent('Seen, dots not clear');
    expect(screen.getByTestId('check-3')).toHaveTextContent('Card faulty');
    expect(screen.getByTestId('check-4')).toHaveTextContent('Not shown yet');
    expect(screen.queryByTestId('team-readings')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Start over' }));
    expect(p.onResetCheck).toHaveBeenCalled();
  });

  it('celebrates when every card is in order', () => {
    const state = new Map(TEAMS.map((t) => [t.teamNo, 'ok'] as const));
    render(
      <CameraView {...props({ ...LIVE, snapshot: snapshot(), check: { active: true, state } })} />,
    );
    expect(screen.getByTestId('check-summary')).toHaveTextContent('All 10 cards are in order.');
  });
});
