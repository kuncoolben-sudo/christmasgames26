import {
  BOSS_MAX_HP,
  PROTOCOL_VERSION,
  type DisplayView,
  type FlowView,
  type PublicTeamView,
  type ScannerView,
  type ScoredTeamView,
  type StateSyncPayload,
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
  return { phase: 'lobby', paused: false, status: 'active', question: null, ...overrides };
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
    version: 1,
    flow: flow(),
    teams: teacherTeams(),
    boss: { hp: BOSS_MAX_HP, maxHp: BOSS_MAX_HP },
    allowedCommands: ['advance', 'pause', 'rename_team', 'end_session'],
    nextStep: 'start_game',
    persistence: 'ok',
    deviceEpoch: 0,
    recentEvents: [],
    ...overrides,
  };
}

export function displayView(overrides: Partial<DisplayView> = {}): DisplayView {
  return {
    role: 'display',
    sessionId: 'session-1',
    title: 'Class 5/2 Christmas party',
    version: 1,
    flow: flow(),
    teams: scoredTeams(),
    boss: { hp: BOSS_MAX_HP, maxHp: BOSS_MAX_HP },
    ...overrides,
  };
}

export function scannerView(overrides: Partial<ScannerView> = {}): ScannerView {
  return {
    role: 'scanner',
    sessionId: 'session-1',
    title: 'Class 5/2 Christmas party',
    version: 1,
    flow: flow(),
    teams: publicTeams(),
    acceptingAnswers: false,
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
