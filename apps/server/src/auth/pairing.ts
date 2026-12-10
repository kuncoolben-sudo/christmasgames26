import { randomInt } from 'node:crypto';
import { PAIRING_CODE_ALPHABET, PAIRING_CODE_LENGTH, type DeviceRole } from '@reindeer/shared';
import { systemClock, type Clock } from '../util/clock';

/**
 * One-time device pairing codes (docs/SECURITY.md §3). Held in memory on purpose: a restart simply invalidates
 * pending codes (they live 5 minutes). Redemption is single-use.
 */

export interface PairingGrant {
  sessionId: string;
  role: DeviceRole;
  teacherId: string;
}

interface Entry extends PairingGrant {
  expiresAt: number;
}

export class PairingStore {
  private readonly byCode = new Map<string, Entry>();
  private readonly byTarget = new Map<string, string>();

  constructor(
    private readonly ttlMs: number,
    private readonly clock: Clock = systemClock,
    private readonly randomIndex: (max: number) => number = (max) => randomInt(0, max),
  ) {}

  /** Issues a code; any earlier unused code for the same session+role is revoked. */
  issue(grant: PairingGrant): { code: string; expiresAt: Date } {
    this.purgeExpired();
    const target = this.targetKey(grant.sessionId, grant.role);
    const previous = this.byTarget.get(target);
    if (previous) this.byCode.delete(previous);

    let code = this.generate();
    while (this.byCode.has(code)) code = this.generate();

    const expiresAt = this.clock.now().getTime() + this.ttlMs;
    this.byCode.set(code, { ...grant, expiresAt });
    this.byTarget.set(target, code);
    return { code, expiresAt: new Date(expiresAt) };
  }

  /** Returns the grant and consumes the code, or `null` if unknown, expired or already used. */
  redeem(code: string): PairingGrant | null {
    this.purgeExpired();
    const entry = this.byCode.get(code);
    if (!entry) return null;
    this.byCode.delete(code);
    this.byTarget.delete(this.targetKey(entry.sessionId, entry.role));
    const { expiresAt: _expiresAt, ...grant } = entry;
    return grant;
  }

  /** Drops every pending code of a session (used when devices are revoked). */
  revokeSession(sessionId: string): void {
    for (const [code, entry] of this.byCode) {
      if (entry.sessionId === sessionId) {
        this.byCode.delete(code);
        this.byTarget.delete(this.targetKey(entry.sessionId, entry.role));
      }
    }
  }

  get size(): number {
    this.purgeExpired();
    return this.byCode.size;
  }

  private purgeExpired(): void {
    const now = this.clock.now().getTime();
    for (const [code, entry] of this.byCode) {
      if (entry.expiresAt <= now) {
        this.byCode.delete(code);
        const target = this.targetKey(entry.sessionId, entry.role);
        if (this.byTarget.get(target) === code) this.byTarget.delete(target);
      }
    }
  }

  private targetKey(sessionId: string, role: DeviceRole): string {
    return `${sessionId}:${role}`;
  }

  private generate(): string {
    let out = '';
    for (let i = 0; i < PAIRING_CODE_LENGTH; i += 1) {
      out += PAIRING_CODE_ALPHABET.charAt(this.randomIndex(PAIRING_CODE_ALPHABET.length));
    }
    return out;
  }
}
