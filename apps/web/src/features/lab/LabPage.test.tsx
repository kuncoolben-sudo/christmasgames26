import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeWorker, ManualScheduler, fakeCamera, flush } from '../../../test/scan-fakes';
import { analysis, detection } from '../../../test/scan-fixtures';
import type { FrameGrabber } from '../scanner/pipeline/frame-grabber';
import LabPage from './LabPage';

const grabber: FrameGrabber = {
  grab: () => ({ width: 16, height: 9, pixels: new ArrayBuffer(16 * 9 * 4) }),
};

beforeEach(() => {
  // jsdom has no media playback.
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve());
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('the page', () => {
  it('explains the test and offers to start the camera, with nothing running yet', () => {
    const camera = fakeCamera();
    render(<LabPage homeHref="/" scannerOptions={{ getEnvironment: () => camera.environment }} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Scanner Lab' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'How to test' })).toBeInTheDocument();
    expect(screen.getAllByRole('listitem').length).toBeGreaterThanOrEqual(4);
    expect(screen.getByRole('link', { name: /back/i })).toHaveAttribute('href', '/');
    expect(screen.getByRole('button', { name: 'Start camera' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Read now' })).not.toBeInTheDocument();
    expect(camera.getUserMedia).not.toHaveBeenCalled();
  });

  it('has no way back when it is the only page (the stand-alone Lab)', () => {
    render(<LabPage />);
    expect(screen.queryByRole('link', { name: /back/i })).not.toBeInTheDocument();
  });
});

describe('a distance trial, from the tap on "Start camera" to the verdict', () => {
  it('reads the letter the card is turned to and records it against the one that was expected', async () => {
    const camera = fakeCamera();
    const worker = new FakeWorker();
    const scheduler = new ManualScheduler();
    const clock = { now: 1_000 };
    render(
      <LabPage
        scannerOptions={{
          createWorker: () => worker,
          createGrabber: () => grabber,
          getEnvironment: () => camera.environment,
          scheduler,
          now: () => clock.now,
        }}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Start camera' }));
    await act(async () => {
      worker.reply({ type: 'ready', decoder: 'zxing' });
      await flush();
    });
    expect(await screen.findByRole('button', { name: 'Read now' })).toBeInTheDocument();

    // The trial: 1 m, letter A (the first suggestion). The card is turned to A, as asked.
    await userEvent.click(screen.getByRole('button', { name: 'Read now' }));
    expect(screen.getByTestId('lab-waiting')).toBeInTheDocument();

    // A card must read the same several times, for a moment, before it counts: five looks, 100 ms apart.
    for (let look = 0; look < 5; look += 1) {
      clock.now += 100;
      await act(async () => {
        await scheduler.tick();
      });
      await act(async () => {
        worker.reply({
          type: 'result',
          id: worker.lastFrame().id,
          analysis: analysis([detection('T07', 'A')]),
        });
        await flush();
      });
    }

    expect(screen.queryByTestId('lab-waiting')).not.toBeInTheDocument();
    expect(screen.getByText(/Right: A was read/)).toBeInTheDocument();
    expect(screen.getByTestId('cell-1-A')).toHaveTextContent('right');
    // Team 7's tile in the readings shows the same letter.
    expect(screen.getByLabelText('Team 7 Team 7: answer A')).toBeInTheDocument();
    // The next trial is suggested: still 1 m, next letter.
    expect(screen.getByLabelText('B')).toBeChecked();
  });
});
