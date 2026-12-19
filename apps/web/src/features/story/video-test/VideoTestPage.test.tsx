import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import VideoTestPage from './VideoTestPage';
import { TEST_FILMS } from './cues';

const TEST_SHOT_STARTS = TEST_FILMS.intro.starts;
const TEST_VIDEO_SRC = TEST_FILMS.intro.src;

function setup(path = '/story-test') {
  const view = render(
    <MemoryRouter initialEntries={[path]}>
      <VideoTestPage />
    </MemoryRouter>,
  );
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

  describe('the ending (?film=ending)', () => {
    it('plays the ending video with the ending captions', () => {
      const { video, at } = setup('/story-test?film=ending');
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Ending video test');
      expect(video.getAttribute('src')).toBe(TEST_FILMS.ending.src);
      at(1);
      expect(screen.getByTestId('test-caption').dataset.shot).toBe('beaten');
      at(24);
      expect(screen.getByTestId('test-caption').dataset.shot).toBe('heart');
      expect(screen.getByText("The Grinch's heart grows three sizes!")).toBeInTheDocument();
      at(51);
      expect(screen.getByTestId('test-caption').dataset.shot).toBe('merry-christmas');
    });

    it('jumps to the ending shots and links to the 3D ending', async () => {
      const { video } = setup('/story-test?film=ending');
      await userEvent.click(screen.getByRole('button', { name: /^6\. / }));
      expect(video.currentTime).toBe(TEST_FILMS.ending.starts[5]);
      expect(screen.getByRole('link', { name: 'the original 3D ending' })).toHaveAttribute(
        'href',
        '/story?film=ending&play=1',
      );
    });

    it('switches between the opening and the ending', async () => {
      setup();
      const films = screen.getByRole('navigation', { name: 'Films' });
      expect(within(films).getByRole('link', { name: 'Opening' })).toHaveAttribute(
        'aria-current',
        'page',
      );
      await userEvent.click(within(films).getByRole('link', { name: 'Ending' }));
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Ending video test');
      expect(screen.getByTestId('test-video').getAttribute('src')).toBe(TEST_FILMS.ending.src);
    });
  });

  describe("game 2's videos (only on this page)", () => {
    it('plays the New Year opening with its captions and links to its 3D film', () => {
      const { video, at } = setup('/story-test?film=new-year-intro');
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
        'New Year opening video test',
      );
      expect(video.getAttribute('src')).toBe('/story/new-year-intro.mp4');
      at(1);
      expect(screen.getByTestId('test-caption').dataset.shot).toBe('town');
      expect(
        screen.getByText("It is New Year's Eve. The whole block town is waiting for midnight!"),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('link', { name: 'the original 3D new year opening' }),
      ).toHaveAttribute('href', '/story?game=new_year&film=intro&play=1');
    });

    it('switches to the New Year ending', async () => {
      setup();
      const films = screen.getByRole('navigation', { name: 'Films' });
      await userEvent.click(within(films).getByRole('link', { name: 'New Year ending' }));
      expect(screen.getByTestId('test-video').getAttribute('src')).toBe(
        '/story/new-year-ending.mp4',
      );
    });
  });
});
