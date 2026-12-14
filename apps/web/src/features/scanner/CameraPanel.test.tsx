import type { ScanSubmitRequest, ScannerView } from '@reindeer/shared';
import { encodeCardPayload } from '@reindeer/shared';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeWorker, ManualScheduler, fakeCamera, flush } from '../../../test/scan-fakes';
import { analysis, detection } from '../../../test/scan-fixtures';
import { flow, questionFlow, scannerView } from '../../../test/fixtures';
import type { SubmitAnswerResult } from '../../lib/realtime';
import { CameraPanel } from './CameraPanel';
import type { FrameGrabber } from './pipeline/frame-grabber';
import type { SubmitAnswer } from './use-answer-submission';

const NOW = new Date('2026-12-10T08:00:00.000Z');

const grabber: FrameGrabber = {
  grab: () => ({ width: 16, height: 9, pixels: new ArrayBuffer(16 * 9 * 4) }),
};

const CUPID = { teamNo: 7, name: 'Cupid', emoji: '💘', color: '#4361ee' };

function accepted(option: 'A' | 'B' | 'C' | 'D'): SubmitAnswerResult {
  return { ok: true, team: CUPID, option };
}

beforeEach(() => {
  // `capturedAt` is the phone clock; pin it so it can be compared. Timers stay real for user-event.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** The panel on a phone whose camera and card reader are played by the test. */
function mount(options: { view?: ScannerView; submit?: SubmitAnswer } = {}) {
  const view = options.view ?? scannerView({ flow: questionFlow('open'), acceptingAnswers: true });
  const submit = vi.fn<SubmitAnswer>(options.submit ?? (async () => accepted('C')));
  const workers: FakeWorker[] = [];
  const scheduler = new ManualScheduler();
  const clock = { now: 1_000 };
  const camera = fakeCamera();

  const props = (current: ScannerView) => ({
    teams: current.teams,
    answering: { view: current, submit },
    scannerOptions: {
      createWorker: () => {
        const worker = new FakeWorker();
        workers.push(worker);
        return worker;
      },
      createGrabber: () => grabber,
      getEnvironment: () => camera.environment,
      scheduler,
      now: () => clock.now,
    },
  });
  const utils = render(<CameraPanel {...props(view)} />);

  const worker = (): FakeWorker => {
    const found = workers.at(-1);
    if (!found) throw new Error('no worker yet');
    return found;
  };
  return {
    ...utils,
    submit,
    /** The teacher moves the game on: the phone gets a new view. */
    setView: (next: ScannerView) => utils.rerender(<CameraPanel {...props(next)} />),
    /** Taps "Start camera" and lets the camera and the card reader open. */
    async startCamera(start: { showLetters?: boolean } = {}) {
      await userEvent.click(screen.getByRole('button', { name: 'Start camera' }));
      await act(async () => {
        await flush();
        worker().reply({ type: 'ready', decoder: 'zxing' });
        await flush();
      });
      // The letters start hidden in the game; these tests are about which letter is sent, so they show them.
      if (start.showLetters !== false) {
        await userEvent.click(screen.getByRole('button', { name: 'Show answers' }));
      }
    },
    /** One look at the picture, with what the camera "saw" in it. */
    async look(seen = analysis()) {
      clock.now += 100;
      await act(async () => {
        await scheduler.tick();
      });
      await act(async () => {
        worker().reply({ type: 'result', id: worker().lastFrame().id, analysis: seen });
        await flush();
      });
    },
    /** The same card, in the same place, for `count` looks: long enough to count as steady. */
    async hold(cardCode: string, option: 'A' | 'B' | 'C' | 'D', count = 6, angleDeg?: number) {
      for (let i = 0; i < count; i += 1) {
        await this.look(
          analysis([detection(cardCode, option, angleDeg === undefined ? {} : { angleDeg })]),
        );
      }
    },
  };
}

describe('while answers are open', () => {
  it('sends a card by itself once it holds still on a letter, with how the reader saw it', async () => {
    const s = mount();
    await s.startCamera();
    expect(s.submit).not.toHaveBeenCalled();

    await s.hold('T07', 'C', 6, 178.64);

    expect(s.submit).toHaveBeenCalledTimes(1);
    const request = s.submit.mock.calls[0]?.[0] as ScanSubmitRequest;
    expect(request.payload).toBe(encodeCardPayload('T07'));
    expect(request.option).toBe('C');
    expect(request.meta).toEqual({
      capturedAt: NOW.getTime(),
      frameId: expect.any(Number),
      angleDeg: 178.6,
    });
    // The frame number is the one the card became steady on (the reader's own counter), not a stale one.
    expect(request.meta?.frameId).toBeGreaterThanOrEqual(3);

    expect(await screen.findByTestId('answer-line-7')).toHaveTextContent('Sent C');
    expect(screen.getByTestId('answer-note')).toHaveTextContent('Team 7 Cupid: answer C sent.');
  });

  it('does not send a card that is only passing through a letter', async () => {
    const s = mount();
    await s.startCamera();
    await s.hold('T07', 'B', 2);
    await s.hold('T07', 'C', 1);
    expect(s.submit).not.toHaveBeenCalled();
    expect(screen.queryByTestId('answer-line-7')).not.toBeInTheDocument();
  });

  it('sends each team once, even when its card keeps being read', async () => {
    const s = mount();
    await s.startCamera();
    await s.hold('T07', 'C', 14);
    expect(s.submit).toHaveBeenCalledTimes(1);
  });

  it('sends several teams, each with its own card', async () => {
    const s = mount({
      submit: async (request) => ({
        ok: true,
        team: { ...CUPID, teamNo: Number(request.payload.slice(5, 7)) },
        option: request.option,
      }),
    });
    await s.startCamera();
    for (let i = 0; i < 6; i += 1) {
      await s.look(analysis([detection('T02', 'A'), detection('T09', 'D')]));
    }
    const sent = s.submit.mock.calls.map(([request]) => [request.payload, request.option]);
    expect(sent).toEqual(
      expect.arrayContaining([
        [encodeCardPayload('T02'), 'A'],
        [encodeCardPayload('T09'), 'D'],
      ]),
    );
    expect(sent).toHaveLength(2);
  });

  it('says so in words when the team had already answered, and keeps the first letter', async () => {
    const s = mount({
      submit: async () => ({
        ok: false,
        error: { code: 'DUPLICATE_ANSWER', message: 'already' },
        team: CUPID,
        recordedOption: 'A',
      }),
    });
    await s.startCamera();
    await s.hold('T07', 'C');
    expect(await screen.findByTestId('answer-line-7')).toHaveTextContent('Already A');
    expect(screen.getByTestId('answer-note')).toHaveTextContent(
      'Team 7 Cupid has already answered (A). The first answer counts.',
    );
  });

  it('keeps the card as it is when the connection is lost, and sends it again on a tap', async () => {
    const results: SubmitAnswerResult[] = [
      { ok: false, error: { code: 'OFFLINE', message: 'offline' } },
      accepted('C'),
    ];
    const s = mount({ submit: async () => results.shift() ?? accepted('C') });
    await s.startCamera();
    await s.hold('T07', 'C');

    expect(await screen.findByTestId('answer-line-7')).toHaveTextContent('Not sent');
    expect(screen.getByTestId('answer-note')).toHaveTextContent(/was not sent/);

    await userEvent.click(
      screen.getByRole('button', { name: 'Team 7 Cupid: answer C was not sent. Send it again' }),
    );
    expect(await screen.findByTestId('answer-line-7')).toHaveTextContent('Sent C');
    expect(s.submit).toHaveBeenCalledTimes(2);
  });

  it('counts the teams that have answered, from the game and not from this phone', async () => {
    const s = mount();
    await s.startCamera();
    await s.look();
    expect(screen.getByTestId('answered-summary')).toHaveTextContent('0 of 10 teams have answered');

    s.setView(
      scannerView({
        flow: questionFlow('open'),
        acceptingAnswers: true,
        answeredTeamIds: ['team-2', 'team-5'],
      }),
    );
    expect(screen.getByTestId('answered-summary')).toHaveTextContent('2 of 10 teams have answered');
  });
});

describe('when a card was already held before the question opened', () => {
  it('is not sent by itself (its letter may be left over), but a tap on the tile sends it', async () => {
    const s = mount({ view: scannerView({ flow: questionFlow('presenting') }) });
    await s.startCamera();
    await s.hold('T07', 'C');
    expect(s.submit).not.toHaveBeenCalled();
    // Answers are not open yet: nothing invites a tap.
    expect(screen.queryByRole('button', { name: /send answer/ })).not.toBeInTheDocument();

    s.setView(scannerView({ flow: questionFlow('open'), acceptingAnswers: true }));
    expect(s.submit).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Team 7 Cupid: send answer C' }));

    expect(s.submit).toHaveBeenCalledTimes(1);
    const request = s.submit.mock.calls[0]?.[0] as ScanSubmitRequest;
    expect(request).toMatchObject({ payload: encodeCardPayload('T07'), option: 'C' });
    expect(request.meta?.capturedAt).toBe(NOW.getTime());
    expect(await screen.findByTestId('answer-line-7')).toHaveTextContent('Sent C');
  });
});

describe('when the teacher lets a team answer again', () => {
  const answeredView = scannerView({
    flow: questionFlow('closed'),
    acceptingAnswers: false,
    answeredTeamIds: ['team-7'],
  });

  it('sends the new letter the card is turned to, and forgets the old one', async () => {
    let sync: (view: ScannerView) => void = () => undefined;
    let sends = 0;
    const s = mount({
      submit: async (request) => {
        sends += 1;
        // The game announces its new state before it answers (the broadcast happens inside the answer handling), so
        // the phone already sees the team as answered, no longer reopened, when the verdict arrives.
        if (sends === 2) sync(answeredView);
        return accepted(request.option);
      },
    });
    sync = s.setView;
    await s.startCamera();
    await s.hold('T07', 'C');
    expect(await screen.findByTestId('answer-line-7')).toHaveTextContent('Sent C');

    // The teacher closes the question, then lets the team answer again.
    s.setView(answeredView);
    // This phone sent it, so the tile keeps saying which letter (a team the phone did not send for says "Answered").
    expect(screen.getByTestId('answer-line-7')).toHaveTextContent('Sent C');

    s.setView(
      scannerView({
        flow: questionFlow('closed'),
        acceptingAnswers: false,
        reopenedTeamIds: ['team-7'],
      }),
    );
    // The old answer no longer exists on the server, so the tile must not keep showing it.
    expect(screen.getByTestId('answer-line-7')).toHaveTextContent('Answer again');

    await s.hold('T07', 'B', 8);
    expect(s.submit).toHaveBeenCalledTimes(2);
    expect(s.submit.mock.calls[1]?.[0]).toMatchObject({ option: 'B' });
    expect(await screen.findByTestId('answer-line-7')).toHaveTextContent('Sent B');
    expect(screen.getByTestId('answer-note')).toHaveTextContent('Team 7 Cupid: answer B sent.');
  });
});

describe('between questions', () => {
  it('forgets what was sent for the last question', async () => {
    const s = mount();
    await s.startCamera();
    await s.hold('T07', 'C');
    expect(await screen.findByTestId('answer-line-7')).toHaveTextContent('Sent C');

    s.setView(
      scannerView({
        flow: flow({
          phase: 'emoji_question',
          question: { activity: 'emoji_challenge', index: 1, total: 10, status: 'presenting' },
        }),
      }),
    );
    expect(screen.queryByTestId('answer-line-7')).not.toBeInTheDocument();
    expect(screen.queryByTestId('answer-note')).not.toBeInTheDocument();
  });

  it('keeps the card readings but sends nothing while no question is on the screen', async () => {
    const s = mount({ view: scannerView({ flow: flow() }) });
    await s.startCamera();
    await s.hold('T07', 'C');
    expect(s.submit).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Team 7 Cupid: answer C')).toBeInTheDocument();
    expect(screen.queryByTestId('answered-summary')).not.toBeInTheDocument();
  });
});

describe('the full-screen camera', () => {
  it('fills the screen while live, and goes back into its card when stopped', async () => {
    const panel = mount();
    expect(screen.getByTestId('camera-stage')).toHaveAttribute('data-fullscreen', 'false');
    await panel.startCamera();
    expect(screen.getByTestId('camera-stage')).toHaveAttribute('data-fullscreen', 'true');
    expect(screen.getAllByRole('button', { name: 'Stop camera' })).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: 'Stop camera' }));
    expect(screen.getByTestId('camera-stage')).toHaveAttribute('data-fullscreen', 'false');
    expect(screen.getByRole('button', { name: 'Start camera' })).toBeInTheDocument();
  });

  it('hides the letters at first: a tile says a card is read and that it was sent, never which letter', async () => {
    const panel = mount();
    await panel.startCamera({ showLetters: false });
    expect(screen.getByTestId('team-readings')).toHaveAttribute('data-letters', 'hidden');
    await panel.hold('T07', 'C');
    expect(panel.submit).toHaveBeenCalledTimes(1);
    expect(await screen.findByTestId('answer-line-7')).toHaveTextContent('Answered');
    expect(screen.getByTestId('answer-note')).toHaveTextContent('Team 7 Cupid: answer sent.');
    const tile = screen.getByTestId('reading-7');
    expect(tile).not.toHaveTextContent('C');
    expect(tile.getAttribute('aria-label') ?? '').not.toMatch(/\bC\b/);
    expect(screen.getByTestId('card-overlay')).not.toHaveTextContent('C');

    // The teacher shows them; the same tile now names the letter, and the switch says it can hide them again.
    await userEvent.click(screen.getByRole('button', { name: 'Show answers' }));
    expect(screen.getByTestId('team-readings')).toHaveAttribute('data-letters', 'shown');
    expect(screen.getByTestId('answer-line-7')).toHaveTextContent('Sent C');
    expect(screen.getByRole('button', { name: 'Hide answers' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });
});
