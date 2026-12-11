import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { displayView, raceView, scoredTeams } from '../../../../test/fixtures';
import { podiumAwards } from './podium-awards';
import { PodiumAwards } from './PodiumAwards';

describe('podiumAwards', () => {
  it('says each award in words from the published race view, with the names of the winners', () => {
    const view = displayView({
      teams: scoredTeams([10]),
      race: raceView({
        awards: [
          { activity: 'emoji_challenge', teamIds: ['team-5'], rightAnswers: 9 },
          { activity: 'picture_quiz', teamIds: ['team-3', 'team-8'], rightAnswers: 8 },
          { activity: 'boss_battle', teamIds: ['team-1', 'team-2', 'team-4'], rightAnswers: 5 },
        ],
      }),
    });
    expect(podiumAwards(view)).toEqual([
      'Emoji Master: Vixen (9 right)',
      'Picture Pro: Dancer and Donner (8 right)',
      'Boss Buster: Rudolph, Dasher and Prancer (5 right)',
    ]);
  });

  it('has nothing to say when nobody earned an award', () => {
    expect(podiumAwards(displayView())).toEqual([]);
  });
});

describe('PodiumAwards', () => {
  it('shows one pill for each award, in a list a screen reader can name', () => {
    render(
      <PodiumAwards lines={['Emoji Master: Vixen (9 right)', 'Boss Buster: Rudolph (5 right)']} />,
    );
    expect(screen.getByRole('list', { name: 'Awards' })).toBeInTheDocument();
    expect(screen.getAllByTestId('podium-award').map((pill) => pill.textContent)).toEqual([
      'Emoji Master: Vixen (9 right)',
      'Boss Buster: Rudolph (5 right)',
    ]);
  });

  it('shows nothing without awards', () => {
    const { container } = render(<PodiumAwards lines={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
