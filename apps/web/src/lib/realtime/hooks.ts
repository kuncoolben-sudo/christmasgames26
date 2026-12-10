import { useEffect, useSyncExternalStore } from 'react';
import type { RealtimeClient } from './client';
import type { RealtimeSnapshot } from './types';

const IDLE_SNAPSHOT: RealtimeSnapshot<never> = {
  status: 'idle',
  networkOnline: true,
  view: null,
  presence: null,
  failure: null,
  rttMs: null,
  lastSyncAt: null,
  clockOffsetMs: null,
  attempt: 0,
};

const noopSubscribe = (): (() => void) => () => undefined;
const idleSnapshot = (): RealtimeSnapshot<never> => IDLE_SNAPSHOT;

/** Subscribes a component to a realtime client (or to a permanent "idle" snapshot while there is no client). */
export function useRealtimeSnapshot<V extends { version: number }>(
  client: RealtimeClient<V> | null,
): RealtimeSnapshot<V> {
  return useSyncExternalStore<RealtimeSnapshot<V>>(
    client ? client.subscribe : noopSubscribe,
    client ? client.getSnapshot : idleSnapshot,
  );
}

/** Opens the connection while the component is mounted. Safe under React StrictMode (start → stop → start). */
export function useRealtimeConnection<V extends { version: number }>(
  client: RealtimeClient<V>,
): void {
  useEffect(() => {
    client.start();
    return () => client.stop();
  }, [client]);
}
