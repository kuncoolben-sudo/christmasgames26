import { useEffect, useState } from 'react';
import { OutdatedNotice } from '../../components/OutdatedNotice';
import { API_BASE_URL } from '../../lib/config';
import {
  createScannerClient,
  useRealtimeConnection,
  useRealtimeSnapshot,
  type FailureCode,
} from '../../lib/realtime';
import { needsRepair } from '../pairing/failure';
import { PairGate } from '../pairing/PairGate';
import { useDeviceGrant } from '../pairing/use-device-grant';
import { ScannerScreen } from './ScannerScreen';

/** `/scanner` — the teacher's phone: pairing, live status, and the camera that reads the team cards and sends the answers. */
export default function ScannerPage() {
  const device = useDeviceGrant('scanner');
  if (!device.grant) {
    return <PairGate role="scanner" notice={device.notice} onRedeem={device.redeem} />;
  }
  return (
    <ScannerLive key={device.grant.token} token={device.grant.token} onUnpair={device.unpair} />
  );
}

function ScannerLive({
  token,
  onUnpair,
}: {
  token: string;
  onUnpair: (reason?: FailureCode) => void;
}) {
  const [client] = useState(() =>
    createScannerClient({ baseUrl: API_BASE_URL, getToken: () => token }),
  );
  useRealtimeConnection(client);
  const state = useRealtimeSnapshot(client);
  const failure = state.failure;

  useEffect(() => {
    if (failure && needsRepair(failure.code)) onUnpair(failure.code);
  }, [failure, onUnpair]);

  if (failure?.code === 'PROTOCOL_MISMATCH') return <OutdatedNotice />;
  if (failure) return <div className="min-h-dvh bg-snow" />;
  return (
    <ScannerScreen
      state={state}
      onUnpair={() => onUnpair()}
      checkCard={(payload) => client.checkCard(payload)}
      submitAnswer={(request) => client.submitAnswer(request)}
      sendCommand={(command) => client.sendCommand(command)}
    />
  );
}
