import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import {
  CameraError,
  openCamera,
  stopCamera,
  type CameraEnvironment,
  type CameraErrorKind,
  type CameraRequest,
  type OpenCamera,
} from './camera';

export type CameraStatus = 'idle' | 'starting' | 'live' | 'error';

export interface CameraSettings {
  width: number;
  height: number;
  frameRate: number | null;
  deviceId: string | null;
  label: string;
}

export interface CameraState {
  status: CameraStatus;
  error: CameraErrorKind | null;
  settings: CameraSettings | null;
}

const IDLE: CameraState = { status: 'idle', error: null, settings: null };

export interface UseCamera {
  state: CameraState;
  /** Opens the camera. Call it from a tap: Safari wants a gesture. Resolves `true` when the picture is running. */
  start(request?: CameraRequest): Promise<boolean>;
  stop(): void;
}

function browserEnvironment(): CameraEnvironment {
  return {
    mediaDevices: typeof navigator === 'undefined' ? undefined : navigator.mediaDevices,
    isSecureContext: typeof window !== 'undefined' && window.isSecureContext,
    userAgent: typeof navigator === 'undefined' ? '' : navigator.userAgent,
  };
}

function settingsOf(camera: OpenCamera): CameraSettings {
  const s = camera.settings;
  return {
    width: s.width ?? 0,
    height: s.height ?? 0,
    frameRate: s.frameRate ?? null,
    deviceId: s.deviceId ?? null,
    label: camera.label,
  };
}

/**
 * Owns the phone's camera for one `<video>` element. It releases the camera when the page goes away, notices when
 * the system takes the camera back (a call, another app) and says so instead of showing a frozen picture.
 */
export function useCamera(
  videoRef: RefObject<HTMLVideoElement | null>,
  getEnvironment: () => CameraEnvironment = browserEnvironment,
): UseCamera {
  const [state, setState] = useState<CameraState>(IDLE);
  const openRef = useRef<OpenCamera | null>(null);
  /** Bumped by every start and stop, so a camera that opens after it was cancelled is released at once. */
  const generation = useRef(0);

  const release = useCallback(() => {
    stopCamera(openRef.current);
    openRef.current = null;
    const video = videoRef.current;
    if (video) video.srcObject = null;
  }, [videoRef]);

  const stop = useCallback(() => {
    generation.current += 1;
    release();
    setState(IDLE);
  }, [release]);

  const start = useCallback(
    async (request?: CameraRequest): Promise<boolean> => {
      generation.current += 1;
      const mine = generation.current;
      release();
      setState({ status: 'starting', error: null, settings: null });
      let camera: OpenCamera;
      try {
        camera = await openCamera(getEnvironment(), request);
      } catch (error) {
        if (generation.current !== mine) return false;
        const kind = error instanceof CameraError ? error.kind : 'failed';
        setState({ status: 'error', error: kind, settings: null });
        return false;
      }
      const video = videoRef.current;
      if (generation.current !== mine || !video) {
        stopCamera(camera);
        return false;
      }
      openRef.current = camera;
      camera.track.addEventListener('ended', () => {
        if (generation.current !== mine) return;
        release();
        setState({ status: 'error', error: 'interrupted', settings: null });
      });
      video.muted = true;
      video.playsInline = true;
      video.srcObject = camera.stream;
      try {
        await video.play();
      } catch (error) {
        const name =
          typeof error === 'object' && error !== null && 'name' in error ? error.name : '';
        // "AbortError": something else took over the element while it was starting. Not a failure of ours.
        if (generation.current !== mine) return false;
        if (name !== 'AbortError') {
          release();
          setState({ status: 'error', error: 'failed', settings: null });
          return false;
        }
      }
      if (generation.current !== mine) return false;
      setState({ status: 'live', error: null, settings: settingsOf(camera) });
      return true;
    },
    [getEnvironment, release, videoRef],
  );

  // Coming back to the page: the system may have paused the picture, or taken the camera.
  useEffect(() => {
    const onVisible = (): void => {
      if (document.visibilityState !== 'visible') return;
      const camera = openRef.current;
      const video = videoRef.current;
      if (!camera || !video) return;
      if (camera.track.readyState === 'ended') {
        release();
        setState({ status: 'error', error: 'interrupted', settings: null });
      } else if (video.paused) {
        video.play().catch(() => undefined);
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [release, videoRef]);

  // Leaving the page releases the camera (the light on the phone goes off).
  useEffect(
    () => () => {
      generation.current += 1;
      stopCamera(openRef.current);
      openRef.current = null;
    },
    [],
  );

  return { state, start, stop };
}
