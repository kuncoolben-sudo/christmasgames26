import { useEffect, useState } from 'react';

export interface CameraChoice {
  deviceId: string;
  label: string;
}

type DeviceLister = Pick<MediaDevices, 'enumerateDevices'> &
  Partial<Pick<MediaDevices, 'addEventListener' | 'removeEventListener'>>;

/** The cameras the browser offers. Their names are only known once the camera has been allowed. */
export async function listCameras(
  devices: Pick<MediaDevices, 'enumerateDevices'>,
): Promise<CameraChoice[]> {
  const all = await devices.enumerateDevices();
  return all
    .filter((device) => device.kind === 'videoinput' && device.deviceId !== '')
    .map((device, index) => ({
      deviceId: device.deviceId,
      label: device.label || `Camera ${index + 1}`,
    }));
}

function browserDevices(): DeviceLister | undefined {
  return typeof navigator === 'undefined' ? undefined : navigator.mediaDevices;
}

/**
 * The phone's cameras (wide, ultra-wide, telephoto …), refreshed when one is plugged in or removed. Only looked up
 * while `active` (the camera is running), because before permission the browser hides their names.
 */
export function useCameraChoices(
  active: boolean,
  getDevices: () => DeviceLister | undefined = browserDevices,
): readonly CameraChoice[] {
  const [choices, setChoices] = useState<readonly CameraChoice[]>([]);

  useEffect(() => {
    if (!active) return;
    const devices = getDevices();
    if (!devices || typeof devices.enumerateDevices !== 'function') return;
    let cancelled = false;
    const refresh = (): void => {
      listCameras(devices)
        .then((list) => {
          if (!cancelled) setChoices(list);
        })
        .catch(() => undefined);
    };
    refresh();
    devices.addEventListener?.('devicechange', refresh);
    return () => {
      cancelled = true;
      devices.removeEventListener?.('devicechange', refresh);
    };
  }, [active, getDevices]);

  return choices;
}
