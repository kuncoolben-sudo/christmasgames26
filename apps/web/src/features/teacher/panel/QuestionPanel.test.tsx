import type { QuestionCursorView } from '@reindeer/shared';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import {
  bossContent,
  pictureContent,
  questionFlow,
  teacherAnswer,
  teacherQuestion,
  teacherTeams,
} from '../../../../test/fixtures';
import type { CommandResult } from '../../../lib/realtime';
import { QuestionPanel, type QuestionPanelProps } from './QuestionPanel';

const OK: CommandResult = { ok: true, version: 9 };

function cursorOf(status: 'presenting' | 'open' | 'closed' | 'revealed'): QuestionCursorView {
  const cursor = questionFlow(status).question;
  if (!cursor) throw new Error('fixture changed');
  return cursor;
}

function setup(overrides: Partial<QuestionPanelProps> = {}) {
  const onReopen = vi.fn<(teamId: string) => Promise<CommandResult>>(() => Promise.resolve(OK));
  const onEnterAnswer = vi.fn<(teamId: string, option: string) => Promise<CommandResult>>(() =>
    Promise.resolve(OK),
  );
  const props: QuestionPanelProps = {
    // The key is B. Team 1 and 3 chose B (right), team 2 chose A (wrong); the other seven have not answered.
    question: teacherQuestion({ 1: 'B', 2: 'A', 3: 'B' }),
    cursor: cursorOf('open'),
    teams: teacherTeams(),
    canAct: true,
    onReopen,
    onEnterAnswer: (teamId, option) => onEnterAnswer(teamId, option),
    ...overrides,
  };
  const view = render(<QuestionPanel {...props} />);
  return { ...view, props, onReopen, onEnterAnswer };
}

const row = (teamNo: number) => screen.getByTestId(`answer-row-${teamNo}`);

describe('the question and its key', () => {
  it('shows the question in words and says which letter is right', () => {
    setup();
    expect(screen.getByTestId('question-text')).toHaveTextContent('🎄 ต้นคริสต์มาส');
    expect(screen.getByTestId('question-key')).toHaveTextContent('Correct answer: B');
    expect(screen.getByTestId('summary-option-A')).toHaveTextContent('Gift');
    expect(screen.getByTestId('summary-option-B')).toHaveTextContent('Christmas tree');
    expect(screen.getByTestId('summary-option-C')).toHaveTextContent('Candle');
    expect(screen.getByTestId('summary-option-D')).toHaveTextContent('Stocking');
  });

  it('marks the right option with a word, not only a colour', () => {
    setup();
    const right = screen.getByTestId('summary-option-B');
    expect(right).toHaveAttribute('data-key', 'true');
    expect(right).toHaveTextContent('Correct');
    for (const letter of ['A', 'C', 'D']) {
      const other = screen.getByTestId(`summary-option-${letter}`);
      expect(other).toHaveAttribute('data-key', 'false');
      expect(other).not.toHaveTextContent('Correct');
    }
  });

  it('reads a picture question as its Thai description', () => {
    setup({ question: teacherQuestion({}, { content: pictureContent(), correct: 'A' }) });
    expect(screen.getByTestId('question-text')).toHaveTextContent('ภาพไหนคือ “ต้นคริสต์มาส”');
    expect(screen.getByTestId('summary-option-B')).toHaveTextContent('กระดิ่ง');
    expect(screen.getByTestId('question-key')).toHaveTextContent('Correct answer: A');
  });

  it('reads a boss question in English with the Thai beside it', () => {
    setup({ question: teacherQuestion({}, { content: bossContent(), correct: 'A' }) });
    expect(screen.getByTestId('question-text')).toHaveTextContent(
      'What does Santa say? (ซานตาคลอสพูดว่าอะไร)',
    );
  });
});

describe('what every team answered', () => {
  it('counts the teams that have answered', () => {
    setup();
    expect(screen.getByTestId('answers-progress')).toHaveTextContent('3 of 10 teams have answered');
  });

  it('counts zero at the start of a question', () => {
    setup({ question: teacherQuestion({}) });
    expect(screen.getByTestId('answers-progress')).toHaveTextContent('0 of 10 teams have answered');
  });

  it('lists all ten teams in order, with the letter and what it stands for', () => {
    setup();
    const rows = screen.getAllByTestId(/^answer-row-/);
    expect(rows).toHaveLength(10);
    expect(within(row(1)).getByText('Rudolph')).toBeInTheDocument();
    expect(within(row(10)).getByText('Holly')).toBeInTheDocument();
    expect(screen.getByTestId('answer-letter-1')).toHaveTextContent('B');
    expect(screen.getByTestId('answer-letter-1')).toHaveTextContent('Christmas tree');
    expect(screen.getByTestId('answer-letter-2')).toHaveTextContent('A');
    expect(screen.getByTestId('answer-letter-2')).toHaveTextContent('Gift');
    expect(screen.queryByTestId('answer-letter-4')).not.toBeInTheDocument();
  });

  it('says in words whether each answer was right, wrong or missing', () => {
    setup();
    expect(screen.getByTestId('answer-status-1')).toHaveTextContent('Correct');
    expect(screen.getByTestId('answer-status-2')).toHaveTextContent('Wrong');
    expect(screen.getByTestId('answer-status-4')).toHaveTextContent('No answer yet');
    expect(row(1)).toHaveAttribute('data-status', 'correct');
    expect(row(2)).toHaveAttribute('data-status', 'wrong');
    expect(row(4)).toHaveAttribute('data-status', 'none');
  });

  it('says how an answer arrived: scanned, or entered by the teacher', () => {
    const question = teacherQuestion({ 1: 'B', 2: 'A' });
    question.answers[1] = teacherAnswer(2, { option: 'A', correct: false, source: 'teacher' });
    setup({ question });
    expect(within(row(1)).getByText('scanned')).toBeInTheDocument();
    expect(within(row(2)).getByText('entered by the teacher')).toBeInTheDocument();
    expect(within(row(4)).queryByText(/scanned|entered/)).not.toBeInTheDocument();
  });

  it('shows a team that may answer again as waiting, not as answered', () => {
    const question = teacherQuestion({ 1: 'B' });
    question.answers[2] = teacherAnswer(3, { reopened: true });
    setup({ question });
    expect(screen.getByTestId('answer-status-3')).toHaveTextContent('May answer again');
    expect(screen.getByTestId('answers-progress')).toHaveTextContent('1 of 10 teams have answered');
  });

  it('skips an answer for a team it does not know instead of crashing', () => {
    setup({ teams: teacherTeams().slice(0, 9) });
    expect(screen.getAllByTestId(/^answer-row-/)).toHaveLength(9);
  });
});

describe('taking an answer back', () => {
  it('asks first, then reopens the team the teacher picked', async () => {
    const { onReopen } = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Let team 2 Dasher answer again' }));

    const dialog = screen.getByRole('dialog', { name: 'Let team 2 answer again?' });
    expect(dialog).toHaveTextContent('Their answer A is removed');
    expect(onReopen).not.toHaveBeenCalled();

    await userEvent.click(within(dialog).getByRole('button', { name: 'Reopen answer' }));
    expect(onReopen).toHaveBeenCalledTimes(1);
    expect(onReopen).toHaveBeenCalledWith('team-2');
    expect(await screen.findByTestId('answers-feedback')).toHaveTextContent(
      'Team 2 may answer again.',
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('changes nothing when the teacher backs out', async () => {
    const { onReopen } = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Let team 1 Rudolph answer again' }));
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }),
    );
    expect(onReopen).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByTestId('answers-feedback')).not.toBeInTheDocument();
  });

  it('only offers it to teams that have an answer', () => {
    setup();
    expect(
      screen.getByRole('button', { name: 'Let team 1 Rudolph answer again' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Let team 4 Prancer answer again' }),
    ).not.toBeInTheDocument();
  });

  it('explains in plain words when the server refuses', async () => {
    const { onReopen } = setup();
    onReopen.mockResolvedValueOnce({
      ok: false,
      error: { code: 'GAME_PAUSED', message: 'paused' },
    });
    await userEvent.click(screen.getByRole('button', { name: 'Let team 1 Rudolph answer again' }));
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Reopen answer' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'That could not be saved. The game is paused. Resume it first.',
    );
  });

  it('sends one command however many times the confirm button is hit', async () => {
    let answer: (result: CommandResult) => void = () => undefined;
    const { onReopen } = setup();
    onReopen.mockImplementationOnce(
      () =>
        new Promise<CommandResult>((resolve) => {
          answer = resolve;
        }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Let team 1 Rudolph answer again' }));
    const confirm = within(screen.getByRole('dialog')).getByRole('button', {
      name: /Reopen answer|Working/,
    });
    await userEvent.dblClick(confirm);
    expect(onReopen).toHaveBeenCalledTimes(1);
    // Nothing else can be started while the server is thinking.
    expect(screen.getByRole('button', { name: 'Let team 2 Dasher answer again' })).toBeDisabled();
    expect(
      screen.getByRole('button', { name: 'Enter an answer for team 4 Prancer' }),
    ).toBeDisabled();

    answer(OK);
    expect(await screen.findByTestId('answers-feedback')).toBeInTheDocument();
  });

  it('is not offered while the question is still being presented', () => {
    setup({ cursor: cursorOf('presenting') });
    expect(screen.getByRole('button', { name: 'Let team 1 Rudolph answer again' })).toBeDisabled();
  });
});

describe('entering an answer by hand', () => {
  it('lets the teacher pick the letter, then sends it for that team', async () => {
    const { onEnterAnswer } = setup();
    await userEvent.click(
      screen.getByRole('button', { name: 'Enter an answer for team 4 Prancer' }),
    );

    const dialog = screen.getByRole('dialog', { name: 'Answer for team 4' });
    expect(within(dialog).getAllByRole('button', { name: /^Letter [A-D]: / })).toHaveLength(4);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Letter C: Candle' }));

    expect(onEnterAnswer).toHaveBeenCalledTimes(1);
    expect(onEnterAnswer).toHaveBeenCalledWith('team-4', 'C');
    expect(await screen.findByTestId('answers-feedback')).toHaveTextContent(
      'Answer C saved for team 4.',
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('names each letter by what it stands for, so the teacher does not have to remember', async () => {
    setup({ question: teacherQuestion({}, { content: pictureContent(), correct: 'A' }) });
    await userEvent.click(
      screen.getByRole('button', { name: 'Enter an answer for team 1 Rudolph' }),
    );
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('button', { name: 'Letter B: กระดิ่ง' })).toBeInTheDocument();
  });

  it('sends nothing when the teacher cancels', async () => {
    const { onEnterAnswer } = setup();
    await userEvent.click(
      screen.getByRole('button', { name: 'Enter an answer for team 4 Prancer' }),
    );
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }),
    );
    expect(onEnterAnswer).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('only offers it to teams that have not answered', () => {
    setup();
    expect(
      screen.queryByRole('button', { name: 'Enter an answer for team 1 Rudolph' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enter an answer for team 5 Vixen' })).toBeEnabled();
  });

  it('is closed for a team that has no answer once answers are closed', () => {
    setup({ cursor: cursorOf('closed') });
    expect(
      screen.getByRole('button', { name: 'Enter an answer for team 4 Prancer' }),
    ).toBeDisabled();
    expect(screen.getByText(/Answers are closed/)).toBeInTheDocument();
  });

  it('is open again for a team the teacher reopened, even after answers closed', () => {
    const question = teacherQuestion({ 1: 'B' });
    question.answers[3] = teacherAnswer(4, { reopened: true });
    setup({ question, cursor: cursorOf('closed') });
    expect(
      screen.getByRole('button', { name: 'Enter an answer for team 4 Prancer' }),
    ).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Enter an answer for team 5 Vixen' })).toBeDisabled();
  });

  it('explains a refusal and offers the choice again', async () => {
    const { onEnterAnswer } = setup();
    onEnterAnswer.mockResolvedValueOnce({
      ok: false,
      error: { code: 'DUPLICATE_ANSWER', message: 'dup' },
    });
    await userEvent.click(
      screen.getByRole('button', { name: 'Enter an answer for team 4 Prancer' }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Letter D: Stocking' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'That could not be saved. This team has already answered this question.',
    );
    expect(
      screen.getByRole('button', { name: 'Enter an answer for team 4 Prancer' }),
    ).toBeEnabled();
  });
});

describe('when the dashboard cannot send commands', () => {
  it('disables every action but keeps showing the answers', () => {
    setup({ canAct: false });
    expect(screen.getByRole('button', { name: 'Let team 1 Rudolph answer again' })).toBeDisabled();
    expect(
      screen.getByRole('button', { name: 'Enter an answer for team 4 Prancer' }),
    ).toBeDisabled();
    expect(screen.getByTestId('answer-status-1')).toHaveTextContent('Correct');
  });
});

describe('feedback belongs to its question', () => {
  it('goes away when the next question comes up', async () => {
    const { rerender, props } = setup();
    await userEvent.click(
      screen.getByRole('button', { name: 'Enter an answer for team 4 Prancer' }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Letter C: Candle' }));
    expect(await screen.findByTestId('answers-feedback')).toBeInTheDocument();

    rerender(
      <QuestionPanel
        {...props}
        cursor={{ ...cursorOf('open'), index: 1 }}
        question={teacherQuestion({})}
      />,
    );
    expect(screen.queryByTestId('answers-feedback')).not.toBeInTheDocument();
  });
});
