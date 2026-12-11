import { describe, expect, it } from 'vitest';
import { QuestionManager } from '../src/game/question-manager';
import {
  flowSnapshotSchema,
  SnapshotError,
  stateFromStored,
  toSessionSnapshot,
  toStoredSession,
} from '../src/game/snapshot';
import { createInitialState, type EngineState } from '../src/game/state';
import { createTeams } from '../src/game/team-manager';
import { reduce, type MachineContext } from '../src/game/machine';
import { randomIds } from '../src/util/clock';
import type { StoredSession } from '../src/db/repositories/types';
import { sampleContent } from './helpers';

const NOW = new Date('2026-12-10T09:00:00.000Z');

async function build(): Promise<{
  state: EngineState;
  questions: QuestionManager;
  stored: StoredSession;
}> {
  const content = await sampleContent();
  const questions = new QuestionManager(content.questions);
  const state = createInitialState({
    sessionId: '22222222-2222-4222-8222-222222222222',
    teacherId: '33333333-3333-4333-8333-333333333333',
    title: 'Snapshot test',
    contentVersion: content.version,
    teams: createTeams(content.teams, randomIds),
    now: NOW,
  });
  return { state, questions, stored: toStoredSession(state, questions.toRecords(randomIds)) };
}

function advanceTo(state: EngineState, steps: number, questions: QuestionManager): EngineState {
  let current = state;
  for (let i = 0; i < steps; i += 1) {
    const r = reduce(
      current,
      { type: 'advance', expectedVersion: current.version },
      {
        questionCounts: questions.counts(),
        now: NOW,
        actor: { role: 'teacher', id: 't' },
        isCorrect: (activity, index, option) => questions.isCorrect(activity, index, option),
        newId: () => randomIds.uuid(),
      },
    );
    if (!r.ok) throw new Error(r.error.message);
    current = r.state;
  }
  return current;
}

describe('flow snapshot', () => {
  it('round-trips every position of the lesson (store → load gives an identical state)', async () => {
    const { state: initial, questions } = await build();
    let state = initial;
    for (let step = 0; step <= 110; step += 1) {
      const stored = toStoredSession(state, questions.toRecords(randomIds));
      // what the database would hand back: plain JSON
      const reloaded = stateFromStored(
        structuredClone(JSON.parse(JSON.stringify(stored))) as StoredSession,
        questions.counts(),
      );
      expect(reloaded).toEqual(state);
      if (state.phase === 'finished') break;
      state = advanceTo(state, 1, questions);
    }
  });

  it('writes the documented shape (docs/DATABASE.md §5) and nothing else', async () => {
    const { state, questions } = await build();
    const mid = advanceTo(state, 3, questions); // lobby → intro → emoji_intro → emoji_question (Q1 presenting)
    const snapshot = toSessionSnapshot(mid);
    expect(snapshot.engineState).toEqual({
      schemaVersion: 2,
      phase: 'emoji_question',
      paused: false,
      question: { activity: 'emoji_challenge', index: 0, status: 'presenting' },
      boss: { hp: 100, maxHp: 100 },
      reopened: [],
    });
    expect(flowSnapshotSchema.safeParse(snapshot.engineState).success).toBe(true);
    expect(snapshot.teams).toHaveLength(10);
    expect(Object.keys(snapshot.teams[0]!).sort()).toEqual(['correctCount', 'id', 'name', 'score']);
  });
});

describe('restoring a stored session refuses corrupt data', () => {
  const corrupt = async (mutate: (stored: StoredSession) => void): Promise<unknown> => {
    const { questions, stored } = await build();
    const copy = structuredClone(stored);
    mutate(copy);
    try {
      return stateFromStored(copy, questions.counts());
    } catch (error) {
      return error;
    }
  };

  it('unknown schemaVersion', async () => {
    const error = await corrupt((s) => {
      s.session.engineState = { ...(s.session.engineState as object), schemaVersion: 3 };
    });
    expect(error).toBeInstanceOf(SnapshotError);
    expect((error as Error).message).toMatch(/unsupported or corrupt/);
  });

  it('garbage engine_state', async () => {
    expect(await corrupt((s) => (s.session.engineState = 'nope'))).toBeInstanceOf(SnapshotError);
    expect(await corrupt((s) => (s.session.engineState = null))).toBeInstanceOf(SnapshotError);
    expect(
      await corrupt(
        (s) => (s.session.engineState = { ...(s.session.engineState as object), extra: 1 }),
      ),
    ).toBeInstanceOf(SnapshotError);
  });

  it('column and snapshot disagree', async () => {
    expect(await corrupt((s) => (s.session.phase = 'intro'))).toBeInstanceOf(SnapshotError);
    expect(await corrupt((s) => (s.session.paused = true))).toBeInstanceOf(SnapshotError);
  });

  it('status says finished but the phase is not', async () => {
    expect(await corrupt((s) => (s.session.status = 'finished'))).toBeInstanceOf(SnapshotError);
  });

  it('wrong number of teams', async () => {
    expect(await corrupt((s) => s.teams.pop())).toBeInstanceOf(SnapshotError);
  });

  it('question cursor missing / not allowed / out of range / wrong activity', async () => {
    const { state, questions } = await build();
    const inQuestions = advanceTo(state, 9, questions);
    const base = toStoredSession(inQuestions, questions.toRecords(randomIds));
    const withFlow = (patch: Record<string, unknown>) => {
      const copy = structuredClone(base);
      copy.session.engineState = { ...(copy.session.engineState as object), ...patch };
      return copy;
    };
    const attempt = (s: StoredSession): unknown => {
      try {
        return stateFromStored(s, questions.counts());
      } catch (e) {
        return e;
      }
    };
    expect(attempt(withFlow({ question: null }))).toBeInstanceOf(SnapshotError);
    expect(
      attempt(withFlow({ question: { activity: 'emoji_challenge', index: 10, status: 'open' } })),
    ).toBeInstanceOf(SnapshotError);
    expect(
      attempt(withFlow({ question: { activity: 'boss_battle', index: 0, status: 'open' } })),
    ).toBeInstanceOf(SnapshotError);
    // a cursor outside a question phase
    const lobby = toStoredSession(state, questions.toRecords(randomIds));
    lobby.session.engineState = {
      ...(lobby.session.engineState as object),
      question: { activity: 'emoji_challenge', index: 0, status: 'open' },
    };
    expect(attempt(lobby)).toBeInstanceOf(SnapshotError);
  });

  it('boss hp above max', async () => {
    expect(
      await corrupt((s) => {
        s.session.engineState = {
          ...(s.session.engineState as object),
          boss: { hp: 101, maxHp: 100 },
        };
      }),
    ).toBeInstanceOf(SnapshotError);
  });
});

describe('answers in a stored session', () => {
  const ctxFor = (questions: QuestionManager): MachineContext => ({
    questionCounts: questions.counts(),
    now: NOW,
    actor: { role: 'teacher', id: 't' },
    isCorrect: (activity, index, option) => questions.isCorrect(activity, index, option),
    newId: (() => {
      let n = 0;
      return () => `00000000-0000-4000-8000-${String((n += 1)).padStart(12, '0')}`;
    })(),
  });

  /** Q1 open; teams 1 (right), 2 (wrong) answered; team 3 answered and was reopened. */
  async function midQuestion() {
    const { state, questions } = await build();
    const ctx = ctxFor(questions);
    const open = advanceTo(state, 4, questions);
    expect(open.question?.status).toBe('open');
    const apply = (from: EngineState, command: Parameters<typeof reduce>[1]): EngineState => {
      const r = reduce(from, command, ctx);
      if (!r.ok) throw new Error(r.error.message);
      return r.state;
    };
    const [t1, t2, t3] = [1, 2, 3].map((n) => open.teams.find((t) => t.teamNo === n)!);
    let current = apply(open, { type: 'manual_answer', teamId: t1!.id, option: 'B' }); // right
    current = apply(current, { type: 'manual_answer', teamId: t2!.id, option: 'A' }); // wrong
    current = apply(current, { type: 'manual_answer', teamId: t3!.id, option: 'B' });
    current = apply(current, { type: 'reopen_answer', teamId: t3!.id });
    return { state: current, questions, t1: t1!, t2: t2!, t3: t3! };
  }

  it('round-trips the answers, the totals and the reopened team through the stored form', async () => {
    const { state, questions, t3 } = await midQuestion();
    expect(state.answers).toHaveLength(2);
    expect(state.reopened).toEqual([t3.id]);
    const stored = toStoredSession(state, questions.toRecords(randomIds));
    expect(stored.answers.map((a) => a.position)).toEqual([1, 1]); // question #1, 1-based
    const reloaded = stateFromStored(
      structuredClone(JSON.parse(JSON.stringify(stored))) as StoredSession,
      questions.counts(),
    );
    expect(reloaded).toEqual(state);
  });

  it('reads a Phase 1/2 snapshot (schema 1, nobody reopened, no answers)', async () => {
    const { state, questions } = await build();
    const stored = toStoredSession(advanceTo(state, 4, questions), questions.toRecords(randomIds));
    const { reopened: _gone, ...flow } = stored.session.engineState as Record<string, unknown>;
    stored.session.engineState = { ...flow, schemaVersion: 1 };
    const reloaded = stateFromStored(stored, questions.counts());
    expect(reloaded.reopened).toEqual([]);
    expect(reloaded.answers).toEqual([]);
  });

  describe('refuses data that does not add up', () => {
    const attempt = async (mutate: (stored: StoredSession, state: EngineState) => void) => {
      const { state, questions } = await midQuestion();
      const stored = structuredClone(toStoredSession(state, questions.toRecords(randomIds)));
      mutate(stored, state);
      try {
        stateFromStored(stored, questions.counts());
        return null;
      } catch (error) {
        expect(error).toBeInstanceOf(SnapshotError);
        return (error as Error).message;
      }
    };
    const withFlow = (stored: StoredSession, patch: Record<string, unknown>) => {
      stored.session.engineState = { ...(stored.session.engineState as object), ...patch };
    };

    it('an answer from a team that is not in the game', async () => {
      expect(await attempt((s) => (s.answers[0]!.teamId = 'ghost'))).toMatch(/unknown team/);
    });

    it('an answer to a question that does not exist', async () => {
      expect(await attempt((s) => (s.answers[0]!.position = 11))).toMatch(/does not exist/);
      expect(await attempt((s) => (s.answers[0]!.position = 0))).toMatch(/does not exist/);
    });

    it('two active answers from one team to one question', async () => {
      expect(
        await attempt((s) => {
          s.answers.push({ ...s.answers[0]!, id: 'another-id' });
        }),
      ).toMatch(/two active answers/);
    });

    it("a team's stored score or correct count that its answers do not give", async () => {
      expect(await attempt((s) => (s.teams.find((t) => t.teamNo === 1)!.score = 20))).toMatch(
        /team 1's stored score/,
      );
      expect(await attempt((s) => (s.teams.find((t) => t.teamNo === 2)!.correctCount = 1))).toMatch(
        /team 2's stored score/,
      );
    });

    it('a boss HP that the answers do not give', async () => {
      expect(await attempt((s) => withFlow(s, { boss: { hp: 90, maxHp: 100 } }))).toMatch(/boss/);
    });

    it('a reopened team that is unknown, already has an answer, or is reopened outside a question', async () => {
      expect(await attempt((s) => withFlow(s, { reopened: ['ghost'] }))).toMatch(/not in the game/);
      expect(await attempt((s, st) => withFlow(s, { reopened: [st.teams[0]!.id] }))).toMatch(
        /already has an answer/,
      );
      expect(
        await attempt((s) => {
          withFlow(s, { phase: 'emoji_intro', question: null });
          s.session.phase = 'emoji_intro';
        }),
      ).toMatch(/outside a question/);
    });
  });
});
