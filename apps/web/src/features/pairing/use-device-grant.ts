import { useCallback, useState } from 'react';
import type { DeviceRole, RedeemResponse } from '@reindeer/shared';
import { ApiClientError } from '../../lib/api';
import { api } from '../../lib/api-client';
import type { FailureCode } from '../../lib/realtime';
import { authStorage } from '../../lib/storage';

export interface DeviceGrantState {
  /** The stored pairing, or `null` when this device has to be paired. */
  grant: RedeemResponse | null;
  /** Why the device is back on the pairing screen (revoked, session ended …), if it was kicked out. */
  notice: FailureCode | null;
  /** Exchanges a code for a device token and stores it. Rejects with `ApiClientError`. */
  redeem: (code: string) => Promise<void>;
  /** Forgets the pairing (explicit "use a different code", or a fatal connection failure). */
  unpair: (reason?: FailureCode) => void;
}

/** Owns the pairing of the display or the scanner on this device (token in `localStorage`). */
export function useDeviceGrant(role: DeviceRole): DeviceGrantState {
  const [grant, setGrant] = useState<RedeemResponse | null>(() => authStorage.loadDevice(role));
  const [notice, setNotice] = useState<FailureCode | null>(null);

  const redeem = useCallback(
    async (code: string): Promise<void> => {
      const response = await api.redeemPairingCode(code);
      if (response.role !== role) {
        // A scanner code typed on the main screen (or vice versa): refuse rather than connect the wrong role.
        throw new ApiClientError('PAIRING_INVALID', 'This code is for a different kind of device');
      }
      authStorage.saveDevice(response);
      setNotice(null);
      setGrant(response);
    },
    [role],
  );

  const unpair = useCallback(
    (reason?: FailureCode): void => {
      authStorage.clearDevice(role);
      setNotice(reason ?? null);
      setGrant(null);
    },
    [role],
  );

  return { grant, notice, redeem, unpair };
}
