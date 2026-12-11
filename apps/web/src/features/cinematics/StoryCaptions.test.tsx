import { act, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { StoryCaptions } from './StoryCaptions';
import { StoryClock } from './clock';
import { StoryDirector, type StoryAudio } from './director';
import type { CinematicScript } from './script';

const SCRIPT: CinematicScript = {
  id: 'intro',
  shots: [
    {
      id: 'one',
      summary: 'one',
      seconds: 4,
      still: 1,
      captions: [
        { at: 0.2, caption: { en: 'It is Christmas Eve.', th: 'คืนก่อนวันคริสต์มาส' } },
        { at: 2, caption: { en: 'Santa sets off.', th: 'ซานต้าออกเดินทาง' } },
      ],
      sounds: [],
    },
  ],
};

function film() {
  let now = 0;
  const audio = {
    playCue: vi.fn<StoryAudio['playCue']>(),
    stopCue: vi.fn<StoryAudio['stopCue']>(),
    startMusic: vi.fn<StoryAudio['startMusic']>(),
  };
  const director = new StoryDirector(SCRIPT, audio, new StoryClock(() => now));
  return {
    director,
    advance: (seconds: number) => {
      now += seconds * 1000;
      act(() => director.update());
    },
  };
}

describe('StoryCaptions', () => {
  it('is an empty, labelled region with no film', () => {
    render(<StoryCaptions director={null} />);
    const region = screen.getByRole('region', { name: /story/i });
    expect(region).toHaveAttribute('data-caption', '');
    expect(region).toHaveAttribute('data-shot', '');
    expect(region).toHaveTextContent('');
  });

  it('shows nothing before the first caption, then the English line with the Thai line under it', () => {
    const { director, advance } = film();
    render(<StoryCaptions director={director} />);
    act(() => director.start());
    expect(screen.queryByText('It is Christmas Eve.')).toBeNull();
    advance(0.5);
    const english = screen.getByText('It is Christmas Eve.');
    const thai = screen.getByText('คืนก่อนวันคริสต์มาส');
    expect(english).toHaveAttribute('lang', 'en');
    expect(thai).toHaveAttribute('lang', 'th');
    expect(screen.getByRole('region', { name: /story/i })).toHaveAttribute('data-shot', 'one');
  });

  it('moves on to the next caption and drops the old one', () => {
    const { director, advance } = film();
    render(<StoryCaptions director={director} />);
    act(() => director.start());
    advance(0.5);
    advance(2);
    expect(screen.getByText('Santa sets off.')).toBeInTheDocument();
    expect(screen.queryByText('It is Christmas Eve.')).toBeNull();
  });

  it('says when the film has finished and keeps the last caption up', () => {
    const { director, advance } = film();
    render(<StoryCaptions director={director} />);
    act(() => director.start());
    advance(2.5);
    advance(5);
    const region = screen.getByRole('region', { name: /story/i });
    expect(region).toHaveAttribute('data-finished', 'true');
    expect(screen.getByText('Santa sets off.')).toBeInTheDocument();
  });
});
