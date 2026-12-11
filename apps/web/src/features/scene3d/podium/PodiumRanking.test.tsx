import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { PodiumTeam } from './podium-layout';
import { PodiumRanking } from './PodiumRanking';

function team(no: number, name: string, score: number, rank: number): PodiumTeam {
  return { teamId: `team-${no}`, teamNo: no, name, color: '#d33', emoji: '⭐', score, rank };
}

const TEAMS = [
  team(5, 'Vixen', 200, 1),
  team(3, 'Dancer', 150, 2),
  team(8, 'Donner', 150, 2),
  team(1, 'Rudolph', 90, 4),
  team(2, 'Dasher', 0, 5),
];

describe('PodiumRanking', () => {
  it('lists every team in the order it is given, best first, with its place, name and points', () => {
    render(<PodiumRanking teams={TEAMS} />);
    const rows = screen.getAllByTestId('podium-row');
    expect(rows).toHaveLength(5);
    expect(rows[0]).toHaveAccessibleName('1. Vixen: 200 points');
    expect(rows[1]).toHaveAccessibleName('2. Dancer: 150 points');
    expect(rows[2]).toHaveAccessibleName('2. Donner: 150 points');
    expect(rows[3]).toHaveAccessibleName('4. Rudolph: 90 points');
    expect(rows[4]).toHaveAccessibleName('5. Dasher: 0 points');
  });

  it('shares a place between teams on equal points', () => {
    render(<PodiumRanking teams={TEAMS} />);
    const places = screen.getAllByTestId('podium-place').map((place) => place.textContent);
    expect(places).toEqual(['1', '2', '2', '4', '5']);
  });

  it('is a labelled list for a screen reader', () => {
    render(<PodiumRanking teams={TEAMS} />);
    expect(screen.getByRole('region', { name: 'Final ranking' })).toBeInTheDocument();
    expect(within(screen.getByRole('list')).getAllByRole('listitem')).toHaveLength(5);
  });

  it('marks the top three with a medal colour and the others plainly', () => {
    render(<PodiumRanking teams={TEAMS} />);
    const places = screen.getAllByTestId('podium-place');
    expect(places[0]).toHaveClass('bg-gold-400');
    expect(places[1]).toHaveClass('bg-silver-300');
    expect(places[3]).not.toHaveClass('bg-gold-400', 'bg-silver-300', 'bg-bronze-400');
    // Whatever the colour, the number is on it.
    for (const place of places) expect(place.textContent).toMatch(/^\d+$/);
  });

  it('gives no medal to a team without points', () => {
    render(<PodiumRanking teams={[team(1, 'Rudolph', 0, 1)]} />);
    expect(screen.getByTestId('podium-place')).not.toHaveClass('bg-gold-400');
  });

  it('shows no places when nobody scored, as everybody would be first', () => {
    render(<PodiumRanking teams={[team(1, 'Rudolph', 0, 1), team(2, 'Dasher', 0, 1)]} nobody />);
    expect(screen.getAllByTestId('podium-place').map((place) => place.textContent)).toEqual([
      '–',
      '–',
    ]);
    expect(screen.getAllByTestId('podium-row')[0]).toHaveAccessibleName('Rudolph: 0 points');
  });
});
