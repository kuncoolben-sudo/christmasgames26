import {
  ERROR_CODES,
  NEXT_STEP_KEYS,
  PHASES,
  QUESTION_STATUSES,
  SESSION_STATUSES,
} from '@reindeer/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { en } from './en';
import { getLocale, hasMessage, setLocale, t } from '.';

afterEach(() => {
  setLocale('en');
});

describe('catalogue completeness (the type system already enforces this; the test documents it)', () => {
  it('has title, headline and subtitle for every phase', () => {
    for (const phase of PHASES) {
      for (const part of ['title', 'headline', 'subtitle']) {
        expect(hasMessage(`phase.${phase}.${part}`), `phase.${phase}.${part}`).toBe(true);
      }
    }
  });

  it('has a label for every next-step key, question status and session status', () => {
    for (const key of NEXT_STEP_KEYS) expect(hasMessage(`next.${key}`), key).toBe(true);
    for (const status of QUESTION_STATUSES)
      expect(hasMessage(`question.status.${status}`), status).toBe(true);
    for (const status of SESSION_STATUSES)
      expect(hasMessage(`session.status.${status}`), status).toBe(true);
  });

  it('has a message for every server error code', () => {
    for (const code of ERROR_CODES) expect(hasMessage(`error.${code}`), code).toBe(true);
  });

  it('has no empty strings', () => {
    for (const [key, value] of Object.entries(en)) expect(value.trim(), key).not.toBe('');
  });
});

describe('t()', () => {
  it('returns the message as is when there are no parameters', () => {
    expect(t('common.signOut')).toBe(en['common.signOut']);
  });

  it('fills {placeholders} with strings and numbers', () => {
    expect(t('panel.question', { n: 3, total: 10 })).toBe('Question 3 of 10');
  });

  it('leaves an unknown placeholder visible so it gets noticed', () => {
    expect(t('panel.question', { n: 3 })).toBe('Question 3 of {total}');
  });

  it('does not treat parameter values as templates', () => {
    expect(t('panel.question', { n: '{total}', total: 10 })).toBe('Question {total} of 10');
  });
});

describe('hasMessage()', () => {
  it('is false for unknown keys, including inherited object properties', () => {
    expect(hasMessage('nope')).toBe(false);
    expect(hasMessage('toString')).toBe(false);
    expect(hasMessage('constructor')).toBe(false);
  });
});

describe('locale', () => {
  it('defaults to English and keeps <html lang> in step', () => {
    expect(getLocale()).toBe('en');
    setLocale('en');
    expect(document.documentElement.lang).toBe('en');
  });
});
