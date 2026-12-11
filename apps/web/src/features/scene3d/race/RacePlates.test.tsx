import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { displayView, raceView, scoredTeams } from '../../../../test/fixtures';
import { buildLanes } from './lanes';
import { RacePlates } from './RacePlates';

function plates(scores: readonly number[], to: readonly number[]) {
  const view = displayView({
    teams: scoredTeams(scores),
    race: raceView({ legs: 1, runningLeg: 1, to, from: to }),
  });
  const lanes = buildLanes(view);
  const rows = lanes.map((lane) => 4 + lane.lane * 9);
  render(<RacePlates lanes={lanes} rows={rows} pitch={9} canvasHeight={800} widthPercent={13.4} />);
  return screen.getAllByTestId('race-plate');
}

describe('RacePlates', () => {
  it('has one plate for each team, in lane order, with its name and points', () => {
    const items = plates([30, 20, 10], [12, 8, 4]);
    expect(items).toHaveLength(10);
    expect(items.map((item) => item.getAttribute('aria-label'))).toEqual([
      'Rudolph, 30 points, First place',
      'Dasher, 20 points, Second place',
      'Dancer, 10 points, Third place',
      'Prancer, 0 points',
      'Vixen, 0 points',
      'Comet, 0 points',
      'Cupid, 0 points',
      'Donner, 0 points',
      'Blitzen, 0 points',
      'Holly, 0 points',
    ]);
  });

  it('puts a medal on the top three — a number as well as a colour — and none on the others', () => {
    const items = plates([30, 20, 10, 5], [12, 8, 4, 2]);
    const medals = screen.getAllByTestId('race-medal');
    expect(medals.map((medal) => medal.textContent)).toEqual(['1', '2', '3']);
    expect(within(items[0] as HTMLElement).getByTestId('race-medal')).toHaveTextContent('1');
    expect(within(items[3] as HTMLElement).queryByTestId('race-medal')).not.toBeInTheDocument();
  });

  it('gives no medal to a team without points, however it ranks', () => {
    plates([0, 0, 0], []);
    expect(screen.queryByTestId('race-medal')).not.toBeInTheDocument();
  });

  it('lets teams on equal points share the medal', () => {
    plates([30, 30, 10], [12, 12, 4]);
    expect(screen.getAllByTestId('race-medal').map((medal) => medal.textContent)).toEqual([
      '1',
      '1',
      '3',
    ]);
  });

  it('places each plate level with its lane, in the colour of its team', () => {
    const items = plates([30], [12]);
    expect(items[0]?.style.top).toBe('4%');
    expect(items[1]?.style.top).toBe('13%');
    expect(items[0]?.style.borderColor).not.toBe('');
  });

  it('writes a long team name in full — smaller and on up to two lines — rather than cutting it off', () => {
    const view = displayView({
      teams: scoredTeams([30]).map((team, index) =>
        index === 0 ? { ...team, name: 'The Merry Reindeer Team' } : team,
      ),
      race: raceView({ legs: 1, runningLeg: 1, to: [12], from: [12] }),
    });
    const lanes = buildLanes(view);
    render(
      <RacePlates
        lanes={lanes}
        rows={lanes.map((lane) => 4 + lane.lane * 9)}
        pitch={9}
        canvasHeight={800}
        widthPercent={13.4}
      />,
    );
    const [long, short] = screen.getAllByTestId('race-plate');
    const longName = within(long as HTMLElement).getByText('The Merry Reindeer Team');
    const shortName = within(short as HTMLElement).getByText('Dasher');
    expect(longName.className).toContain('line-clamp-2');
    expect(longName.className).not.toContain('truncate');
    expect(Number.parseFloat(longName.style.fontSize)).toBeLessThan(
      Number.parseFloat(shortName.style.fontSize),
    );
    expect(long?.getAttribute('aria-label')).toBe(
      'The Merry Reindeer Team, 30 points, First place',
    );
  });

  it("keeps the printed text out of the accessibility tree: the plate's own label says it all", () => {
    const items = plates([30], [12]);
    for (const child of Array.from((items[0] as HTMLElement).children)) {
      expect(child).toHaveAttribute('aria-hidden', 'true');
    }
  });
});
