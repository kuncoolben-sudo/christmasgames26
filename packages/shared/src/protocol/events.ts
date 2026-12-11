import type { Ack } from '../errors';
import type { StateSyncPayload } from '../domain/views';
import type { DisplayView, Presence, ScannerView, TeacherView } from '../domain/views';
import type { TeacherCommand } from './commands';
import type {
  ScanCheckRequest,
  ScanCheckResult,
  ScanSubmitRequest,
  ScanSubmitResult,
} from './scan';

/**
 * Typed Socket.IO event maps — one per role namespace. Used by BOTH the server and the web client so a
 * mismatch is a compile error. Phase 2 added `scan:check` to the scanner map; Phase 3 added `scan:submit`.
 */

export type RevokedReason = 'devices_revoked' | 'session_closed';

interface CommonServerToClient {
  'presence:update': (presence: Presence) => void;
  'session:revoked': (payload: { reason: RevokedReason }) => void;
}

export interface TeacherServerToClient extends CommonServerToClient {
  'state:sync': (payload: StateSyncPayload<TeacherView>) => void;
}
export interface DisplayServerToClient extends CommonServerToClient {
  'state:sync': (payload: StateSyncPayload<DisplayView>) => void;
}
export interface ScannerServerToClient extends CommonServerToClient {
  'state:sync': (payload: StateSyncPayload<ScannerView>) => void;
}

interface CommonClientToServer {
  /** Ask the server to re-send the current snapshot (also re-emitted as `state:sync`). */
  'state:request': (ack: (result: Ack<{ version: number }>) => void) => void;
  /** Application-level round trip; the ack carries the server clock (ms). */
  'client:ping': (ack: (serverTimeMs: number) => void) => void;
}

export interface TeacherClientToServer extends CommonClientToServer {
  'teacher:command': (
    command: TeacherCommand,
    ack: (result: Ack<{ version: number }>) => void,
  ) => void;
}
export type DisplayClientToServer = CommonClientToServer;
export interface ScannerClientToServer extends CommonClientToServer {
  /** Dry run: "whose card is this?" Nothing is recorded or scored. */
  'scan:check': (request: ScanCheckRequest, ack: (result: ScanCheckResult) => void) => void;
  /** The answer: "this card shows letter X". The server decides whether it counts. */
  'scan:submit': (request: ScanSubmitRequest, ack: (result: ScanSubmitResult) => void) => void;
}

/** Names accepted from each role — everything else is rejected and counted as abuse. */
export const ALLOWED_CLIENT_EVENTS = {
  teacher: ['state:request', 'client:ping', 'teacher:command'],
  display: ['state:request', 'client:ping'],
  scanner: ['state:request', 'client:ping', 'scan:check', 'scan:submit'],
} as const;

/** Connection parameters shared by server and client (docs/REALTIME_PROTOCOL.md §6, §7). */
export const SOCKET_TUNING = {
  pingIntervalMs: 10_000,
  pingTimeoutMs: 8_000,
  reconnectionDelayMs: 500,
  reconnectionDelayMaxMs: 5_000,
  maxPayloadBytes: 64 * 1024,
} as const;
