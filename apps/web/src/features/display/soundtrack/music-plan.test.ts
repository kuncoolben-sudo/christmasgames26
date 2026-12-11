import { describe, expect, it } from 'vitest';
import { PHASES } from '@reindeer/shared';
import { MUSIC_IDS } from '@reindeer/sound';
import { musicForPhase } from './music-plan';

describe('music of the lesson', () => {
  it('chooses calm music for waiting and explaining, a groove under questions, Jingle Bells for races', () => {
    expect(musicForPhase('lobby')).toBe('music-lobby');
    expect(musicForPhase('emoji_intro')).toBe('music-lobby');
    expect(musicForPhase('picture_intro')).toBe('music-lobby');
    expect(musicForPhase('emoji_question')).toBe('music-quiz');
    expect(musicForPhase('picture_question')).toBe('music-quiz');
    expect(musicForPhase('emoji_race')).toBe('music-race');
    expect(musicForPhase('picture_race')).toBe('music-race');
    expect(musicForPhase('boss_result')).toBe('music-race');
  });

  it('is tense for the Grinch and celebrates on the podium', () => {
    expect(musicForPhase('boss_intro')).toBe('music-boss');
    expect(musicForPhase('boss_question')).toBe('music-boss');
    expect(musicForPhase('podium')).toBe('music-victory');
  });

  it('leaves the two stories to the cinematics, which choose their own music shot by shot', () => {
    expect(musicForPhase('intro')).toBe('cinematic');
    expect(musicForPhase('ending')).toBe('cinematic');
  });

  it('falls silent when the lesson is over or was ended', () => {
    expect(musicForPhase('finished')).toBeNull();
    for (const phase of PHASES) expect(musicForPhase(phase, 'aborted')).toBeNull();
  });

  it('has a plan for every phase, and only ever names music that exists', () => {
    for (const phase of PHASES) {
      const plan = musicForPhase(phase);
      expect(plan === null || plan === 'cinematic' || MUSIC_IDS.includes(plan)).toBe(true);
    }
  });
});
