import { useEffect, useState } from 'react';
import { OutdatedNotice } from '../../components/OutdatedNotice';
import { API_BASE_URL } from '../../lib/config';
import {
  createDisplayClient,
  useRealtimeConnection,
  useRealtimeSnapshot,
} from '../../lib/realtime';
import type { FailureCode } from '../../lib/realtime';
import { needsRepair } from '../pairing/failure';
import { PairGate } from '../pairing/PairGate';
import { useDeviceGrant } from '../pairing/use-device-grant';
import { DisplayScreen } from './DisplayScreen';

/** `/display` — the main game screen for the classroom computer / projector. */
export default function DisplayPage() {
  const device = useDeviceGrant('display');
  if (!device.grant) {
    return <PairGate role="display" notice={device.notice} onRedeem={device.redeem} />;
  }
  // Keyed by token: pairing again builds a brand-new connection instead of patching the old one.
  return (
    <DisplayLive key={device.grant.token} token={device.grant.token} onUnpair={device.unpair} />
  );
}

function DisplayLive({
  token,
  onUnpair,
}: {
  token: string;
  onUnpair: (reason?: FailureCode) => void;
}) {
  const [client] = useState(() =>
    createDisplayClient({ baseUrl: API_BASE_URL, getToken: () => token }),
  );
  useRealtimeConnection(client);
  const state = useRealtimeSnapshot(client);
  const failure = state.failure;

  // Revoked, signed out, session ended …: go back to the pairing screen with an explanation.
  useEffect(() => {
    if (failure && needsRepair(failure.code)) onUnpair(failure.code);
  }, [failure, onUnpair]);

  if (failure?.code === 'PROTOCOL_MISMATCH') return <OutdatedNotice />;
  if (failure) return <div className="min-h-dvh bg-night-900" />;
  return <DisplayScreen state={state} onUnpair={() => onUnpair()} />;
}
