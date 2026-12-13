import type { DisplayQuestionView, PublicQuestion } from '@reindeer/shared';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import {
  bossContent,
  displayQuestion,
  emojiContent,
  pictureContent,
  revealOf,
} from '../../../../test/fixtures';
import { audioManager } from '../../audio/audio-manager';
import { QuestionStage } from './QuestionStage';

function stage(question: DisplayQuestionView) {
  return render(<QuestionStage question={question} />);
}

function tile(letter: string): HTMLElement {
  return screen.getByTestId(`option-${letter}`);
}

/** What `pronounce()` is also given: the callback that says which word is being read. */
const WITH_WORD_LISTENER = { onWord: expect.any(Function) as unknown };

const SECOND_EMOJI: PublicQuestion = {
  id: 'emoji-02',
  activity: 'emoji_challenge',
  prompt: { emoji: '🎁' },
  options: [
    { key: 'A', text: 'Gift' },
    { key: 'B', text: 'Bell' },
    { key: 'C', text: 'Star' },
    { key: 'D', text: 'Snowman' },
  ],
};

describe('the Christmas Emoji Challenge', () => {
  it('shows the emoji, the Thai hint and the four words in order, each with its letter', () => {
    stage(displayQuestion());
    const section = screen.getByRole('region', { name: 'Question on screen' });
    expect(section).toHaveAttribute('data-activity', 'emoji_challenge');
    expect(screen.getByRole('img', { name: 'The emoji to name: 🎄' })).toHaveTextContent('🎄');
    expect(screen.getByTestId('question-hint')).toHaveTextContent('ต้นคริสต์มาส');

    const options = within(screen.getByRole('list', { name: 'The four answers' })).getAllByRole(
      'listitem',
    );
    expect(options.map((o) => o.getAttribute('aria-label'))).toEqual([
      'Option A: Gift',
      'Option B: Christmas tree',
      'Option C: Candle',
      'Option D: Stocking',
    ]);
  });

  it('has no hint line when the question has none', () => {
    const content = emojiContent();
    if (content.activity !== 'emoji_challenge') throw new Error('fixture changed');
    stage(displayQuestion({ content: { ...content, prompt: { emoji: '🎄' } } }));
    expect(screen.queryByTestId('question-hint')).not.toBeInTheDocument();
  });

  it('counts the teams that have answered, and gives away nothing about the key', () => {
    stage(displayQuestion({ answeredTeamNos: [1, 2, 3] }));
    expect(screen.getByTestId('question-progress')).toHaveTextContent(
      '3 of 10 teams have answered',
    );
    expect(screen.queryByTestId('correct-tag')).not.toBeInTheDocument();
    expect(screen.queryByTestId('question-answer')).not.toBeInTheDocument();
    for (const letter of ['A', 'B', 'C', 'D'])
      expect(tile(letter)).toHaveAttribute('data-state', 'open');
    expect(screen.getByTestId('question-stage')).toHaveAttribute('data-revealed', 'false');
  });

  it('marks the right answer at the reveal — with a tag, not by colour alone — and says how many got it', () => {
    stage(displayQuestion({ reveal: revealOf('B', { 1: 'correct', 2: 'correct', 3: 'wrong' }) }));
    expect(tile('B')).toHaveAttribute('data-state', 'correct');
    expect(within(tile('B')).getByTestId('correct-tag')).toHaveTextContent('Correct answer');
    for (const letter of ['A', 'C', 'D']) {
      expect(tile(letter)).toHaveAttribute('data-state', 'wrong');
      expect(within(tile(letter)).queryByTestId('correct-tag')).not.toBeInTheDocument();
    }
    expect(screen.getAllByTestId('correct-tag')).toHaveLength(1);
    expect(screen.getByTestId('question-answer')).toHaveTextContent(
      'The answer is B · 2 of 10 teams got it right',
    );
    expect(screen.queryByTestId('question-progress')).not.toBeInTheDocument();
    expect(screen.getByTestId('question-stage')).toHaveAttribute('data-revealed', 'true');
  });
});

describe('reading the words aloud', () => {
  it('reads the four words when the question appears and not again when only the view changes', () => {
    const pronounce = vi.spyOn(audioManager, 'pronounce').mockReturnValue('ok');
    const { rerender } = stage(displayQuestion());
    expect(pronounce).toHaveBeenCalledExactlyOnceWith(
      ['Gift', 'Christmas tree', 'Candle', 'Stocking'],
      WITH_WORD_LISTENER,
    );

    // Another team answers, then the answer is revealed: same question, nothing more is said.
    rerender(<QuestionStage question={displayQuestion({ answeredTeamNos: [1] })} />);
    rerender(<QuestionStage question={displayQuestion({ reveal: revealOf('B') })} />);
    expect(pronounce).toHaveBeenCalledTimes(1);
  });

  it('reads the words of the next question, and cuts off the last one first', () => {
    const pronounce = vi.spyOn(audioManager, 'pronounce').mockReturnValue('ok');
    const cancel = vi.spyOn(audioManager, 'cancelSpeech').mockImplementation(() => undefined);
    const { rerender } = stage(displayQuestion());
    cancel.mockClear();

    rerender(<QuestionStage question={displayQuestion({ content: SECOND_EMOJI })} />);
    expect(cancel).toHaveBeenCalled();
    expect(pronounce).toHaveBeenLastCalledWith(
      ['Gift', 'Bell', 'Star', 'Snowman'],
      WITH_WORD_LISTENER,
    );
    expect(pronounce).toHaveBeenCalledTimes(2);
  });

  it('goes quiet when the question leaves the screen', () => {
    vi.spyOn(audioManager, 'pronounce').mockReturnValue('ok');
    const cancel = vi.spyOn(audioManager, 'cancelSpeech').mockImplementation(() => undefined);
    const { unmount } = stage(displayQuestion());
    cancel.mockClear();
    unmount();
    expect(cancel).toHaveBeenCalled();
  });

  it('plays all the words again from "Hear the words", and one word from its own speaker', async () => {
    const pronounce = vi.spyOn(audioManager, 'pronounce').mockReturnValue('ok');
    stage(displayQuestion());
    pronounce.mockClear();

    await userEvent.click(screen.getByRole('button', { name: 'Hear the words' }));
    expect(pronounce).toHaveBeenCalledExactlyOnceWith(
      ['Gift', 'Christmas tree', 'Candle', 'Stocking'],
      WITH_WORD_LISTENER,
    );

    pronounce.mockClear();
    await userEvent.click(screen.getByRole('button', { name: 'Hear “Candle”' }));
    expect(pronounce).toHaveBeenCalledExactlyOnceWith(['Candle'], WITH_WORD_LISTENER);
    expect(screen.queryByTestId('voice-problem')).not.toBeInTheDocument();
  });

  it('pops up the tile of the word that is being read, and only that one', () => {
    let onWord: ((word: string | null) => void) | undefined;
    vi.spyOn(audioManager, 'pronounce').mockImplementation((_words, options) => {
      onWord = options?.onWord;
      return 'ok';
    });
    stage(displayQuestion());
    const popped = () =>
      ['A', 'B', 'C', 'D'].filter((letter) => tile(letter).dataset.speaking === 'true');
    expect(popped()).toEqual([]);

    act(() => onWord?.('Christmas tree'));
    expect(popped()).toEqual(['B']);

    act(() => onWord?.('Candle'));
    expect(popped()).toEqual(['C']);

    act(() => onWord?.(null));
    expect(popped()).toEqual([]);
  });

  it('says to turn the sound on when nothing could be heard because it is off', async () => {
    vi.spyOn(audioManager, 'pronounce').mockReturnValue('sound-off');
    stage(displayQuestion());
    // On its own, at the start, nothing is said: the "Enable sound" button is already on the screen.
    expect(screen.queryByTestId('voice-problem')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Hear the words' }));
    expect(screen.getByTestId('voice-problem')).toHaveTextContent(
      'Turn the sound on to hear the words.',
    );
  });

  it('says so when the browser cannot read words aloud', async () => {
    vi.spyOn(audioManager, 'pronounce').mockReturnValue('unsupported');
    stage(displayQuestion());
    await userEvent.click(screen.getByRole('button', { name: 'Hear “Gift”' }));
    expect(screen.getByTestId('voice-problem')).toHaveTextContent(
      'This browser cannot read words aloud.',
    );
  });

  it('forgets the complaint when the next question comes', async () => {
    const pronounce = vi.spyOn(audioManager, 'pronounce').mockReturnValue('sound-off');
    const { rerender } = stage(displayQuestion());
    await userEvent.click(screen.getByRole('button', { name: 'Hear the words' }));
    expect(screen.getByTestId('voice-problem')).toBeInTheDocument();

    pronounce.mockReturnValue('ok');
    rerender(<QuestionStage question={displayQuestion({ content: SECOND_EMOJI })} />);
    expect(screen.queryByTestId('voice-problem')).not.toBeInTheDocument();
  });

  it('is for the English activities: the picture quiz (Thai) has no speaker buttons and says nothing', () => {
    const pronounce = vi.spyOn(audioManager, 'pronounce').mockReturnValue('ok');
    stage(displayQuestion({ content: pictureContent() }));
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(pronounce).not.toHaveBeenCalled();
  });

  it('reads the boss question and its four answers, with a speaker button on each answer', async () => {
    const pronounce = vi.spyOn(audioManager, 'pronounce').mockReturnValue('ok');
    stage(displayQuestion({ content: bossContent() }));
    expect(pronounce).toHaveBeenCalledExactlyOnceWith(
      ['What does Santa say?', 'Ho ho ho!', 'Moo moo!', 'Quack quack!', 'Woof woof!'],
      WITH_WORD_LISTENER,
    );

    pronounce.mockClear();
    await userEvent.click(screen.getByRole('button', { name: 'Hear “Moo moo!”' }));
    expect(pronounce).toHaveBeenCalledExactlyOnceWith(['Moo moo!'], WITH_WORD_LISTENER);
    expect(screen.getByRole('button', { name: 'Hear the words' })).toBeInTheDocument();
  });

  it('pops up the boss question while it is read, then the answer being read', () => {
    let onWord: ((word: string | null) => void) | undefined;
    vi.spyOn(audioManager, 'pronounce').mockImplementation((_words, options) => {
      onWord = options?.onWord;
      return 'ok';
    });
    stage(displayQuestion({ content: bossContent() }));

    act(() => onWord?.('What does Santa say?'));
    expect(screen.getByTestId('question-prompt')).toHaveAttribute('data-speaking', 'true');
    expect(tile('A')).not.toHaveAttribute('data-speaking');

    act(() => onWord?.('Quack quack!'));
    expect(screen.getByTestId('question-prompt')).not.toHaveAttribute('data-speaking');
    expect(tile('C')).toHaveAttribute('data-speaking', 'true');
  });
});

describe('the layout of the answers', () => {
  it('answers made of words sit in a two by two grid', () => {
    stage(displayQuestion());
    expect(screen.getByRole('list', { name: 'The four answers' })).toHaveAttribute(
      'data-layout',
      'grid',
    );
  });

  it('the boss question uses the same grid', () => {
    stage(displayQuestion({ content: bossContent() }));
    expect(screen.getByRole('list', { name: 'The four answers' })).toHaveAttribute(
      'data-layout',
      'grid',
    );
  });
});

describe("Santa's Picture Quiz", () => {
  it('shows the Thai question and four pictures, and prints no names under them', () => {
    stage(displayQuestion({ content: pictureContent() }));
    expect(screen.getByTestId('question-prompt')).toHaveTextContent('ภาพไหนคือ “ต้นคริสต์มาส”');
    expect(screen.getByTestId('question-stage')).toHaveAttribute('data-activity', 'picture_quiz');

    const images = screen.getAllByRole('presentation');
    expect(images.map((img) => img.getAttribute('src'))).toEqual([
      '/images/picture-quiz/01-a.webp',
      '/images/picture-quiz/01-b.webp',
      '/images/picture-quiz/01-c.webp',
      '/images/picture-quiz/01-d.webp',
    ]);
    // The pictures are the question: their names are for screen readers (the tile label) and not printed.
    expect(tile('A')).toHaveAttribute('aria-label', 'Option A: ต้นคริสต์มาส');
    expect(screen.queryByText('กระดิ่ง')).not.toBeInTheDocument();
    expect(screen.queryByText('Picture not available')).not.toBeInTheDocument();
  });

  it('puts the four pictures side by side so each can be as large as the screen allows', () => {
    stage(displayQuestion({ content: pictureContent() }));
    expect(screen.getByRole('list', { name: 'The four answers' })).toHaveAttribute(
      'data-layout',
      'row',
    );
  });

  it('shows the name instead when a picture cannot be loaded, and only for that tile', () => {
    stage(displayQuestion({ content: pictureContent() }));
    const broken = within(tile('B')).getByRole('presentation');
    fireEvent.error(broken);

    const fallback = screen.getByTestId('picture-missing-B');
    expect(fallback).toHaveTextContent('กระดิ่ง');
    expect(fallback).toHaveTextContent('Picture not available');
    expect(within(tile('B')).queryByRole('presentation')).not.toBeInTheDocument();
    expect(within(tile('A')).getByRole('presentation')).toBeInTheDocument();
    expect(screen.queryByTestId('picture-missing-A')).not.toBeInTheDocument();
  });

  it('starts afresh for the next question: a picture that failed before is tried again', () => {
    const first = displayQuestion({ content: pictureContent() });
    const { rerender } = stage(first);
    fireEvent.error(within(tile('A')).getByRole('presentation'));
    expect(screen.getByTestId('picture-missing-A')).toBeInTheDocument();

    const next = pictureContent();
    if (next.activity !== 'picture_quiz') throw new Error('fixture changed');
    rerender(
      <QuestionStage
        question={displayQuestion({
          content: {
            ...next,
            id: 'picture-02',
            options: next.options.map((o) => ({ ...o, image: o.image.replace('01-', '02-') })),
          },
        })}
      />,
    );
    expect(screen.queryByTestId('picture-missing-A')).not.toBeInTheDocument();
    expect(within(tile('A')).getByRole('presentation')).toHaveAttribute(
      'src',
      '/images/picture-quiz/02-a.webp',
    );
  });

  it('marks the right picture at the reveal and fades the others', () => {
    stage(displayQuestion({ content: pictureContent(), reveal: revealOf('A', { 1: 'correct' }) }));
    expect(tile('A')).toHaveAttribute('data-state', 'correct');
    expect(within(tile('A')).getByTestId('correct-tag')).toBeInTheDocument();
    expect(tile('B')).toHaveAttribute('data-state', 'wrong');
    expect(within(tile('B')).getByRole('presentation')).toHaveClass('grayscale');
    expect(within(tile('A')).getByRole('presentation')).not.toHaveClass('grayscale');
    expect(screen.getByTestId('question-answer')).toHaveTextContent(
      'The answer is A · 1 of 10 teams got it right',
    );
  });
});

describe('Battle of Christmas', () => {
  it('shows the question in English with the Thai under it, and four answers in words', () => {
    stage(displayQuestion({ content: bossContent() }));
    expect(screen.getByTestId('question-stage')).toHaveAttribute('data-activity', 'boss_battle');
    expect(screen.getByTestId('question-prompt')).toHaveTextContent('What does Santa say?');
    expect(screen.getByTestId('question-prompt-th')).toHaveTextContent('ซานตาคลอสพูดว่าอะไร');
    expect(tile('A')).toHaveAttribute('aria-label', 'Option A: Ho ho ho!');
    expect(tile('D')).toHaveTextContent('Woof woof!');
  });

  it('shows the Thai of an answer under it when the question has one', () => {
    const content = bossContent();
    if (content.activity !== 'boss_battle') throw new Error('fixture changed');
    stage(
      displayQuestion({
        content: {
          ...content,
          prompt: { text: content.prompt.text },
          options: content.options.map((o) => (o.key === 'A' ? { ...o, textTh: 'โฮ่ โฮ่ โฮ่' } : o)),
        },
      }),
    );
    expect(tile('A')).toHaveTextContent('โฮ่ โฮ่ โฮ่');
    expect(tile('B')).not.toHaveTextContent('โฮ่');
    expect(screen.queryByTestId('question-prompt-th')).not.toBeInTheDocument();
  });

  it('marks the right answer at the reveal', () => {
    stage(
      displayQuestion({
        content: bossContent(),
        reveal: revealOf('A', { 1: 'correct', 2: 'correct' }),
      }),
    );
    expect(tile('A')).toHaveAttribute('data-state', 'correct');
    expect(screen.getByTestId('question-answer')).toHaveTextContent('2 of 10 teams got it right');
  });
});
