import { OPTION_KEYS, type OptionKey } from '@reindeer/shared';
import type { Classroom } from '../lib/classroom';
import { waitFor } from '../lib/stats';

/** Any option that is not `key` — a wrong answer. */
export const otherThan = (key: OptionKey): OptionKey => OPTION_KEYS.find((k) => k !== key) ?? 'A';

/** Advances until a question is open for answers that is not the one in `after` (or any, if `after` is null). */
export async function toOpenQuestion(room: Classroom, after: string | null): Promise<string> {
  for (let i = 0; i < 40; i += 1) {
    const cursor = room.teacherView.flow.question;
    const id = cursor ? `${cursor.activity}:${String(cursor.index)}` : null;
    if (cursor?.status === 'open' && id !== after) return id ?? '';
    await room.advance();
  }
  throw new Error('no question opened within 40 steps');
}

/** Waits until the three screens agree on one version and it has not moved for a moment. */
export async function settled(room: Classroom): Promise<number> {
  let last = -1;
  let since = Date.now();
  await waitFor(
    () => {
      const versions = room.devices.map((d) => d.version);
      const version = versions[0] ?? -1;
      const same = versions.every((v) => v === version);
      if (!same || version !== last) {
        last = same ? version : -1;
        since = Date.now();
        return false;
      }
      return Date.now() - since >= 150;
    },
    'the three screens to agree on a version',
    { timeoutMs: 10_000 },
  );
  return last;
}

/** How many times each device has connected and been synced so far (to tell a reconnect from the old connection). */
export interface DeviceCounters {
  connects: number[];
  syncs: number[];
}

export const deviceCounters = (room: Classroom): DeviceCounters => ({
  connects: room.devices.map((d) => d.connects),
  syncs: room.devices.map((d) => d.syncs),
});

/** After a restart or a hand-over: every device reconnected by itself and holds a fresh snapshot. Returns the ms it took. */
export async function awaitReconnect(room: Classroom, before: DeviceCounters): Promise<number> {
  const since = Date.now();
  await waitFor(
    () =>
      room.devices.every(
        (d, i) =>
          d.socket.connected &&
          d.connects > (before.connects[i] ?? 0) &&
          d.syncs > (before.syncs[i] ?? 0),
      ),
    'all three devices to reconnect and receive a snapshot',
    { timeoutMs: 20_000 },
  );
  return Date.now() - since;
}
