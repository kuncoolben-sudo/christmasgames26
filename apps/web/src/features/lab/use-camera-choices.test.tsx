import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { listCameras, useCameraChoices } from './use-camera-choices';

const device = (kind: MediaDeviceKind, deviceId: string, label: string): MediaDeviceInfo =>
  ({ kind, deviceId, label, groupId: '', toJSON: () => ({}) }) as MediaDeviceInfo;

describe('listCameras', () => {
  it('keeps the cameras, in order, with their names', async () => {
    const list = await listCameras({
      enumerateDevices: () =>
        Promise.resolve([
          device('videoinput', 'a', 'Back Camera'),
          device('audioinput', 'm', 'Microphone'),
          device('videoinput', 'b', 'Back Ultra Wide Camera'),
        ]),
    });
    expect(list).toEqual([
      { deviceId: 'a', label: 'Back Camera' },
      { deviceId: 'b', label: 'Back Ultra Wide Camera' },
    ]);
  });

  it('numbers cameras whose name the browser withholds, and skips ones with no id', async () => {
    const list = await listCameras({
      enumerateDevices: () =>
        Promise.resolve([device('videoinput', 'a', ''), device('videoinput', '', 'Ghost')]),
    });
    expect(list).toEqual([{ deviceId: 'a', label: 'Camera 1' }]);
  });
});

describe('useCameraChoices', () => {
  function devices(initial: MediaDeviceInfo[]) {
    let current = initial;
    const listeners = new Set<() => void>();
    return {
      enumerateDevices: vi.fn(() => Promise.resolve(current)),
      addEventListener: (type: string, listener: () => void) => {
        if (type === 'devicechange') listeners.add(listener);
      },
      removeEventListener: (type: string, listener: () => void) => {
        if (type === 'devicechange') listeners.delete(listener);
      },
      change(next: MediaDeviceInfo[]) {
        current = next;
        for (const listener of listeners) listener();
      },
      listeners,
    };
  }

  it('looks nothing up until the camera is running', () => {
    const fake = devices([device('videoinput', 'a', 'Back Camera')]);
    const { result } = renderHook(() => useCameraChoices(false, () => fake as never));
    expect(result.current).toEqual([]);
    expect(fake.enumerateDevices).not.toHaveBeenCalled();
  });

  it('lists the cameras once running, follows a camera being added, and lets go when done', async () => {
    const fake = devices([device('videoinput', 'a', 'Back Camera')]);
    const getDevices = () => fake as never;
    const { result, unmount } = renderHook(() => useCameraChoices(true, getDevices));
    await waitFor(() => expect(result.current).toHaveLength(1));

    await act(async () => {
      fake.change([
        device('videoinput', 'a', 'Back Camera'),
        device('videoinput', 'b', 'Back Ultra Wide Camera'),
      ]);
    });
    await waitFor(() => expect(result.current.map((c) => c.deviceId)).toEqual(['a', 'b']));

    unmount();
    expect(fake.listeners.size).toBe(0);
  });

  it('copes with a browser that cannot list cameras', () => {
    const { result } = renderHook(() => useCameraChoices(true, () => undefined));
    expect(result.current).toEqual([]);
  });

  it('copes with the lookup failing', async () => {
    const fake = { enumerateDevices: () => Promise.reject(new Error('nope')) };
    const { result } = renderHook(() => useCameraChoices(true, () => fake as never));
    await Promise.resolve();
    expect(result.current).toEqual([]);
  });
});
