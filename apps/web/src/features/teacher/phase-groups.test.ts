import { PHASES } from '@reindeer/shared';
import { describe, expect, it } from 'vitest';
import { t } from '../../i18n';
import { textFor } from '../../i18n/game-text';
import { PHASE_GROUPS, groupOf, isPhase, phaseLabel, stepState } from './phase-groups';

describe('PHASE_GROUPS', () => {
  it('covers every phase exactly once, in lesson order', () => {
    const flattened = PHASE_GROUPS.flatMap((group) => group.phases);
    expect(flattened).toEqual([...PHASES]);
  });

  it('groups the lesson as opening → three activities → finale', () => {
    expect(PHASE_GROUPS.map((group) => group.id)).toEqual([
      'start',
      'emoji',
      'picture',
      'boss',
      'finale',
    ]);
  });

  it('finds the group of any phase', () => {
    for (const phase of PHASES) expect(groupOf(phase).phases).toContain(phase);
  });
});

describe('phaseLabel', () => {
  it('prefixes the activity so a label is unambiguous out of context', () => {
    expect(phaseLabel('emoji_question', t)).toBe('Christmas Emoji Challenge · Questions');
    expect(phaseLabel('boss_result', t)).toMatch(/^Battle of Christmas · /);
  });

  it('uses the activity names of the game it belongs to', () => {
    const newYear = textFor('new_year');
    expect(phaseLabel('emoji_question', newYear)).toBe('New Year Emoji Challenge · Questions');
    expect(phaseLabel('picture_race', newYear)).toBe('New Year Picture Quiz · Race');
    expect(phaseLabel('boss_result', newYear)).toBe('Battle of the Countdown · Result');
  });

  it('leaves opening and finale phases unprefixed', () => {
    expect(phaseLabel('lobby', t)).not.toContain('·');
    expect(phaseLabel('podium', t)).not.toContain('·');
  });
});

describe('stepState', () => {
  it('marks earlier phases done, the current one current and later ones upcoming', () => {
    expect(stepState('lobby', 'emoji_question')).toBe('done');
    expect(stepState('emoji_question', 'emoji_question')).toBe('current');
    expect(stepState('picture_intro', 'emoji_question')).toBe('upcoming');
  });
});

describe('isPhase', () => {
  it('accepts phase names only', () => {
    expect(isPhase('lobby')).toBe(true);
    expect(isPhase('LOBBY')).toBe(false);
    expect(isPhase(3)).toBe(false);
    expect(isPhase(undefined)).toBe(false);
  });
});
