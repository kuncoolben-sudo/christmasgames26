import type { Ack } from '../errors';
import type { StateSyncPayload } from '../domain/views';
import type { DisplayView, Presence, ScannerView, TeacherView } from '../domain/views';
import type { ScannerCommand, TeacherCommand } from './commands';
import type {
  ScanCheckRequest,
  ScanCheckResult,
  ScanSubmitRequest,
  ScanSubmitResult,
} from './scan';

/**
 * Typed Socket.IO event maps — one per role namespace. Used by BOTH the server and the web client so a
 * mismatch is a compile error. Phase 2 added `scan:check` to the scanner map; Phase 3 added `scan:submit`;
 * `scan:command` lets the phone send the next step and the end of the game.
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
  /** The teacher, from the phone: the next step or the end of the game. The server checks it like a dashboard command. */
  'scan:command': (
    command: ScannerCommand,
    ack: (result: Ack<{ version: number }>) => void,
  ) => void;
}

/** Names accepted from each role — everything else is rejected and counted as abuse. */
export const ALLOWED_CLIENT_EVENTS = {
  teacher: ['state:request', 'client:ping', 'teacher:command'],
  display: ['state:request', 'client:ping'],
  scanner: ['state:request', 'client:ping', 'scan:check', 'scan:submit', 'scan:command'],
} as const;

/** Connection parameters shared by server and client (docs/REALTIME_PROTOCOL.md §6, §7). */
export const SOCKET_TUNING = {
  /**
   * Long-polling first, then an upgrade to WebSocket where the network allows it. NOT `['websocket', 'polling']`:
   * Socket.IO does not move on to the second transport when the first one fails to open (`tryAllTransports` is off
   * by default), so a network that refuses WebSocket connections — or silently drops them — would keep a device from
   * ever connecting, retrying the same blocked transport for ever. Starting on plain HTTP works everywhere and the
   * upgrade is best effort. Found and tested in Phase 6 (`npm run smoke:prod`, scenario "a network that blocks
   * WebSockets"); see docs/REALTIME_PROTOCOL.md §6.
   */
  transports: ['polling', 'websocket'],
  pingIntervalMs: 10_000,
  pingTimeoutMs: 8_000,
  reconnectionDelayMs: 500,
  reconnectionDelayMaxMs: 5_000,
  maxPayloadBytes: 64 * 1024,
} as const;
