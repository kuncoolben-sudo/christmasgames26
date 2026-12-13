import { describe, expect, it } from 'vitest';
import {
  PHASES,
  QUESTIONS_PER_ACTIVITY,
  TEACHER_COMMAND_TYPES,
  isQuestionPhase,
  type Phase,
  type TeacherCommand,
} from '@reindeer/shared';
import { allowedCommands, nextStep, reduce, FLOW, type MachineContext } from '../src/game/machine';
import { createInitialState, type EngineState } from '../src/game/state';
import { createTeams } from '../src/game/team-manager';
import { randomIds } from '../src/util/clock';
import { sampleContent } from './helpers';

const NOW = new Date('2026-12-10T09:00:00.000Z');
let idCounter = 0;
const ctx: MachineContext = {
  questionCounts: QUESTIONS_PER_ACTIVITY,
  now: NOW,
  actor: { role: 'teacher', id: 'teacher-1' },
  // The sample content's answer for every question is not needed here: these tests are about the flow, so "A is right".
  isCorrect: (_activity, _index, option) => option === 'A',
  newId: () => `answer-${(idCounter += 1)}`,
};

async function freshState(): Promise<EngineState> {
  const content = await sampleContent();
  return createInitialState({
    sessionId: '11111111-1111-4111-8111-111111111111',
    teacherId: 'teacher-1',
    title: 'Test',
    contentVersion: content.version,
    teams: createTeams(content.teams, randomIds),
    now: NOW,
  });
}

/** Applies a command that must succeed. */
function apply(state: EngineState, command: TeacherCommand): EngineState {
  const result = reduce(state, command, ctx);
  if (!result.ok)
    throw new Error(`${command.type} rejected: ${result.error.code} ${result.error.message}`);
  return result.state;
}

const advance = (state: EngineState): EngineState =>
  apply(state, { type: 'advance', expectedVersion: state.version });

describe('state machine — the whole lesson', () => {
  it('runs lobby → finished in exactly 110 advance steps, bumping the version by one each time', async () => {
    let state = await freshState();
    const visited: Phase[] = [state.phase];
    let steps = 0;
    while (state.phase !== 'finished') {
      const before = state.version;
      state = advance(state);
      steps += 1;
      expect(state.version).toBe(before + 1);
      if (visited[visited.length - 1] !== state.phase) visited.push(state.phase);
      expect(steps).toBeLessThanOrEqual(200); // runaway guard
    }
    expect(steps).toBe(110);
    expect(visited).toEqual([...PHASES]);
    expect(state.status).toBe('finished');
    expect(state.finishedAt).toBe(NOW.toISOString());
    expect(state.startedAt).toBe(NOW.toISOString());
    expect(state.question).toBeNull();
  });

  it('plays 10 + 10 + 5 questions, each through presenting → open → closed → revealed', async () => {
    let state = await freshState();
    const seen: string[] = [];
    while (state.phase !== 'finished') {
      state = advance(state);
      if (state.question) {
        seen.push(`${state.question.activity}:${state.question.index}:${state.question.status}`);
      }
    }
    for (const [activity, count] of Object.entries(QUESTIONS_PER_ACTIVITY)) {
      for (let index = 0; index < count; index += 1) {
        for (const status of ['presenting', 'open', 'closed', 'revealed']) {
          expect(seen).toContain(`${activity}:${index}:${status}`);
        }
      }
      expect(seen).not.toContain(`${activity}:${count}:presenting`);
    }
  });

  it('keeps the flow table aligned with the phase list', () => {
    expect(Object.keys(FLOW).sort()).toEqual([...PHASES].sort());
    let phase: Phase = 'lobby';
    const chain: Phase[] = [phase];
    for (let guard = 0; guard < 30; guard += 1) {
      const node: (typeof FLOW)[Phase] = FLOW[phase];
      if (node.kind === 'terminal') break;
      phase = node.next;
      chain.push(phase);
    }
    expect(chain).toEqual([...PHASES]);
  });

  it('starts every question phase on question 1 with the right total', async () => {
    let state = await freshState();
    while (state.phase !== 'finished') {
      const before = state.phase;
      state = advance(state);
      if (state.phase !== before && isQuestionPhase(state.phase)) {
        expect(state.question).toMatchObject({ index: 0, status: 'presenting' });
        expect(state.question?.total).toBe(QUESTIONS_PER_ACTIVITY[state.question!.activity]);
      }
      if (!isQuestionPhase(state.phase)) expect(state.question).toBeNull();
    }
  });
});

describe('state machine — guards', () => {
  it('rejects a stale expectedVersion without changing anything', async () => {
    const state = await freshState();
    const result = reduce(state, { type: 'advance', expectedVersion: 7 }, ctx);
    expect(result).toMatchObject({ ok: false, error: { code: 'STALE_STATE' } });
  });

  it('makes a double-click harmless: the second advance with the same version is stale', async () => {
    const state = await freshState();
    const once = advance(state);
    const twice = reduce(once, { type: 'advance', expectedVersion: state.version }, ctx);
    expect(twice).toMatchObject({ ok: false, error: { code: 'STALE_STATE' } });
    expect(once.phase).toBe('intro');
  });

  it('cannot pause in the lobby, cannot pause twice, cannot resume when not paused', async () => {
    const lobby = await freshState();
    expect(reduce(lobby, { type: 'pause' }, ctx)).toMatchObject({
      ok: false,
      error: { code: 'INVALID_TRANSITION' },
    });
    const intro = advance(lobby);
    const paused = apply(intro, { type: 'pause' });
    expect(paused.paused).toBe(true);
    expect(reduce(paused, { type: 'pause' }, ctx)).toMatchObject({ ok: false });
    expect(reduce(intro, { type: 'resume' }, ctx)).toMatchObject({ ok: false });
    expect(apply(paused, { type: 'resume' }).paused).toBe(false);
  });

  it('refuses to advance while paused', async () => {
    const paused = apply(advance(await freshState()), { type: 'pause' });
    expect(reduce(paused, { type: 'advance', expectedVersion: paused.version }, ctx)).toMatchObject(
      {
        ok: false,
        error: { code: 'GAME_PAUSED' },
      },
    );
  });

  it('checks the version before the pause flag (stale wins), as documented', async () => {
    const paused = apply(advance(await freshState()), { type: 'pause' });
    expect(reduce(paused, { type: 'advance', expectedVersion: 0 }, ctx)).toMatchObject({
      error: { code: 'STALE_STATE' },
    });
  });

  it('end_session aborts the game and every later command is refused', async () => {
    const state = advance(await freshState());
    const ended = apply(state, { type: 'end_session', expectedVersion: state.version });
    expect(ended.status).toBe('aborted');
    expect(ended.finishedAt).toBe(NOW.toISOString());
    for (const type of TEACHER_COMMAND_TYPES) {
      const teamId = ended.teams[0]!.id;
      const command: TeacherCommand =
        type === 'rename_team'
          ? { type, teamId, name: 'X' }
          : type === 'reopen_answer'
            ? { type, teamId }
            : type === 'manual_answer'
              ? { type, teamId, option: 'A' }
              : type === 'advance' || type === 'end_session'
                ? { type, expectedVersion: ended.version }
                : { type };
      expect(reduce(ended, command, ctx)).toMatchObject({
        ok: false,
        error: { code: 'SESSION_CLOSED' },
      });
    }
    expect(allowedCommands(ended)).toEqual([]);
    expect(nextStep(ended)).toBeNull();
  });

  it('refuses everything once the lesson has finished', async () => {
    let state = await freshState();
    while (state.phase !== 'finished') state = advance(state);
    expect(reduce(state, { type: 'advance', expectedVersion: state.version }, ctx)).toMatchObject({
      error: { code: 'SESSION_CLOSED' },
    });
  });

  it('end_session while paused clears the pause', async () => {
    const paused = apply(advance(await freshState()), { type: 'pause' });
    const ended = apply(paused, { type: 'end_session', expectedVersion: paused.version });
    expect(ended.paused).toBe(false);
  });
});

describe('state machine — team renaming', () => {
  it('renames a team (version + audit event) and ignores a rename to the same name', async () => {
    const state = await freshState();
    const team = state.teams[2]!;
    const result = reduce(state, { type: 'rename_team', teamId: team.id, name: 'Snowflakes' }, ctx);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.teams[2]!.name).toBe('Snowflakes');
    expect(result.state.version).toBe(state.version + 1);
    expect(result.events).toEqual([
      { type: 'team_renamed', data: { teamNo: team.teamNo, from: team.name, to: 'Snowflakes' } },
    ]);

    const same = reduce(
      result.state,
      { type: 'rename_team', teamId: team.id, name: 'Snowflakes' },
      ctx,
    );
    expect(same.ok).toBe(true);
    if (same.ok) {
      expect(same.state).toBe(result.state); // untouched: no version bump, no event
      expect(same.events).toEqual([]);
    }
  });

  it('rejects unknown teams and leaves the roster alone', async () => {
    const state = await freshState();
    expect(reduce(state, { type: 'rename_team', teamId: 'nope', name: 'X' }, ctx)).toMatchObject({
      ok: false,
      error: { code: 'NOT_FOUND' },
    });
  });

  it('is allowed while paused', async () => {
    const paused = apply(advance(await freshState()), { type: 'pause' });
    const renamed = apply(paused, {
      type: 'rename_team',
      teamId: paused.teams[0]!.id,
      name: 'Renamed',
    });
    expect(renamed.teams[0]!.name).toBe('Renamed');
    expect(renamed.paused).toBe(true);
  });
});

describe('replaying the story', () => {
  async function stateAt(phase: Phase): Promise<EngineState> {
    let state = await freshState();
    for (let step = 0; step < 120 && state.phase !== phase; step += 1) state = advance(state);
    expect(state.phase).toBe(phase);
    return state;
  }

  it.each(['intro', 'ending'] as const)(
    'counts a replay in the %s and keeps the phase, the version moves on',
    async (phase) => {
      const state = await stateAt(phase);
      const result = reduce(state, { type: 'replay_story' }, ctx);
      if (!result.ok) throw new Error(result.error.message);
      expect(result.state.phase).toBe(phase);
      expect(result.state.storyReplays).toBe(1);
      expect(result.state.version).toBe(state.version + 1);
      expect(result.events).toEqual([{ type: 'story_replayed', data: { phase } }]);
      const again = apply(result.state, { type: 'replay_story' });
      expect(again.storyReplays).toBe(2);
    },
  );

  it('is refused on every live screen that is not a film', async () => {
    for (const phase of PHASES.filter((p) => p !== 'intro' && p !== 'ending' && p !== 'finished')) {
      const state = await stateAt(phase);
      const result = reduce(state, { type: 'replay_story' }, ctx);
      expect(result.ok, phase).toBe(false);
      if (!result.ok) expect(result.error.code).toBe('INVALID_TRANSITION');
      expect(allowedCommands(state)).not.toContain('replay_story');
    }
  });

  it('waits for the teacher to resume when the game is paused', async () => {
    const paused = apply(await stateAt('intro'), { type: 'pause' });
    const result = reduce(paused, { type: 'replay_story' }, ctx);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('GAME_PAUSED');
  });

  it('is offered in the opening and the ending', async () => {
    expect(allowedCommands(await stateAt('intro'))).toContain('replay_story');
    expect(allowedCommands(await stateAt('ending'))).toContain('replay_story');
  });
});

describe('allowedCommands and nextStep', () => {
  it('advertise exactly what the machine accepts (checked against reduce at every step)', async () => {
    let state = await freshState();
    for (let step = 0; step < 120 && state.status === 'active'; step += 1) {
      const allowed = allowedCommands(state);
      const probes: Record<string, TeacherCommand> = {
        advance: { type: 'advance', expectedVersion: state.version },
        pause: { type: 'pause' },
        resume: { type: 'resume' },
        rename_team: { type: 'rename_team', teamId: state.teams[0]!.id, name: `Team ${step}` },
        reopen_answer: { type: 'reopen_answer', teamId: state.teams[0]!.id },
        manual_answer: { type: 'manual_answer', teamId: state.teams[0]!.id, option: 'A' },
        replay_story: { type: 'replay_story' },
        end_session: { type: 'end_session', expectedVersion: state.version },
      };
      for (const type of TEACHER_COMMAND_TYPES) {
        const accepted = reduce(state, probes[type]!, ctx).ok;
        expect(accepted, `${type} at ${state.phase}/${state.question?.status ?? '-'}`).toBe(
          allowed.includes(type),
        );
      }
      if (step % 7 === 3 && state.phase !== 'lobby') {
        state = apply(state, { type: 'pause' });
        expect(allowedCommands(state)).toEqual(['resume', 'rename_team', 'end_session']);
        state = apply(state, { type: 'resume' });
      }
      state = advance(state);
    }
  });

  it('names the next step for every kind of position', async () => {
    let state = await freshState();
    const keys: string[] = [];
    while (state.phase !== 'finished') {
      keys.push(nextStep(state) ?? 'null');
      state = advance(state);
    }
    expect(new Set(keys)).toEqual(
      new Set([
        'start_game',
        'continue',
        'begin_questions',
        'open_question',
        'close_question',
        'reveal_answer',
        'next_question',
        'show_race',
        'show_results',
        'finish_game',
      ]),
    );
    expect(nextStep(state)).toBeNull();
    expect(keys[0]).toBe('start_game');
    expect(keys[keys.length - 1]).toBe('finish_game');
  });
});

describe('state machine — invariants under random command sequences', () => {
  it('never produces an inconsistent state and only ever moves the version by 0 or 1', async () => {
    // Deterministic pseudo-random generator so a failure is reproducible.
    let seed = 20261210;
    const random = (): number => {
      seed = (seed * 1664525 + 1013904223) % 2 ** 32;
      return seed / 2 ** 32;
    };
    for (let run = 0; run < 40; run += 1) {
      let state = await freshState();
      for (let step = 0; step < 150; step += 1) {
        const roll = random();
        const command: TeacherCommand =
          roll < 0.55
            ? {
                type: 'advance',
                expectedVersion: random() < 0.9 ? state.version : state.version + 3,
              }
            : roll < 0.7
              ? { type: 'pause' }
              : roll < 0.85
                ? { type: 'resume' }
                : roll < 0.97
                  ? {
                      type: 'rename_team',
                      teamId: state.teams[Math.floor(random() * 12)]?.id ?? 'x',
                      name: `N${step}`,
                    }
                  : { type: 'end_session', expectedVersion: state.version };
        const result = reduce(state, command, ctx);
        if (!result.ok) continue;
        expect([state.version, state.version + 1]).toContain(result.state.version);
        state = result.state;

        expect(state.teams).toHaveLength(10);
        expect(state.boss).toEqual({ hp: 100, maxHp: 100 });
        expect(isQuestionPhase(state.phase)).toBe(state.question !== null);
        if (state.question) {
          expect(state.question.index).toBeGreaterThanOrEqual(0);
          expect(state.question.index).toBeLessThan(state.question.total);
        }
        if (state.paused) expect(state.status).toBe('active');
        expect(state.status === 'finished').toBe(state.phase === 'finished');
      }
    }
  });
});
