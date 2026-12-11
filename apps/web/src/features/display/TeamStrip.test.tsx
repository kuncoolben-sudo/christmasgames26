import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { displayQuestion, revealOf, scoredTeams } from '../../../test/fixtures';
import { TeamStrip } from './TeamStrip';

function chip(teamNo: number): HTMLElement {
  const found = screen.getAllByTestId('team-chip')[teamNo - 1];
  if (!found) throw new Error(`no chip ${teamNo}`);
  return found;
}

describe('TeamStrip without a question', () => {
  it('shows names and scores only', () => {
    render(<TeamStrip teams={scoredTeams([30])} />);
    expect(chip(1)).toHaveAccessibleName('Team 1: Rudolph, 30 points');
    expect(within(chip(1)).getByText('30 points')).toBeInTheDocument();
    expect(screen.queryByTestId('team-status')).not.toBeInTheDocument();
    expect(screen.queryByTestId('team-sticker')).not.toBeInTheDocument();
  });
});

describe('TeamStrip while answers come in', () => {
  it('ticks each team that has answered, in words and with a mark, and nobody else', () => {
    render(
      <TeamStrip
        teams={scoredTeams([30])}
        question={displayQuestion({ answeredTeamNos: [1, 4] })}
      />,
    );
    expect(chip(1)).toHaveAttribute('data-status', 'answered');
    expect(within(chip(1)).getByTestId('team-status')).toHaveTextContent('Answered');
    expect(within(chip(1)).getByTestId('team-sticker')).toBeInTheDocument();
    expect(chip(1)).toHaveAccessibleName('Team 1: Rudolph, 30 points, Answered');

    expect(chip(4)).toHaveAttribute('data-status', 'answered');
    expect(chip(2)).toHaveAttribute('data-status', 'none-yet');
    expect(within(chip(2)).queryByTestId('team-sticker')).not.toBeInTheDocument();
    expect(within(chip(2)).getByText('0 points')).toBeInTheDocument();
    expect(screen.getAllByTestId('team-sticker')).toHaveLength(2);
  });

  it('keeps the chips in team order whatever order the teams arrive in', () => {
    render(
      <TeamStrip
        teams={[...scoredTeams()].reverse()}
        question={displayQuestion({ answeredTeamNos: [10] })}
      />,
    );
    expect(chip(10)).toHaveAttribute('data-status', 'answered');
    expect(chip(1)).toHaveAttribute('data-status', 'none-yet');
  });
});

describe('TeamStrip after the reveal', () => {
  const question = displayQuestion({
    reveal: revealOf('B', { 1: 'correct', 2: 'wrong', 4: 'correct' }),
  });

  it('shows how each team did: right with its points, wrong, or no answer', () => {
    render(<TeamStrip teams={scoredTeams([40, 0, 0, 10])} question={question} />);
    expect(chip(1)).toHaveAttribute('data-status', 'correct');
    expect(within(chip(1)).getByTestId('team-status')).toHaveTextContent('Correct +10');
    expect(chip(1)).toHaveAccessibleName('Team 1: Rudolph, 40 points, Correct +10');

    expect(chip(2)).toHaveAttribute('data-status', 'wrong');
    expect(within(chip(2)).getByTestId('team-status')).toHaveTextContent('Wrong');

    expect(chip(3)).toHaveAttribute('data-status', 'none');
    expect(within(chip(3)).getByTestId('team-status')).toHaveTextContent('No answer');
    expect(chip(3)).toHaveAccessibleName('Team 3: Dancer, 0 points, No answer');
  });

  it('prints the published score as it is: the strip adds nothing of its own', () => {
    render(<TeamStrip teams={scoredTeams([40, 0, 0, 10])} question={question} />);
    expect(within(chip(1)).getByText('40')).toBeInTheDocument();
    expect(within(chip(4)).getByText('10')).toBeInTheDocument();
  });

  it('gives each kind of result a different mark, so colour is never the only signal', () => {
    render(<TeamStrip teams={scoredTeams()} question={question} />);
    const mark = (teamNo: number): string =>
      within(chip(teamNo)).getByTestId('team-sticker').innerHTML;
    expect(new Set([mark(1), mark(2), mark(3)]).size).toBe(3);
  });
});
