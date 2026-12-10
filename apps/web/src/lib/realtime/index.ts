export {
  RealtimeClient,
  TeacherRealtimeClient,
  createDisplayClient,
  createScannerClient,
  createTeacherClient,
  type RealtimeOptions,
  type RealtimeSocket,
  type SocketFactory,
} from './client';
export { useRealtimeConnection, useRealtimeSnapshot } from './hooks';
export type {
  CommandErrorCode,
  CommandResult,
  ConnectionStatus,
  Failure,
  FailureCode,
  RealtimeSnapshot,
} from './types';
