import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useReducer } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { trackedCard } from '../../../test/scan-fixtures';
import {
  EMPTY_LAB,
  TRIAL_TIMEOUT_MS,
  labReducer,
  type LabAction,
  type LabState,
  type Trial,
} from './lab-results';
import { LabTrialPanel, type LabScanner } from './LabTrialPanel';

function scanner(overrides: Partial<LabScanner> = {}): LabScanner {
  return {
    camera: {
      status: 'live',
      error: null,
      settings: {
        width: 1920,
        height: 1080,
        frameRate: 30,
        deviceId: 'cam-1',
        label: 'Back Camera',
      },
    },
    engine: { status: 'ready', decoder: 'zxing', error: null },
    snapshot: null,
    boostMode: 'auto',
    boostState: 'off',
    boostReason: null,
    reset: vi.fn(),
    start: vi.fn(() => Promise.resolve()),
    ...overrides,
  };
}

function trial(overrides: Partial<Trial> = {}): Trial {
  return {
    id: 1,
    distanceM: 1,
    expected: 'A',
    outcome: 'correct',
    read: 'A',
    cardCode: 'T07',
    readMs: 600,
    moduleSizePx: 20,
    hints: [],
    ...overrides,
  };
}

const withTrials = (...trials: Trial[]): LabState => ({
  ...EMPTY_LAB,
  trials,
  nextId: trials.length + 1,
});

describe('the distance test', () => {
  it('starts at 1 m with letter A, and suggests the next cell after each trial', () => {
    const { rerender } = render(
      <LabTrialPanel state={EMPTY_LAB} dispatch={vi.fn()} scanner={scanner()} />,
    );
    expect(screen.getByLabelText('1 m')).toBeChecked();
    expect(screen.getByLabelText('A')).toBeChecked();

    rerender(
      <LabTrialPanel
        state={withTrials(trial({ distanceM: 1, expected: 'D' }))}
        dispatch={vi.fn()}
        scanner={scanner()}
      />,
    );
    expect(screen.getByLabelText('2 m')).toBeChecked();
    expect(screen.getByLabelText('A')).toBeChecked();
  });

  it('arms a trial for the chosen cell, after making the scanner forget the cards it holds', async () => {
    const dispatch = vi.fn();
    const s = scanner();
    render(<LabTrialPanel state={EMPTY_LAB} dispatch={dispatch} scanner={s} now={() => 5_000} />);
    await userEvent.click(screen.getByLabelText('3 m'));
    await userEvent.click(screen.getByLabelText('C'));
    await userEvent.click(screen.getByRole('button', { name: 'Read now' }));
    expect(s.reset).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledWith({
      type: 'arm',
      distanceM: 3,
      expected: 'C',
      nowMs: 5_000,
    });
  });

  it('counts down while waiting, offers to cancel, and locks the choices', async () => {
    const dispatch = vi.fn();
    const state: LabState = {
      ...EMPTY_LAB,
      armed: { distanceM: 2, expected: 'B', armedAtMs: 1_000 },
    };
    render(
      <LabTrialPanel state={state} dispatch={dispatch} scanner={scanner()} now={() => 1_000} />,
    );
    expect(screen.getByLabelText('2 m')).toBeChecked();
    expect(screen.getByLabelText('B')).toBeChecked();
    expect(screen.getByLabelText('3 m')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Read now' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(dispatch).toHaveBeenCalledWith({ type: 'cancel' });
  });

  describe('while it waits', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it('checks the clock a few times a second and passes on what the scanner is advising', () => {
      const dispatch = vi.fn();
      let now = 1_000;
      const state: LabState = {
        ...EMPTY_LAB,
        armed: { distanceM: 4, expected: 'A', armedAtMs: 1_000 },
      };
      const far = trackedCard('T07', 'ambiguous', null, { hints: ['far'] });
      const s = scanner({
        snapshot: {
          cards: [far],
          frameHints: [],
          detections: [],
          rejected: [],
          stats: {
            fps: 10,
            decodeMs: 5,
            totalMs: 9,
            frame: null,
            decoder: null,
            enhancement: null,
            boost: 'off',
            framesAnalyzed: 3,
            resolutionLimited: false,
          },
        },
      });
      render(<LabTrialPanel state={state} dispatch={dispatch} scanner={s} now={() => now} />);

      now = 1_000 + TRIAL_TIMEOUT_MS;
      act(() => {
        vi.advanceTimersByTime(250);
      });
      expect(dispatch).toHaveBeenCalledWith({ type: 'tick', nowMs: now, hints: ['far'] });
      expect(screen.getByTestId('lab-waiting')).toHaveTextContent('0 s left');
    });
  });

  it('says what happened to the last trial: right, wrong, or nothing (with the advice given)', () => {
    const state = (t: Trial) => withTrials(t);
    const { rerender } = render(
      <LabTrialPanel state={state(trial())} dispatch={vi.fn()} scanner={scanner()} />,
    );
    expect(
      screen.getByText('Right: A was read in 0.6 s (20.0 px per square).'),
    ).toBeInTheDocument();

    rerender(
      <LabTrialPanel
        state={state(trial({ outcome: 'wrong', expected: 'B', read: 'C' }))}
        dispatch={vi.fn()}
        scanner={scanner()}
      />,
    );
    expect(
      screen.getByText('Wrong letter! The card showed B, the phone read C.'),
    ).toBeInTheDocument();

    rerender(
      <LabTrialPanel
        state={state(
          trial({ outcome: 'none', read: null, readMs: null, moduleSizePx: null, hints: ['far'] }),
        )}
        dispatch={vi.fn()}
        scanner={scanner()}
      />,
    );
    expect(screen.getByText('No reading within 8 s.')).toBeInTheDocument();
    expect(screen.getByText(/too far away/)).toBeInTheDocument();
  });

  it('fills the grid and gives the verdict', () => {
    render(
      <LabTrialPanel
        state={withTrials(
          trial({ id: 1, distanceM: 1, expected: 'A' }),
          trial({ id: 2, distanceM: 1, expected: 'B', outcome: 'none', read: null }),
        )}
        dispatch={vi.fn()}
        scanner={scanner()}
      />,
    );
    const table = screen.getByTestId('lab-table');
    expect(within(table).getByTestId('cell-1-A')).toHaveTextContent('right');
    expect(within(table).getByTestId('cell-1-B')).toHaveTextContent('no reading');
    expect(within(table).getByTestId('cell-2-A')).toHaveTextContent('Not tried yet');
    expect(
      screen.getByText('Not finished: try all four letters at 1, 2, 3 m.'),
    ).toBeInTheDocument();
  });

  it('can undo the last trial or clear them all, and only when there is something to undo', async () => {
    const dispatch = vi.fn();
    const { rerender } = render(
      <LabTrialPanel state={EMPTY_LAB} dispatch={dispatch} scanner={scanner()} />,
    );
    expect(screen.getByRole('button', { name: 'Undo last' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Clear all' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Copy results' })).toBeDisabled();

    rerender(<LabTrialPanel state={withTrials(trial())} dispatch={dispatch} scanner={scanner()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Undo last' }));
    await userEvent.click(screen.getByRole('button', { name: 'Clear all' }));
    expect(dispatch).toHaveBeenNthCalledWith(1, { type: 'undo' });
    expect(dispatch).toHaveBeenNthCalledWith(2, { type: 'clear' });
  });
});

describe('copying the results', () => {
  const state = withTrials(trial());

  it('puts a report with the device and camera details on the clipboard', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText }, userAgent: 'Test Phone' });
    render(
      <LabTrialPanel
        state={state}
        dispatch={vi.fn()}
        scanner={scanner({ boostState: 'failed', boostReason: 'policy says no' })}
        now={() => Date.UTC(2026, 11, 10, 8, 0, 0)}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Copy results' }));
    expect(await screen.findByText('Copied. Paste it into a message.')).toBeInTheDocument();
    const text = String((writeText.mock.calls[0] as unknown[])[0]);
    expect(text).toContain('Time: 2026-12-10T08:00:00.000Z');
    expect(text).toContain('Device: Test Phone');
    expect(text).toContain('Camera: Back Camera (1920×1080 @ 30 fps)');
    expect(text).toContain('Reader: zxing');
    expect(text).toContain('extra clean-up automatic, failed (policy says no)');
    expect(text).toContain('#1 1 m, letter A: read A');
    vi.unstubAllGlobals();
  });

  it('shows the text to copy by hand when the phone will not copy it', async () => {
    vi.stubGlobal('navigator', {
      ...navigator,
      userAgent: 'Test Phone',
      clipboard: { writeText: () => Promise.reject(new Error('denied')) },
    });
    render(<LabTrialPanel state={state} dispatch={vi.fn()} scanner={scanner()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Copy results' }));
    expect(await screen.findByText(/would not copy it/)).toBeInTheDocument();
    const box = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Results to copy' });
    expect(box.value).toContain('Scanner Lab report');
    expect(box.value).toContain('Device: Test Phone');
    vi.unstubAllGlobals();
  });
});

describe('choosing a camera', () => {
  it('is offered when the phone has several, and restarts on the chosen one', async () => {
    vi.stubGlobal('navigator', {
      ...navigator,
      mediaDevices: {
        enumerateDevices: () =>
          Promise.resolve([
            { kind: 'videoinput', deviceId: 'cam-1', label: 'Back Camera' },
            { kind: 'videoinput', deviceId: 'cam-2', label: 'Back Ultra Wide Camera' },
          ]),
      },
    });
    const s = scanner();
    render(<LabTrialPanel state={EMPTY_LAB} dispatch={vi.fn()} scanner={s} />);
    const picker = await screen.findByRole('combobox', { name: 'Camera' });
    expect(picker).toHaveValue('cam-1');
    await userEvent.selectOptions(picker, 'cam-2');
    expect(s.start).toHaveBeenCalledWith({ deviceId: 'cam-2' });
    vi.unstubAllGlobals();
  });

  it('is left out when there is only one', async () => {
    vi.stubGlobal('navigator', {
      ...navigator,
      mediaDevices: {
        enumerateDevices: () =>
          Promise.resolve([{ kind: 'videoinput', deviceId: 'cam-1', label: 'Back Camera' }]),
      },
    });
    render(<LabTrialPanel state={EMPTY_LAB} dispatch={vi.fn()} scanner={scanner()} />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    vi.unstubAllGlobals();
  });
});

describe('with the real reducer', () => {
  /** The panel and the reducer together, the way the Lab page wires them. */
  function Harness({ s }: { s: LabScanner }) {
    const [state, dispatch] = useReducer(labReducer, EMPTY_LAB);
    return (
      <>
        <LabTrialPanel state={state} dispatch={dispatch as (a: LabAction) => void} scanner={s} />
        <button
          type="button"
          onClick={() =>
            dispatch({
              type: 'event',
              event: {
                type: 'steady',
                card: trackedCard('T07', 'steady', 'A', { moduleSizePx: 12 }),
              },
              nowMs: Date.now() + 700,
            })
          }
        >
          card becomes steady
        </button>
      </>
    );
  }

  it('settles a trial when the scanner reports a steady card, then moves on to the next letter', async () => {
    render(<Harness s={scanner()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Read now' }));
    expect(screen.getByTestId('lab-waiting')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'card becomes steady' }));
    expect(screen.queryByTestId('lab-waiting')).not.toBeInTheDocument();
    expect(screen.getByText(/Right: A was read/)).toBeInTheDocument();
    expect(screen.getByTestId('cell-1-A')).toHaveTextContent('right');
    expect(screen.getByLabelText('B')).toBeChecked();
  });
});
