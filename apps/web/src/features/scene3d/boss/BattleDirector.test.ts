import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DisplayQuestionView, DisplayView } from '@reindeer/shared';
import { displayView, emojiContent } from '../../../../test/fixtures';
import { BattleDirector } from './BattleDirector';

function boss(options: {
  hp: number;
  right?: readonly number[];
  revealed: boolean;
  index?: number;
}): DisplayView {
  const base = displayView();
  const results = base.teams.map((team, i) => {
    const right = (options.right ?? []).includes(i);
    return {
      teamId: team.id,
      option: right ? ('B' as const) : ('A' as const),
      outcome: right ? ('correct' as const) : ('wrong' as const),
      points: right ? 10 : 0,
    };
  });
  const question: DisplayQuestionView = {
    content: emojiContent(),
    answeredTeamIds: [],
    reveal: options.revealed ? { correct: 'B', results } : null,
  };
  return {
    ...base,
    flow: {
      ...base.flow,
      phase: 'boss_question',
      question: {
        activity: 'boss_battle',
        index: options.index ?? 0,
        total: 5,
        status: 'revealed',
      },
    },
    boss: { hp: options.hp, maxHp: 100 },
    activeQuestion: question,
  };
}

describe('BattleDirector', () => {
  let director: BattleDirector;
  let reduced = false;

  beforeEach(() => {
    vi.useFakeTimers();
    reduced = false;
    director = new BattleDirector({ reducedMotion: () => reduced });
  });
  afterEach(() => {
    director.dispose();
    vi.useRealTimers();
  });

  it('starts with nothing to show', () => {
    expect(director.getSnapshot().plan).toBeNull();
    expect(director.elapsed()).toBe(0);
  });

  it('plays a round when the reveal is seen live, and steps the meter down as each blow lands', () => {
    director.observe(boss({ hp: 100, revealed: false }));
    director.observe(boss({ hp: 70, right: [0, 1, 2], revealed: true }));

    const snapshot = director.getSnapshot();
    expect(snapshot.plan?.hits).toHaveLength(3);
    expect(snapshot.displayedHp).toBe(100);
    expect(snapshot.round).toBe(1);

    const [first, second, third] = snapshot.plan?.hits ?? [];
    vi.advanceTimersByTime((first?.impactAt ?? 0) * 1000 + 5);
    expect(director.getSnapshot().displayedHp).toBe(90);
    expect(director.getSnapshot().landed).toBe(1);
    vi.advanceTimersByTime(((second?.impactAt ?? 0) - (first?.impactAt ?? 0)) * 1000);
    expect(director.getSnapshot().displayedHp).toBe(80);
    vi.advanceTimersByTime(((third?.impactAt ?? 0) - (second?.impactAt ?? 0)) * 1000);
    expect(director.getSnapshot().displayedHp).toBe(70);
  });

  it('lets go of the show when it is over, so the screen shows the published state again', () => {
    director.observe(boss({ hp: 100, revealed: false }));
    director.observe(boss({ hp: 90, right: [0], revealed: true }));
    const ends = director.getSnapshot().plan?.endsAt ?? 0;
    vi.advanceTimersByTime(ends * 1000 + 50);
    expect(director.getSnapshot().plan).toBeNull();
  });

  it('measures how long the show has been running', () => {
    director.observe(boss({ hp: 100, revealed: false }));
    director.observe(boss({ hp: 90, right: [0], revealed: true }));
    vi.advanceTimersByTime(1500);
    expect(director.elapsed()).toBeCloseTo(1.5, 1);
  });

  it('does not replay a round that was already on the screen when it opened or reconnected', () => {
    director.observe(boss({ hp: 70, right: [0, 1, 2], revealed: true }));
    expect(director.getSnapshot().plan).toBeNull();
    director.observe(boss({ hp: 70, right: [0, 1, 2], revealed: true }));
    expect(director.getSnapshot().plan).toBeNull();
  });

  it('plays a round only once, even if the same reveal arrives again', () => {
    director.observe(boss({ hp: 100, revealed: false }));
    director.observe(boss({ hp: 90, right: [0], revealed: true }));
    const ends = director.getSnapshot().plan?.endsAt ?? 0;
    vi.advanceTimersByTime(ends * 1000 + 50);
    director.observe(boss({ hp: 90, right: [0], revealed: true }));
    expect(director.getSnapshot().plan).toBeNull();
    expect(director.getSnapshot().round).toBe(1);
  });

  it('keeps playing when a later view only repeats the same published result', () => {
    director.observe(boss({ hp: 100, revealed: false }));
    director.observe(boss({ hp: 80, right: [0, 1], revealed: true }));
    director.observe(boss({ hp: 80, right: [0, 1], revealed: true }));
    expect(director.getSnapshot().plan).not.toBeNull();
  });

  it('ends the show when the published result changes under it (a reopened answer)', () => {
    director.observe(boss({ hp: 100, revealed: false }));
    director.observe(boss({ hp: 70, right: [0, 1, 2], revealed: true }));
    director.observe(boss({ hp: 100, revealed: false }));
    expect(director.getSnapshot().plan).toBeNull();
  });

  it('plays the next round after the previous one', () => {
    director.observe(boss({ hp: 100, revealed: false, index: 0 }));
    director.observe(boss({ hp: 90, right: [0], revealed: true, index: 0 }));
    vi.advanceTimersByTime(20_000);
    director.observe(boss({ hp: 90, revealed: false, index: 1 }));
    director.observe(boss({ hp: 80, right: [3], revealed: true, index: 1 }));
    expect(director.getSnapshot().plan?.key).toBe('boss:1');
    expect(director.getSnapshot().round).toBe(2);
  });

  it('shows nothing when nobody answered right', () => {
    director.observe(boss({ hp: 60, revealed: false }));
    director.observe(boss({ hp: 60, right: [], revealed: true }));
    expect(director.getSnapshot().plan).toBeNull();
  });

  it('does not animate with reduced motion', () => {
    reduced = true;
    director.observe(boss({ hp: 100, revealed: false }));
    director.observe(boss({ hp: 70, right: [0, 1, 2], revealed: true }));
    expect(director.getSnapshot().plan).toBeNull();
  });

  it('tells its listeners about each change, and stops when they unsubscribe', () => {
    const listener = vi.fn();
    const unsubscribe = director.subscribe(listener);
    director.observe(boss({ hp: 100, revealed: false }));
    director.observe(boss({ hp: 90, right: [0], revealed: true }));
    expect(listener).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(20_000);
    const calls = listener.mock.calls.length;
    expect(calls).toBeGreaterThanOrEqual(3);
    unsubscribe();
    director.observe(boss({ hp: 90, revealed: false, index: 1 }));
    director.observe(boss({ hp: 80, right: [0], revealed: true, index: 1 }));
    expect(listener).toHaveBeenCalledTimes(calls);
  });
});
