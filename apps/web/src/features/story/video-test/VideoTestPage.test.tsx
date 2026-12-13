import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import VideoTestPage from './VideoTestPage';
import { TEST_SHOT_STARTS, TEST_VIDEO_SRC } from './cues';

function setup() {
  const view = render(<VideoTestPage />);
  const video = screen.getByTestId<HTMLVideoElement>('test-video');
  let current = 0;
  Object.defineProperty(video, 'currentTime', {
    configurable: true,
    get: () => current,
    set: (value: number) => {
      current = value;
    },
  });
  const play = vi.fn(() => Promise.resolve());
  Object.defineProperty(video, 'play', { configurable: true, value: play });
  const at = (seconds: number) => {
    act(() => {
      current = seconds;
      fireEvent.timeUpdate(video);
    });
  };
  return { ...view, video, at, play };
}

describe('VideoTestPage', () => {
  it('plays the test video, with no caption before the first line', () => {
    const { video } = setup();
    expect(video.getAttribute('src')).toBe(TEST_VIDEO_SRC);
    expect(screen.queryByTestId('test-caption')).toBeNull();
  });

  it("shows each shot's caption in English and Thai as the video reaches it", () => {
    const { at } = setup();
    at(1);
    expect(screen.getByTestId('test-caption').dataset.shot).toBe('village');
    expect(screen.getByText('It is Christmas Eve. Every present is ready!')).toBeInTheDocument();
    expect(screen.getByText('คืนก่อนวันคริสต์มาส ของขวัญทุกชิ้นพร้อมแล้ว!')).toBeInTheDocument();
    at(22);
    expect(screen.getByTestId('test-caption').dataset.shot).toBe('trap');
  });

  it('hides the captions when asked', async () => {
    const { at } = setup();
    at(1);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Show the captions' }));
    expect(screen.queryByTestId('test-caption')).toBeNull();
  });

  it('jumps to a shot and plays from there', async () => {
    const { video, play } = setup();
    await userEvent.click(screen.getByRole('button', { name: /^4\. / }));
    expect(video.currentTime).toBe(TEST_SHOT_STARTS[3]);
    expect(play).toHaveBeenCalled();
  });

  it('marks the shot the video is in', () => {
    const { at } = setup();
    at(31);
    expect(screen.getByRole('button', { name: /^5\. / })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('button', { name: /^1\. / })).not.toHaveAttribute('aria-current');
  });

  it('links to the 3D opening the game uses, to compare', () => {
    setup();
    expect(screen.getByRole('link', { name: 'the original 3D opening' })).toHaveAttribute(
      'href',
      '/story?film=intro&play=1',
    );
  });

  it('says so when the video cannot be loaded', () => {
    const { video } = setup();
    act(() => {
      fireEvent.error(video);
    });
    expect(screen.getByRole('alert')).toHaveTextContent('could not be loaded');
  });
});
