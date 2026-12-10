import type { ErrorCode, Presence } from '@reindeer/shared';

/**
 * - `idle`        not started (or stopped by its owner)
 * - `connecting`  first attempt in progress / server not reachable yet
 * - `connected`   socket is open (a snapshot may still be on its way — check `view`)
 * - `reconnecting` the connection was lost; the last view stays on screen while we retry
 * - `stopped`     retrying cannot help (signed out, revoked, wrong app version …): see `failure`
 */
export type ConnectionStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'stopped';

export type FailureCode = ErrorCode | 'PROTOCOL_MISMATCH';

export interface Failure {
  code: FailureCode;
  message: string;
}

export interface RealtimeSnapshot<V> {
  status: ConnectionStatus;
  /** `navigator.onLine`, kept live. `false` means the browser itself says there is no network. */
  networkOnline: boolean;
  /** Latest accepted view. Kept while reconnecting so the projector never goes blank. */
  view: V | null;
  /** Live socket counts per role (teacher namespace only). */
  presence: Presence | null;
  failure: Failure | null;
  /** Round trip of the last application-level ping, in ms (`null` while unknown). */
  rttMs: number | null;
  /** Local epoch ms at which the last snapshot was accepted. */
  lastSyncAt: number | null;
  /** Estimated server clock minus local clock, in ms. */
  clockOffsetMs: number | null;
  /** Failed connection attempts since the last successful connection. */
  attempt: number;
}

export type CommandErrorCode = ErrorCode | 'OFFLINE' | 'TIMEOUT' | 'BAD_RESPONSE';

export type CommandResult =
  { ok: true; version: number } | { ok: false; error: { code: CommandErrorCode; message: string } };
