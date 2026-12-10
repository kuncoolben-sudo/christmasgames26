import { describe, expect, it, vi } from 'vitest';
import {
  CameraError,
  cameraConstraintLadder,
  cameraUnavailableReason,
  classifyCameraError,
  isInAppBrowser,
  openCamera,
  stopCamera,
  type CameraEnvironment,
} from './camera';

const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const LINE_IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.8.0';

function domError(name: string): Error {
  return Object.assign(new Error(name), { name });
}

function fakeTrack(label = 'Back Camera'): MediaStreamTrack {
  return {
    label,
    stop: vi.fn(),
    getSettings: () => ({ width: 1920, height: 1080, frameRate: 30, deviceId: 'cam-1' }),
  } as unknown as MediaStreamTrack;
}

function fakeStream(tracks: MediaStreamTrack[]): MediaStream {
  return {
    getVideoTracks: () => tracks,
    getTracks: () => tracks,
  } as unknown as MediaStream;
}

function env(
  getUserMedia: (c: MediaStreamConstraints) => Promise<MediaStream>,
  overrides: Partial<CameraEnvironment> = {},
): CameraEnvironment {
  return {
    mediaDevices: { getUserMedia },
    isSecureContext: true,
    userAgent: IPHONE_SAFARI,
    ...overrides,
  };
}

describe('classifyCameraError', () => {
  it.each([
    ['NotAllowedError', 'denied'],
    ['PermissionDeniedError', 'denied'],
    ['SecurityError', 'denied'],
    ['NotFoundError', 'no-camera'],
    ['OverconstrainedError', 'no-camera'],
    ['NotReadableError', 'in-use'],
    ['AbortError', 'in-use'],
    ['SomethingElse', 'failed'],
  ])('%s is %s', (name, kind) => {
    expect(classifyCameraError(domError(name))).toBe(kind);
  });

  it('copes with values that are not errors', () => {
    expect(classifyCameraError(null)).toBe('failed');
    expect(classifyCameraError('nope')).toBe('failed');
    expect(classifyCameraError({ name: 7 })).toBe('failed');
  });
});

describe('isInAppBrowser', () => {
  it('recognises the LINE and Facebook in-app browsers but not Safari or Chrome', () => {
    expect(isInAppBrowser(LINE_IPHONE)).toBe(true);
    expect(isInAppBrowser('Mozilla/5.0 (iPhone) Mobile/15E148 [FBAN/FBIOS;FBAV/450.0]')).toBe(true);
    expect(isInAppBrowser(IPHONE_SAFARI)).toBe(false);
    expect(
      isInAppBrowser('Mozilla/5.0 (Linux; Android 14) Chrome/126.0 Mobile Safari/537.36'),
    ).toBe(false);
  });
});

describe('cameraUnavailableReason', () => {
  const ok = async (): Promise<MediaStream> => fakeStream([fakeTrack()]);

  it('is null when the camera can be asked for', () => {
    expect(cameraUnavailableReason(env(ok))).toBeNull();
  });

  it('says "insecure" on a page that is not HTTPS, whatever else is true', () => {
    expect(cameraUnavailableReason(env(ok, { isSecureContext: false }))).toBe('insecure');
    expect(
      cameraUnavailableReason(env(ok, { isSecureContext: false, mediaDevices: undefined })),
    ).toBe('insecure');
  });

  it('says "unsupported" when there is no camera API, or "in-app-browser" inside another app', () => {
    expect(cameraUnavailableReason(env(ok, { mediaDevices: undefined }))).toBe('unsupported');
    expect(
      cameraUnavailableReason(env(ok, { mediaDevices: undefined, userAgent: LINE_IPHONE })),
    ).toBe('in-app-browser');
  });
});

describe('cameraConstraintLadder', () => {
  it('asks first for the back camera at 1080p, then relaxes', () => {
    const ladder = cameraConstraintLadder();
    expect(ladder).toHaveLength(3);
    expect(ladder[0]).toMatchObject({
      audio: false,
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1920 },
        height: { ideal: 1080 },
      },
    });
    expect(ladder[1]).toEqual({ audio: false, video: { facingMode: { ideal: 'environment' } } });
    expect(ladder[2]).toEqual({ audio: false, video: true });
  });

  it('never asks for audio', () => {
    for (const c of cameraConstraintLadder({ deviceId: 'x' })) expect(c.audio).toBe(false);
  });

  it('pins one camera when asked to, and does not fall back to another', () => {
    const ladder = cameraConstraintLadder({ deviceId: 'cam-9' });
    expect(ladder).toHaveLength(2);
    for (const c of ladder) {
      expect(c.video).toMatchObject({ deviceId: { exact: 'cam-9' } });
    }
  });
});

describe('openCamera', () => {
  it('returns the stream, the track and what the browser actually gave', async () => {
    const track = fakeTrack('Back Dual Wide Camera');
    const getUserMedia = vi.fn(async () => fakeStream([track]));
    const camera = await openCamera(env(getUserMedia));
    expect(camera.track).toBe(track);
    expect(camera.label).toBe('Back Dual Wide Camera');
    expect(camera.settings).toMatchObject({ width: 1920, height: 1080 });
    expect(getUserMedia).toHaveBeenCalledTimes(1);
  });

  it('steps down the ladder when the constraints are refused as impossible', async () => {
    const getUserMedia = vi
      .fn<(c: MediaStreamConstraints) => Promise<MediaStream>>()
      .mockRejectedValueOnce(domError('OverconstrainedError'))
      .mockRejectedValueOnce(domError('OverconstrainedError'))
      .mockResolvedValueOnce(fakeStream([fakeTrack()]));
    await openCamera(env(getUserMedia));
    expect(getUserMedia).toHaveBeenCalledTimes(3);
    expect(getUserMedia.mock.calls[2]?.[0]).toEqual({ audio: false, video: true });
  });

  it('gives up at once on a refusal: asking again cannot help', async () => {
    const getUserMedia = vi.fn().mockRejectedValue(domError('NotAllowedError'));
    await expect(openCamera(env(getUserMedia))).rejects.toMatchObject({ kind: 'denied' });
    expect(getUserMedia).toHaveBeenCalledTimes(1);
  });

  it('reports a camera that is busy', async () => {
    const getUserMedia = vi.fn().mockRejectedValue(domError('NotReadableError'));
    await expect(openCamera(env(getUserMedia))).rejects.toMatchObject({ kind: 'in-use' });
  });

  it('reports "no camera" after the whole ladder failed', async () => {
    const getUserMedia = vi.fn().mockRejectedValue(domError('NotFoundError'));
    await expect(openCamera(env(getUserMedia))).rejects.toMatchObject({ kind: 'no-camera' });
    expect(getUserMedia).toHaveBeenCalledTimes(3);
  });

  it('does not even ask on an insecure page', async () => {
    const getUserMedia = vi.fn();
    await expect(openCamera(env(getUserMedia, { isSecureContext: false }))).rejects.toBeInstanceOf(
      CameraError,
    );
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it('releases a stream that has no video track', async () => {
    const stopped = vi.fn();
    const stream = {
      getVideoTracks: () => [],
      getTracks: () => [{ stop: stopped }],
    } as unknown as MediaStream;
    await expect(openCamera(env(async () => stream))).rejects.toMatchObject({ kind: 'no-camera' });
    expect(stopped).toHaveBeenCalled();
  });
});

describe('stopCamera', () => {
  it('stops every track, and tolerates nothing to stop', () => {
    const a = fakeTrack();
    const b = fakeTrack();
    stopCamera({ stream: fakeStream([a, b]) });
    expect(a.stop).toHaveBeenCalled();
    expect(b.stop).toHaveBeenCalled();
    expect(() => stopCamera(null)).not.toThrow();
  });
});
