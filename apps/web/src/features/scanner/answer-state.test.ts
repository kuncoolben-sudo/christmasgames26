import { describe, expect, it } from 'vitest';
import { flow } from '../../../test/fixtures';
import { answerStateOf } from './answer-state';

describe('answerStateOf', () => {
  it('is open only while the server accepts answers', () => {
    expect(answerStateOf({ acceptingAnswers: true, flow: flow() })).toBe('open');
    expect(answerStateOf({ acceptingAnswers: false, flow: flow() })).toBe('closed');
  });

  it('shows paused even if the server flag is stale', () => {
    expect(answerStateOf({ acceptingAnswers: true, flow: flow({ paused: true }) })).toBe('paused');
  });
});
