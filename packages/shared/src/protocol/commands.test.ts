import { describe, expect, it } from 'vitest';
import { redeemRequestSchema } from './rest';
import { teacherCommandSchema, teamNameSchema } from './commands';

describe('teacherCommandSchema', () => {
  it('accepts a well-formed advance command', () => {
    const parsed = teacherCommandSchema.parse({ type: 'advance', expectedVersion: 7 });
    expect(parsed).toEqual({ type: 'advance', expectedVersion: 7 });
  });

  it('requires expectedVersion for flow commands (advance, end_session)', () => {
    expect(teacherCommandSchema.safeParse({ type: 'advance' }).success).toBe(false);
    expect(teacherCommandSchema.safeParse({ type: 'end_session' }).success).toBe(false);
  });

  it('allows pause/resume with or without expectedVersion', () => {
    expect(teacherCommandSchema.safeParse({ type: 'pause' }).success).toBe(true);
    expect(teacherCommandSchema.safeParse({ type: 'resume', expectedVersion: 3 }).success).toBe(
      true,
    );
  });

  it('accepts replay_story with or without expectedVersion, and nothing else on it', () => {
    expect(teacherCommandSchema.safeParse({ type: 'replay_story' }).success).toBe(true);
    expect(
      teacherCommandSchema.safeParse({ type: 'replay_story', expectedVersion: 4 }).success,
    ).toBe(true);
    expect(teacherCommandSchema.safeParse({ type: 'replay_story', film: 'ending' }).success).toBe(
      false,
    );
  });

  it('rejects unknown command types and unexpected keys', () => {
    expect(teacherCommandSchema.safeParse({ type: 'win_game' }).success).toBe(false);
    expect(
      teacherCommandSchema.safeParse({ type: 'advance', expectedVersion: 1, extra: true }).success,
    ).toBe(false);
  });

  it('rejects negative, fractional and non-numeric versions', () => {
    for (const expectedVersion of [-1, 1.5, '3', null]) {
      expect(teacherCommandSchema.safeParse({ type: 'advance', expectedVersion }).success).toBe(
        false,
      );
    }
  });

  it('rejects non-object payloads', () => {
    for (const bad of [null, undefined, 'advance', 42, []]) {
      expect(teacherCommandSchema.safeParse(bad).success).toBe(false);
    }
  });
});

describe('teacherCommandSchema — answer commands', () => {
  it('accepts reopen_answer and manual_answer with or without expectedVersion', () => {
    expect(teacherCommandSchema.parse({ type: 'reopen_answer', teamId: 'team-3' })).toEqual({
      type: 'reopen_answer',
      teamId: 'team-3',
    });
    expect(
      teacherCommandSchema.parse({
        type: 'manual_answer',
        teamId: 'team-3',
        option: 'D',
        expectedVersion: 12,
      }),
    ).toEqual({ type: 'manual_answer', teamId: 'team-3', option: 'D', expectedVersion: 12 });
  });

  it('refuses a missing team, a letter outside A–D and extra fields', () => {
    for (const bad of [
      { type: 'reopen_answer' },
      { type: 'reopen_answer', teamId: '' },
      { type: 'reopen_answer', teamId: 'x'.repeat(65) },
      { type: 'manual_answer', teamId: 't' },
      { type: 'manual_answer', teamId: 't', option: 'E' },
      { type: 'manual_answer', teamId: 't', option: 'a' },
      { type: 'manual_answer', teamId: 't', option: 'A', points: 10 },
      { type: 'reopen_answer', teamId: 't', option: 'A' },
    ]) {
      expect(teacherCommandSchema.safeParse(bad).success).toBe(false);
    }
  });
});

describe('teamNameSchema', () => {
  it('trims and accepts ordinary, Thai and emoji names', () => {
    expect(teamNameSchema.parse('  Rudolph  ')).toBe('Rudolph');
    expect(teamNameSchema.parse('กวางน้อย')).toBe('กวางน้อย'); // Thai incl. combining vowel marks
    expect(teamNameSchema.parse('Team 🎄')).toBe('Team 🎄');
  });

  it('rejects empty, too long, markup and control characters', () => {
    expect(teamNameSchema.safeParse('   ').success).toBe(false);
    expect(teamNameSchema.safeParse('x'.repeat(25)).success).toBe(false);
    expect(teamNameSchema.safeParse('<script>').success).toBe(false);
    expect(teamNameSchema.safeParse('bad\u0000name').success).toBe(false);
    expect(teamNameSchema.safeParse('zero​width').success).toBe(false);
    expect(teamNameSchema.safeParse('line\nbreak').success).toBe(false);
  });

  it('accepts exactly the maximum length', () => {
    expect(teamNameSchema.safeParse('x'.repeat(24)).success).toBe(true);
  });
});

describe('redeemRequestSchema', () => {
  it('normalises case and surrounding whitespace', () => {
    expect(redeemRequestSchema.parse({ code: '  k7m2qx ' }).code).toBe('K7M2QX');
  });

  it('rejects ambiguous symbols (0, O, 1, I) and wrong lengths', () => {
    for (const code of ['K7M2Q0', 'K7M2QO', 'K7M2Q1', 'K7M2QI', 'K7M2Q', 'K7M2QXX', '']) {
      expect(redeemRequestSchema.safeParse({ code }).success).toBe(false);
    }
  });
});
