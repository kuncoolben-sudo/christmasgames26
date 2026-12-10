import type { RedeemResponse } from '@reindeer/shared';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../lib/api-client';
import { authStorage } from '../../lib/storage';
import { needsRepair } from './failure';
import { useDeviceGrant } from './use-device-grant';

vi.mock('../../lib/api-client', () => ({ api: { redeemPairingCode: vi.fn() } }));

const GRANT: RedeemResponse = {
  token: 'display-token',
  role: 'display',
  sessionId: 's1',
  expiresAt: '2100-01-01T00:00:00.000Z',
};

beforeEach(() => {
  vi.mocked(api.redeemPairingCode).mockReset();
});

describe('useDeviceGrant', () => {
  it('starts unpaired', () => {
    const { result } = renderHook(() => useDeviceGrant('display'));
    expect(result.current.grant).toBeNull();
    expect(result.current.notice).toBeNull();
  });

  it('picks up a pairing stored by an earlier visit', () => {
    authStorage.saveDevice(GRANT);
    const { result } = renderHook(() => useDeviceGrant('display'));
    expect(result.current.grant).toEqual(GRANT);
  });

  it('exchanges a code for a grant and stores it for the next reload', async () => {
    vi.mocked(api.redeemPairingCode).mockResolvedValue(GRANT);
    const { result } = renderHook(() => useDeviceGrant('display'));

    await act(() => result.current.redeem('ABC234'));

    expect(api.redeemPairingCode).toHaveBeenCalledWith('ABC234');
    expect(result.current.grant).toEqual(GRANT);
    expect(authStorage.loadDevice('display')).toEqual(GRANT);
  });

  it('refuses a code for the other kind of device and stores nothing', async () => {
    vi.mocked(api.redeemPairingCode).mockResolvedValue({ ...GRANT, role: 'scanner' });
    const { result } = renderHook(() => useDeviceGrant('display'));

    await expect(act(() => result.current.redeem('ABC234'))).rejects.toMatchObject({
      code: 'PAIRING_INVALID',
    });
    expect(result.current.grant).toBeNull();
    expect(authStorage.loadDevice('display')).toBeNull();
    expect(authStorage.loadDevice('scanner')).toBeNull();
  });

  it('passes a server rejection on to the caller', async () => {
    vi.mocked(api.redeemPairingCode).mockRejectedValue(new Error('network'));
    const { result } = renderHook(() => useDeviceGrant('display'));
    await expect(act(() => result.current.redeem('ABC234'))).rejects.toThrow('network');
  });

  it('unpairing forgets the grant and can leave a reason', () => {
    authStorage.saveDevice(GRANT);
    const { result } = renderHook(() => useDeviceGrant('display'));

    act(() => result.current.unpair('DEVICE_REVOKED'));

    expect(result.current.grant).toBeNull();
    expect(result.current.notice).toBe('DEVICE_REVOKED');
    expect(authStorage.loadDevice('display')).toBeNull();
  });

  it('keeps the two roles apart', () => {
    authStorage.saveDevice(GRANT);
    const { result } = renderHook(() => useDeviceGrant('scanner'));
    expect(result.current.grant).toBeNull();
  });
});

describe('needsRepair', () => {
  it('is true when the device must be paired again', () => {
    for (const code of [
      'UNAUTHENTICATED',
      'TOKEN_EXPIRED',
      'FORBIDDEN',
      'NOT_FOUND',
      'SESSION_CLOSED',
      'DEVICE_REVOKED',
    ] as const) {
      expect(needsRepair(code), code).toBe(true);
    }
  });

  it('is false for a protocol mismatch (a reload fixes that) and for transient errors', () => {
    expect(needsRepair('PROTOCOL_MISMATCH')).toBe(false);
    expect(needsRepair('INTERNAL')).toBe(false);
    expect(needsRepair('RATE_LIMITED')).toBe(false);
  });
});
