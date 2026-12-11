import { describe, expect, it } from 'vitest';
import { displayView, raceView } from '../../../../test/fixtures';
import { raceCaption } from './race-caption';

const caption = (race: ReturnType<typeof raceView>) => raceCaption({ ...displayView(), race });

describe('the race caption', () => {
  it('is silent when no race screen is up', () => {
    expect(caption(raceView({ legs: 1, runningLeg: null, to: [40] }))).toEqual({
      headline: null,
      award: null,
      outcome: null,
    });
  });

  it('names the team in front', () => {
    expect(caption(raceView({ legs: 1, runningLeg: 1, to: [12, 40, 8] })).headline).toBe(
      'Dasher is in front!',
    );
  });

  it('names every team that shares the lead', () => {
    expect(caption(raceView({ legs: 1, runningLeg: 1, to: [20, 20, 8] })).headline).toBe(
      'Rudolph and Dasher are in front!',
    );
  });

  it('does not crown anybody while everybody is still on the start line', () => {
    expect(caption(raceView({ legs: 1, runningLeg: 1 })).headline).toBe(
      'Everyone is still at the start line. Answer to run!',
    );
  });

  it('adds the award of the leg that has just been run, and only that one', () => {
    const race = raceView({
      legs: 2,
      runningLeg: 2,
      to: [40, 44],
      awards: [
        { activity: 'emoji_challenge', teamIds: ['team-1'], rightAnswers: 10 },
        { activity: 'picture_quiz', teamIds: ['team-2', 'team-3'], rightAnswers: 9 },
      ],
    });
    expect(caption(race).award).toBe('Picture Pro: Dasher and Dancer (9 right)');
  });

  it('has no award line when nobody earned one', () => {
    expect(caption(raceView({ legs: 1, runningLeg: 1, to: [4] })).award).toBeNull();
  });

  it('says how the battle ended on the result screen — and only there', () => {
    const afterBattle = raceView({ legs: 3, runningLeg: 3, to: [100] });
    const base = displayView();
    expect(raceCaption({ ...base, race: afterBattle, boss: { hp: 0, maxHp: 100 } }).outcome).toBe(
      'The Grinch is defeated!',
    );
    expect(raceCaption({ ...base, race: afterBattle, boss: { hp: 30, maxHp: 100 } }).outcome).toBe(
      'The Grinch is worn out!',
    );
    expect(caption(raceView({ legs: 1, runningLeg: 1, to: [4] })).outcome).toBeNull();
  });
});
