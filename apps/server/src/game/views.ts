import type {
  AuditEventView,
  DisplayView,
  FlowView,
  ScannerView,
  TeacherView,
} from '@reindeer/shared';
import { allowedCommands, nextStep } from './machine';
import type { RecentEvent } from './engine';
import type { PersistenceHealth } from './persistence-queue';
import type { EngineState } from './state';

/**
 * Role-specific projections of the engine state — the only shapes that are ever sent to a client.
 * Each builder lists the fields it exposes explicitly (never spreads the state), so a field added to
 * `EngineState` later cannot leak by accident. See docs/REALTIME_PROTOCOL.md §4 for the visibility matrix.
 */

function flowView(state: EngineState): FlowView {
  return {
    phase: state.phase,
    paused: state.paused,
    status: state.status,
    question: state.question
      ? {
          activity: state.question.activity,
          index: state.question.index,
          total: state.question.total,
          status: state.question.status,
        }
      : null,
  };
}

export function toEventView(event: RecentEvent): AuditEventView {
  return {
    id: event.id,
    version: event.version,
    at: event.at,
    type: event.type,
    actorRole: event.actorRole,
    data: { ...event.data },
  };
}

export function buildTeacherView(
  state: EngineState,
  extras: { persistence: PersistenceHealth; recentEvents: readonly RecentEvent[] },
): TeacherView {
  return {
    role: 'teacher',
    sessionId: state.sessionId,
    title: state.title,
    version: state.version,
    flow: flowView(state),
    teams: state.teams.map((t) => ({
      id: t.id,
      teamNo: t.teamNo,
      name: t.name,
      color: t.color,
      emoji: t.emoji,
      score: t.score,
      cardCode: t.cardCode,
      correctCount: t.correctCount,
    })),
    boss: { hp: state.boss.hp, maxHp: state.boss.maxHp },
    allowedCommands: allowedCommands(state),
    nextStep: nextStep(state),
    persistence: extras.persistence,
    deviceEpoch: state.deviceEpoch,
    recentEvents: extras.recentEvents.map(toEventView),
  };
}

export function buildDisplayView(state: EngineState): DisplayView {
  return {
    role: 'display',
    sessionId: state.sessionId,
    title: state.title,
    version: state.version,
    flow: flowView(state),
    teams: state.teams.map((t) => ({
      id: t.id,
      teamNo: t.teamNo,
      name: t.name,
      color: t.color,
      emoji: t.emoji,
      score: t.score,
    })),
    boss: { hp: state.boss.hp, maxHp: state.boss.maxHp },
  };
}

export function buildScannerView(state: EngineState): ScannerView {
  return {
    role: 'scanner',
    sessionId: state.sessionId,
    title: state.title,
    version: state.version,
    flow: flowView(state),
    teams: state.teams.map((t) => ({
      id: t.id,
      teamNo: t.teamNo,
      name: t.name,
      color: t.color,
      emoji: t.emoji,
    })),
    // Scans are accepted only while a question is open and the game is not paused (server re-checks in Phase 3).
    acceptingAnswers:
      state.status === 'active' && !state.paused && state.question?.status === 'open',
  };
}
