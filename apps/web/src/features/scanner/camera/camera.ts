/**
 * Opening the phone's camera, and understanding why it would not open.
 *
 * Pure functions and one async opener that takes `mediaDevices` as a parameter, so everything here runs in tests
 * without a camera. The React side is `use-camera.ts`.
 *
 * What matters on an iPhone (Safari), which this is written for:
 *  - the camera can only be opened from a secure page (HTTPS, or localhost) and normally from a tap;
 *  - the video must be `playsInline` and `muted`, or Safari opens it fullscreen / refuses to play it;
 *  - Safari asks for permission each time and remembers a refusal until the site setting is changed;
 *  - browsers embedded in other apps (LINE, Facebook …) usually cannot open the camera at all.
 */

export type CameraErrorKind =
  /** The browser has no camera API at all. */
  | 'unsupported'
  /** The page is not secure (plain HTTP), so the browser refuses the camera. */
  | 'insecure'
  /** The person (or a setting) said no. */
  | 'denied'
  /** The phone has no camera that fits. */
  | 'no-camera'
  /** Another app or tab holds the camera. */
  | 'in-use'
  /** The camera was open and was taken away (phone call, another app, the cable). */
  | 'interrupted'
  /** An app's built-in browser, which cannot use the camera. */
  | 'in-app-browser'
  | 'failed';

/** The part of a thrown value we look at: DOMException and friends all carry a `name`. */
function nameOf(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'name' in error) {
    const { name } = error as { name: unknown };
    if (typeof name === 'string') return name;
  }
  return '';
}

export function classifyCameraError(error: unknown): CameraErrorKind {
  switch (nameOf(error)) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
    case 'SecurityError':
      return 'denied';
    case 'NotFoundError':
    case 'DevicesNotFoundError':
    case 'OverconstrainedError':
      return 'no-camera';
    case 'NotReadableError':
    case 'TrackStartError':
    case 'AbortError':
      return 'in-use';
    default:
      return 'failed';
  }
}

/** Browsers that live inside another app. They load pages in a web view that blocks the camera. */
const IN_APP_BROWSER =
  /\b(Line|FBAN|FBAV|FB_IAB|Instagram|MicroMessenger|Messenger|Snapchat|TikTok)\b/i;

export function isInAppBrowser(userAgent: string): boolean {
  return IN_APP_BROWSER.test(userAgent);
}

export interface CameraEnvironment {
  mediaDevices?: Pick<MediaDevices, 'getUserMedia'> | undefined;
  isSecureContext: boolean;
  userAgent: string;
}

/** Why the camera cannot even be asked for, or `null` when it is worth trying. */
export function cameraUnavailableReason(env: CameraEnvironment): CameraErrorKind | null {
  if (!env.isSecureContext) return 'insecure';
  if (!env.mediaDevices || typeof env.mediaDevices.getUserMedia !== 'function') {
    return isInAppBrowser(env.userAgent) ? 'in-app-browser' : 'unsupported';
  }
  return null;
}

export interface CameraRequest {
  /** A specific camera (from `enumerateDevices`), for testing which lens reads best. */
  deviceId?: string;
}

/**
 * The constraints to try, best first. The first is what we want — the back camera at 1080p, because a card four
 * metres away is only about four pixels per module wide at that size. Browsers treat `ideal` as a wish, so most phones
 * accept the first; the later ones are for browsers that refuse an unknown facing mode or size outright.
 */
export function cameraConstraintLadder(request: CameraRequest = {}): MediaStreamConstraints[] {
  const device = request.deviceId ? { deviceId: { exact: request.deviceId } } : null;
  const wanted: MediaTrackConstraints = {
    ...(device ?? { facingMode: { ideal: 'environment' } }),
    width: { ideal: 1920 },
    height: { ideal: 1080 },
    frameRate: { ideal: 30 },
  };
  const ladder: MediaStreamConstraints[] = [{ audio: false, video: wanted }];
  if (device) {
    ladder.push({ audio: false, video: device });
  } else {
    ladder.push({ audio: false, video: { facingMode: { ideal: 'environment' } } });
    ladder.push({ audio: false, video: true });
  }
  return ladder;
}

export interface OpenCamera {
  stream: MediaStream;
  track: MediaStreamTrack;
  /** What the browser actually gave us (size, frame rate, device). */
  settings: MediaTrackSettings;
  label: string;
}

export class CameraError extends Error {
  constructor(
    readonly kind: CameraErrorKind,
    options?: { cause?: unknown },
  ) {
    super(`Camera: ${kind}`, options);
    this.name = 'CameraError';
  }
}

/**
 * Asks for the camera, stepping down the ladder when a request is over-constrained. A refusal ends the attempt at
 * once (asking again would only show another prompt, or nothing).
 */
export async function openCamera(
  env: CameraEnvironment,
  request: CameraRequest = {},
): Promise<OpenCamera> {
  const unavailable = cameraUnavailableReason(env);
  if (unavailable) throw new CameraError(unavailable);
  const mediaDevices = env.mediaDevices;
  if (!mediaDevices) throw new CameraError('unsupported');

  let lastError: unknown = null;
  for (const constraints of cameraConstraintLadder(request)) {
    try {
      const stream = await mediaDevices.getUserMedia(constraints);
      const track = stream.getVideoTracks()[0];
      if (!track) {
        for (const t of stream.getTracks()) t.stop();
        throw new CameraError('no-camera');
      }
      return { stream, track, settings: track.getSettings(), label: track.label };
    } catch (error) {
      if (error instanceof CameraError) throw error;
      lastError = error;
      const kind = classifyCameraError(error);
      // Only "no camera fits these constraints" is worth another try with looser ones.
      if (kind !== 'no-camera') throw new CameraError(kind, { cause: error });
    }
  }
  throw new CameraError('no-camera', { cause: lastError });
}

export function stopCamera(camera: Pick<OpenCamera, 'stream'> | null): void {
  if (!camera) return;
  for (const track of camera.stream.getTracks()) track.stop();
}
