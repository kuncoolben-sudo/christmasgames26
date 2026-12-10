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
import { reduce } from '../src/game/machine';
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
      { questionCounts: questions.counts(), now: NOW, actor: { role: 'teacher', id: 't' } },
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
      schemaVersion: 1,
      phase: 'emoji_question',
      paused: false,
      question: { activity: 'emoji_challenge', index: 0, status: 'presenting' },
      boss: { hp: 100, maxHp: 100 },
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
      s.session.engineState = { ...(s.session.engineState as object), schemaVersion: 2 };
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
