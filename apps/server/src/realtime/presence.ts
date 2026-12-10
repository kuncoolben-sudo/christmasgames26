import type { Presence, Role } from '@reindeer/shared';

/**
 * Counts live sockets per role and session. Counters (instead of asking the Socket.IO adapter) keep the logic
 * trivially testable and independent of when the adapter removes a disconnecting socket from its rooms.
 */
export class PresenceTracker {
  private readonly counts = new Map<string, Presence>();

  constructor(private readonly onChange: (sessionId: string, presence: Presence) => void) {}

  get(sessionId: string): Presence {
    const found = this.counts.get(sessionId);
    return found ? { ...found } : { display: 0, scanner: 0, teacher: 0 };
  }

  join(sessionId: string, role: Role): void {
    const next = this.get(sessionId);
    next[role] += 1;
    this.counts.set(sessionId, next);
    this.onChange(sessionId, { ...next });
  }

  leave(sessionId: string, role: Role): void {
    const current = this.counts.get(sessionId);
    if (!current || current[role] === 0) return; // never go negative
    const next = { ...current, [role]: current[role] - 1 };
    if (next.display + next.scanner + next.teacher === 0) this.counts.delete(sessionId);
    else this.counts.set(sessionId, next);
    this.onChange(sessionId, next);
  }
}
