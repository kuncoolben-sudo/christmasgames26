import {
  BOSS_MAX_HP,
  OPTION_KEYS,
  PROTOCOL_VERSION,
  type AnswerOutcome,
  type DisplayQuestionView,
  type DisplayView,
  type FlowView,
  type OptionKey,
  type PublicQuestion,
  type PublicTeamView,
  type RaceView,
  type ScannerView,
  type ScoredTeamView,
  type StateSyncPayload,
  type TeacherAnswerView,
  type TeacherQuestionView,
  type TeacherTeamView,
  type TeacherView,
} from '@reindeer/shared';
import type { RealtimeSnapshot } from '../src/lib/realtime';

/**
 * Valid-by-construction snapshots for tests. They are typed against `@reindeer/shared`, and the realtime tests parse
 * them with the real zod schemas, so a fixture that drifts from the contract fails loudly.
 */

const TEAM_STYLES: readonly { name: string; color: string; emoji: string }[] = [
  { name: 'Rudolph', color: '#e63946', emoji: '⭐' },
  { name: 'Dasher', color: '#f77f00', emoji: '🎁' },
  { name: 'Dancer', color: '#fcbf49', emoji: '🔔' },
  { name: 'Prancer', color: '#2a9d8f', emoji: '🍪' },
  { name: 'Vixen', color: '#52b788', emoji: '🧦' },
  { name: 'Comet', color: '#4cc9f0', emoji: '☄️' },
  { name: 'Cupid', color: '#4361ee', emoji: '💘' },
  { name: 'Donner', color: '#9b5de5', emoji: '⛈️' },
  { name: 'Blitzen', color: '#f72585', emoji: '⚡' },
  { name: 'Holly', color: '#a68a7e', emoji: '🌿' },
];

export function publicTeams(): PublicTeamView[] {
  return TEAM_STYLES.map((style, index) => ({
    id: `team-${index + 1}`,
    teamNo: index + 1,
    ...style,
  }));
}

export function scoredTeams(scores: readonly number[] = []): ScoredTeamView[] {
  return publicTeams().map((team, index) => ({ ...team, score: scores[index] ?? 0 }));
}

export function teacherTeams(scores: readonly number[] = []): TeacherTeamView[] {
  return scoredTeams(scores).map((team) => ({
    ...team,
    cardCode: `T${team.teamNo.toString().padStart(2, '0')}`,
    correctCount: Math.floor(team.score / 10),
  }));
}

export function flow(overrides: Partial<FlowView> = {}): FlowView {
  return {
    phase: 'lobby',
    paused: false,
    status: 'active',
    question: null,
    storyReplays: 0,
    ...overrides,
  };
}

/** A flow that sits inside the first emoji question. */
export function questionFlow(
  status: 'presenting' | 'open' | 'closed' | 'revealed' = 'open',
  overrides: Partial<FlowView> = {},
): FlowView {
  return flow({
    phase: 'emoji_question',
    question: { activity: 'emoji_challenge', index: 0, total: 10, status },
    ...overrides,
  });
}

export function teacherView(overrides: Partial<TeacherView> = {}): TeacherView {
  return {
    role: 'teacher',
    sessionId: 'session-1',
    title: 'Class 5/2 Christmas party',
    game: 'christmas',
    version: 1,
    flow: flow(),
    teams: teacherTeams(),
    boss: { hp: BOSS_MAX_HP, maxHp: BOSS_MAX_HP },
    allowedCommands: ['advance', 'pause', 'rename_team', 'end_session'],
    nextStep: 'start_game',
    persistence: 'ok',
    deviceEpoch: 0,
    recentEvents: [],
    activeQuestion: null,
    ...overrides,
  };
}

export interface RaceOptions {
  legs?: RaceView['legs'];
  runningLeg?: RaceView['runningLeg'];
  /** Where team n (1-based) stands: `to[n - 1]` track units. Teams that are not listed stand on the start line. */
  to?: readonly number[];
  /** Where team n started the run on the screen; defaults to `to` (nothing is running). */
  from?: readonly number[];
  awards?: RaceView['awards'];
}

/**
 * The race of a game in which team n stands `to[n - 1]` units along the track. Ranks follow the positions here (the
 * server ranks by published points, which orders teams the same way once a race screen is up).
 */
export function raceView(options: RaceOptions = {}): RaceView {
  const to = options.to ?? [];
  const from = options.from ?? to;
  const positionOf = (index: number) => to[index] ?? 0;
  return {
    legs: options.legs ?? 0,
    runningLeg: options.runningLeg ?? null,
    standings: publicTeams().map((team, index) => ({
      teamId: team.id,
      from: from[index] ?? 0,
      to: positionOf(index),
      rank: 1 + to.filter((_, other) => positionOf(other) > positionOf(index)).length,
    })),
    awards: options.awards ?? [],
  };
}

export function displayView(overrides: Partial<DisplayView> = {}): DisplayView {
  return {
    role: 'display',
    sessionId: 'session-1',
    title: 'Class 5/2 Christmas party',
    game: 'christmas',
    version: 1,
    flow: flow(),
    teams: scoredTeams(),
    boss: { hp: BOSS_MAX_HP, maxHp: BOSS_MAX_HP },
    race: raceView(),
    activeQuestion: null,
    ...overrides,
  };
}

export function scannerView(overrides: Partial<ScannerView> = {}): ScannerView {
  return {
    role: 'scanner',
    sessionId: 'session-1',
    title: 'Class 5/2 Christmas party',
    game: 'christmas',
    version: 1,
    flow: flow(),
    teams: publicTeams(),
    acceptingAnswers: false,
    answeredTeamIds: [],
    reopenedTeamIds: [],
    nextStep: null,
    controls: [],
    ...overrides,
  };
}

/** The `state:sync` envelope the server wraps around a view. */
export function syncPayload<V extends { version: number }>(
  view: V,
  serverTime = 1_700_000_000_000,
): StateSyncPayload<V> {
  return { protocol: PROTOCOL_VERSION, version: view.version, serverTime, view };
}

/** A realtime snapshot as the hooks deliver it: connected, 12 ms round trip, nothing received yet. */
export function snapshot<V>(overrides: Partial<RealtimeSnapshot<V>> = {}): RealtimeSnapshot<V> {
  return {
    status: 'connected',
    networkOnline: true,
    view: null,
    presence: null,
    failure: null,
    rttMs: 12,
    lastSyncAt: null,
    clockOffsetMs: 0,
    attempt: 0,
    ...overrides,
  };
}

// ---- questions -------------------------------------------------------------------------------------------------------

/** The first sample emoji question as clients receive it (no answer key). The key is "B". */
export function emojiContent(): PublicQuestion {
  return {
    id: 'emoji-01',
    activity: 'emoji_challenge',
    prompt: { emoji: '🎄', hintTh: 'ต้นคริสต์มาส' },
    options: [
      { key: 'A', text: 'Gift' },
      { key: 'B', text: 'Christmas tree' },
      { key: 'C', text: 'Candle' },
      { key: 'D', text: 'Stocking' },
    ],
  };
}

/** The first sample picture question as clients receive it. The key is "A". */
export function pictureContent(): PublicQuestion {
  return {
    id: 'picture-01',
    activity: 'picture_quiz',
    prompt: { textTh: 'ภาพไหนคือ “ต้นคริสต์มาส”' },
    options: [
      { key: 'A', image: 'picture-quiz/01-a.webp', altTh: 'ต้นคริสต์มาส' },
      { key: 'B', image: 'picture-quiz/01-b.webp', altTh: 'กระดิ่ง' },
      { key: 'C', image: 'picture-quiz/01-c.webp', altTh: 'ถุงเท้า' },
      { key: 'D', image: 'picture-quiz/01-d.webp', altTh: 'ตุ๊กตาหิมะ' },
    ],
  };
}

/** The first sample boss question as clients receive it. The key is "A". */
export function bossContent(): PublicQuestion {
  return {
    id: 'boss-01',
    activity: 'boss_battle',
    prompt: { text: 'What does Santa say?', textTh: 'ซานตาคลอสพูดว่าอะไร' },
    options: [
      { key: 'A', text: 'Ho ho ho!' },
      { key: 'B', text: 'Moo moo!' },
      { key: 'C', text: 'Quack quack!' },
      { key: 'D', text: 'Woof woof!' },
    ],
  };
}

/** The projector's question: answer ticks for the given team numbers, no result until `reveal` is given. */
export function displayQuestion(
  overrides: Partial<DisplayQuestionView> & { answeredTeamNos?: readonly number[] } = {},
): DisplayQuestionView {
  const { answeredTeamNos = [], ...rest } = overrides;
  return {
    content: emojiContent(),
    answeredTeamIds: answeredTeamNos.map((no) => `team-${no}`),
    reveal: null,
    ...rest,
  };
}

/**
 * The reveal the projector gets: the right letter and a result for each of the ten teams. `outcomes` maps a team
 * number to how it did (teams not listed gave no answer); a wrong team chose the letter after the right one.
 */
export function revealOf(
  correct: OptionKey,
  outcomes: Readonly<Record<number, AnswerOutcome>> = {},
): NonNullable<DisplayQuestionView['reveal']> {
  const wrong: OptionKey =
    correct === 'D' ? 'A' : (OPTION_KEYS[OPTION_KEYS.indexOf(correct) + 1] ?? 'A');
  return {
    correct,
    results: publicTeams().map((team) => {
      const outcome = outcomes[team.teamNo] ?? 'none';
      return {
        teamId: team.id,
        option: outcome === 'correct' ? correct : outcome === 'wrong' ? wrong : null,
        outcome,
        points: outcome === 'correct' ? 10 : 0,
      };
    }),
  };
}

/** One team's row in the teacher's question view. */
export function teacherAnswer(
  teamNo: number,
  overrides: Partial<TeacherAnswerView> = {},
): TeacherAnswerView {
  return {
    teamId: `team-${teamNo}`,
    option: null,
    correct: null,
    source: null,
    reopened: false,
    ...overrides,
  };
}

/** The teacher's question: the key and ten answer rows; `answers` maps team number → option the team chose. */
export function teacherQuestion(
  answers: Readonly<Record<number, OptionKey>> = {},
  overrides: Partial<TeacherQuestionView> = {},
): TeacherQuestionView {
  const content = overrides.content ?? emojiContent();
  const key: OptionKey = overrides.correct ?? 'B';
  return {
    content,
    correct: key,
    answers: publicTeams().map((team) => {
      const option = answers[team.teamNo] ?? null;
      return teacherAnswer(team.teamNo, {
        option,
        correct: option === null ? null : option === key,
        source: option === null ? null : 'scanner',
      });
    }),
    ...overrides,
  };
}
