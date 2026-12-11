import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { trackedCard } from '../../../test/scan-fixtures';
import { TeamReadings, type AnswerTiles, type TeamInfo } from './TeamReadings';
import type { Submission } from './use-answer-submission';

const NAMES = [
  'Rudolph',
  'Dasher',
  'Dancer',
  'Prancer',
  'Vixen',
  'Comet',
  'Cupid',
  'Donner',
  'Blitzen',
  'Holly',
];
const TEAMS: TeamInfo[] = NAMES.map((name, i) => ({
  teamNo: i + 1,
  name,
  emoji: '⭐',
  color: '#d94b8c',
}));

interface TileOptions {
  submissions?: Record<number, Submission>;
  answered?: number[];
  reopened?: number[];
  /** Defaults to every team: the game is taking answers. */
  canAnswer?: number[];
}

function tiles(options: TileOptions = {}, onSend = vi.fn()): AnswerTiles {
  return {
    submissions: new Map(
      Object.entries(options.submissions ?? {}).map(([no, submission]) => [Number(no), submission]),
    ),
    answered: new Set(options.answered ?? []),
    reopened: new Set(options.reopened ?? []),
    canAnswer: new Set(options.canAnswer ?? TEAMS.map((team) => team.teamNo)),
    onSend,
  };
}

const CUPID_C = trackedCard('T07', 'steady', 'C');

function tile(teamNo: number): HTMLElement {
  return screen.getByTestId(`reading-${teamNo}`);
}

describe('without answers (the Scanner Lab)', () => {
  it('only shows what the cards say: no status lines, no buttons', () => {
    render(<TeamReadings teams={TEAMS} cards={[CUPID_C]} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByTestId('answer-line-7')).not.toBeInTheDocument();
    expect(tile(7)).toHaveAttribute('data-answer', 'none');
    expect(screen.getByLabelText('Team 7 Cupid: answer C')).toBeInTheDocument();
  });

  it('says which letter a card is steady on, and nothing while it is not', () => {
    render(
      <TeamReadings
        teams={TEAMS}
        cards={[
          CUPID_C,
          trackedCard('T03', 'settling', 'B'),
          trackedCard('T05', 'steady', 'D', { visible: false }),
        ]}
      />,
    );
    expect(tile(7)).toHaveAttribute('data-letter', 'C');
    expect(tile(3)).toHaveAttribute('data-letter', '');
    expect(tile(5)).toHaveAttribute('data-letter', '');
    expect(tile(1)).toHaveAttribute('data-letter', '');
  });

  it('lists the teams in team order whatever order they arrive in', () => {
    render(<TeamReadings teams={[...TEAMS].reverse()} cards={[]} />);
    const order = screen.getAllByRole('listitem').map((li) => li.getAttribute('data-testid'));
    expect(order).toEqual(TEAMS.map((team) => `reading-${team.teamNo}`));
  });
});

describe('a card that holds still while the game takes answers', () => {
  it('invites a tap, and a tap sends exactly what the card shows', async () => {
    const onSend = vi.fn();
    render(<TeamReadings teams={TEAMS} cards={[CUPID_C]} answering={tiles({}, onSend)} />);

    const button = screen.getByRole('button', { name: 'Team 7 Cupid: send answer C' });
    expect(screen.getByTestId('answer-line-7')).toHaveTextContent('Tap to send');
    await userEvent.click(button);
    expect(onSend).toHaveBeenCalledExactlyOnceWith({ cardCode: 'T07', teamNo: 7, option: 'C' });
  });

  it('is the only tile with a button: teams with no card have nothing to send', () => {
    render(<TeamReadings teams={TEAMS} cards={[CUPID_C]} answering={tiles()} />);
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(within(tile(7)).getByRole('button')).toBeInTheDocument();
    expect(within(tile(3)).queryByRole('button')).not.toBeInTheDocument();
  });

  it.each([
    ['still settling', trackedCard('T07', 'settling', 'C')],
    ['between two letters', trackedCard('T07', 'ambiguous', null)],
    [
      'only remembered, no longer in the picture',
      trackedCard('T07', 'steady', 'C', { visible: false }),
    ],
  ])('does not offer to send a card that is %s', (_name, card) => {
    render(<TeamReadings teams={TEAMS} cards={[card]} answering={tiles()} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByTestId('answer-line-7')).not.toBeInTheDocument();
  });

  it('does not offer to send while the game is not taking answers from that team', () => {
    render(<TeamReadings teams={TEAMS} cards={[CUPID_C]} answering={tiles({ canAnswer: [] })} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByTestId('answer-line-7')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Team 7 Cupid: answer C')).toBeInTheDocument();
  });
});

describe('the verdict on each tile', () => {
  it('shows a send in flight and offers nothing meanwhile', () => {
    render(
      <TeamReadings
        teams={TEAMS}
        cards={[CUPID_C]}
        answering={tiles({ submissions: { 7: { status: 'sending', option: 'C' } } })}
      />,
    );
    expect(tile(7)).toHaveAttribute('data-answer', 'sending');
    expect(screen.getByTestId('answer-line-7')).toHaveTextContent('Sending…');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('says the answer was sent, in words, and does not offer to send it again', () => {
    render(
      <TeamReadings
        teams={TEAMS}
        cards={[CUPID_C]}
        answering={tiles({ submissions: { 7: { status: 'sent', option: 'C' } } })}
      />,
    );
    expect(tile(7)).toHaveAttribute('data-answer', 'sent');
    expect(screen.getByTestId('answer-line-7')).toHaveTextContent('Sent C');
    expect(screen.getByLabelText('Team 7 Cupid: answer C was sent.')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('says which letter the server already holds when the team had answered', () => {
    render(
      <TeamReadings
        teams={TEAMS}
        cards={[CUPID_C]}
        answering={tiles({
          submissions: { 7: { status: 'already', option: 'C', recorded: 'A' } },
        })}
      />,
    );
    expect(tile(7)).toHaveAttribute('data-answer', 'already');
    expect(screen.getByTestId('answer-line-7')).toHaveTextContent('Already A');
    expect(screen.getByLabelText('Team 7 Cupid: already answered A.')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('says only "Answered" when the server did not tell which letter it holds', () => {
    render(
      <TeamReadings
        teams={TEAMS}
        cards={[CUPID_C]}
        answering={tiles({
          submissions: { 7: { status: 'already', option: 'C', recorded: null } },
        })}
      />,
    );
    expect(screen.getByTestId('answer-line-7')).toHaveTextContent('Answered');
    expect(screen.getByLabelText('Team 7 Cupid: has answered.')).toBeInTheDocument();
  });

  it('shows a tick for a team the server says has answered, even if this phone did not send it', () => {
    render(
      <TeamReadings
        teams={TEAMS}
        cards={[trackedCard('T03', 'steady', 'D')]}
        answering={tiles({ answered: [3], canAnswer: [1, 2, 4] })}
      />,
    );
    expect(tile(3)).toHaveAttribute('data-answer', 'answered');
    expect(screen.getByTestId('answer-line-3')).toHaveTextContent('Answered');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('never offers to send for a team that has answered, even if it were allowed to', () => {
    render(
      <TeamReadings
        teams={TEAMS}
        cards={[CUPID_C]}
        answering={tiles({ answered: [7], canAnswer: [7] })}
      />,
    );
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('gives the reason when the server did not accept the answer', () => {
    render(
      <TeamReadings
        teams={TEAMS}
        cards={[CUPID_C]}
        answering={tiles({
          submissions: {
            7: {
              status: 'refused',
              option: 'C',
              code: 'QUESTION_NOT_OPEN',
              message: 'Answers are not open',
            },
          },
          canAnswer: [],
        })}
      />,
    );
    expect(tile(7)).toHaveAttribute('data-answer', 'refused');
    expect(screen.getByTestId('answer-line-7')).toHaveTextContent('Not accepted');
    expect(
      screen.getByLabelText('Team 7 Cupid: not accepted. Answers are not open for this question.'),
    ).toBeInTheDocument();
  });

  it('offers to try again after a refusal once the game takes answers again', async () => {
    const onSend = vi.fn();
    render(
      <TeamReadings
        teams={TEAMS}
        cards={[CUPID_C]}
        answering={tiles(
          {
            submissions: {
              7: { status: 'refused', option: 'C', code: 'GAME_PAUSED', message: 'Paused' },
            },
          },
          onSend,
        )}
      />,
    );
    await userEvent.click(
      screen.getByRole('button', { name: 'Team 7 Cupid: answer C was not sent. Send it again' }),
    );
    expect(onSend).toHaveBeenCalledExactlyOnceWith({ cardCode: 'T07', teamNo: 7, option: 'C' });
  });

  it('says the answer was not sent when the connection failed, and offers to send it again', async () => {
    const onSend = vi.fn();
    render(
      <TeamReadings
        teams={TEAMS}
        cards={[CUPID_C]}
        answering={tiles({ submissions: { 7: { status: 'failed', option: 'C' } } }, onSend)}
      />,
    );
    expect(tile(7)).toHaveAttribute('data-answer', 'failed');
    expect(screen.getByTestId('answer-line-7')).toHaveTextContent('Not sent');
    await userEvent.click(
      screen.getByRole('button', { name: 'Team 7 Cupid: answer C was not sent. Send it again' }),
    );
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it('shows that the teacher let a team answer again, and sends the card on a tap', async () => {
    const onSend = vi.fn();
    render(
      <TeamReadings teams={TEAMS} cards={[CUPID_C]} answering={tiles({ reopened: [7] }, onSend)} />,
    );
    expect(tile(7)).toHaveAttribute('data-answer', 'reopened');
    expect(screen.getByTestId('answer-line-7')).toHaveTextContent('Answer again');
    await userEvent.click(screen.getByRole('button', { name: 'Team 7 Cupid: send answer C' }));
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it('keeps saying a reopened team may answer even when no card is in view', () => {
    render(<TeamReadings teams={TEAMS} cards={[]} answering={tiles({ reopened: [7] })} />);
    expect(screen.getByTestId('answer-line-7')).toHaveTextContent('Answer again');
    expect(
      screen.getByLabelText('Team 7 Cupid: the teacher let them answer again.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('the card check mark', () => {
  it('is added to what a screen reader hears, and the answer still comes first', () => {
    render(
      <TeamReadings
        teams={TEAMS}
        cards={[CUPID_C]}
        verified={new Set([7])}
        answering={tiles({ submissions: { 7: { status: 'sent', option: 'C' } } })}
      />,
    );
    expect(tile(7)).toHaveAttribute('data-verified', 'true');
    expect(
      screen.getByLabelText('Team 7 Cupid: answer C was sent. Checked with the game.'),
    ).toBeInTheDocument();
  });
});
