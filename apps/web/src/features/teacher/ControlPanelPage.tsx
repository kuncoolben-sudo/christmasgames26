import { useEffect, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { Notice } from '../../components/Notice';
import { OutdatedNotice } from '../../components/OutdatedNotice';
import { PageShell } from '../../components/PageShell';
import { API_BASE_URL } from '../../lib/config';
import { describeError } from '../../lib/error-message';
import {
  createTeacherClient,
  useRealtimeConnection,
  useRealtimeSnapshot,
} from '../../lib/realtime';
import { t } from '../../i18n';
import { useTeacherAuth } from './auth-context';
import { ControlPanel } from './ControlPanel';

/** `/teacher/sessions/:sessionId` — opens the live connection for one game. */
export default function ControlPanelPage() {
  const { sessionId } = useParams();
  const { auth } = useTeacherAuth();
  if (!auth || !sessionId) return <Navigate to="/teacher" replace />;
  return <ControlPanelConnection key={sessionId} sessionId={sessionId} token={auth.token} />;
}

function ControlPanelConnection({ sessionId, token }: { sessionId: string; token: string }) {
  const { logout } = useTeacherAuth();
  const [client] = useState(() =>
    createTeacherClient({ baseUrl: API_BASE_URL, sessionId, getToken: () => token }),
  );
  useRealtimeConnection(client);
  const state = useRealtimeSnapshot(client);
  const failure = state.failure;

  const signedOut = failure?.code === 'UNAUTHENTICATED' || failure?.code === 'TOKEN_EXPIRED';
  useEffect(() => {
    if (signedOut) logout('expired');
  }, [signedOut, logout]);

  if (failure?.code === 'PROTOCOL_MISMATCH') return <OutdatedNotice />;
  if (failure) {
    return (
      <PageShell width="narrow">
        <Notice
          tone="error"
          title={t('panel.failure.title')}
          action={
            <Link
              to="/teacher"
              className="inline-flex min-h-12 items-center rounded-clay-sm px-1 font-display text-lg font-semibold underline underline-offset-4"
            >
              {t('panel.back')}
            </Link>
          }
        >
          {describeError(failure.code)}
        </Notice>
      </PageShell>
    );
  }

  return (
    <ControlPanel
      client={client}
      state={state}
      sessionId={sessionId}
      token={token}
      onSignedOut={() => logout('expired')}
      onSignOut={() => logout()}
    />
  );
}
