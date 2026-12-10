import { errors as joseErrors, jwtVerify, SignJWT } from 'jose';
import { z } from 'zod';
import { DEVICE_ROLES, type DeviceRole } from '@reindeer/shared';
import { AppError } from '../errors';
import { systemClock, type Clock } from '../util/clock';

/**
 * JWT issuing/verification (HS256). Two kinds of token:
 *  - teacher: `role=teacher`, subject = teacher id
 *  - device:  `role=display|scanner`, bound to one session (`sid`) and a revocation `epoch`
 * See docs/SECURITY.md §2–§3.
 */

const AUDIENCE = 'reindeer-race';

export type VerifiedToken =
  | { kind: 'teacher'; teacherId: string; expiresAt: Date }
  | {
      kind: 'device';
      role: DeviceRole;
      sessionId: string;
      deviceId: string;
      epoch: number;
      expiresAt: Date;
    };

export interface SignedToken {
  token: string;
  expiresAt: Date;
}

export interface TokenOptions {
  secret: string;
  issuer: string;
  teacherTtlSeconds: number;
  deviceTtlSeconds: number;
}

const teacherClaims = z.object({ sub: z.string().min(1), role: z.literal('teacher') });
const deviceClaims = z.object({
  sub: z.string().min(1),
  role: z.enum(DEVICE_ROLES),
  sid: z.string().min(1),
  epoch: z.number().int().min(0),
});

export class TokenService {
  private readonly key: Uint8Array;

  constructor(
    private readonly options: TokenOptions,
    private readonly clock: Clock = systemClock,
  ) {
    this.key = new TextEncoder().encode(options.secret);
  }

  signTeacher(teacherId: string): Promise<SignedToken> {
    return this.sign({ role: 'teacher' }, teacherId, this.options.teacherTtlSeconds);
  }

  signDevice(input: {
    sessionId: string;
    role: DeviceRole;
    epoch: number;
    deviceId: string;
  }): Promise<SignedToken> {
    return this.sign(
      { role: input.role, sid: input.sessionId, epoch: input.epoch },
      input.deviceId,
      this.options.deviceTtlSeconds,
    );
  }

  private async sign(
    claims: Record<string, string | number>,
    subject: string,
    ttlSeconds: number,
  ): Promise<SignedToken> {
    const issuedAt = this.clock.now();
    const expiresAt = new Date(issuedAt.getTime() + ttlSeconds * 1000);
    const token = await new SignJWT(claims)
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer(this.options.issuer)
      .setAudience(AUDIENCE)
      .setSubject(subject)
      .setIssuedAt(Math.floor(issuedAt.getTime() / 1000))
      .setExpirationTime(Math.floor(expiresAt.getTime() / 1000))
      .sign(this.key);
    return { token, expiresAt };
  }

  /** Throws `AppError('TOKEN_EXPIRED' | 'UNAUTHENTICATED')`. */
  async verify(token: string): Promise<VerifiedToken> {
    let payload;
    try {
      ({ payload } = await jwtVerify(token, this.key, {
        issuer: this.options.issuer,
        audience: AUDIENCE,
        algorithms: ['HS256'],
        currentDate: this.clock.now(),
        clockTolerance: 5,
      }));
    } catch (error) {
      if (error instanceof joseErrors.JWTExpired) {
        throw new AppError('TOKEN_EXPIRED', 'Your session has expired');
      }
      throw new AppError('UNAUTHENTICATED', 'Invalid or missing credentials');
    }

    const expiresAt = new Date((payload.exp ?? 0) * 1000);
    const teacher = teacherClaims.safeParse(payload);
    if (teacher.success) {
      return { kind: 'teacher', teacherId: teacher.data.sub, expiresAt };
    }
    const device = deviceClaims.safeParse(payload);
    if (device.success) {
      return {
        kind: 'device',
        role: device.data.role,
        sessionId: device.data.sid,
        deviceId: device.data.sub,
        epoch: device.data.epoch,
        expiresAt,
      };
    }
    throw new AppError('UNAUTHENTICATED', 'Invalid or missing credentials');
  }
}
