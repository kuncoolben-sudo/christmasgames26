import { useReducer } from 'react';
import { BrandMark } from '../../components/BrandMark';
import { Card } from '../../components/Card';
import { t, type MessageKey } from '../../i18n';
import { CameraPanel, type CameraPanelProps } from '../scanner/CameraPanel';
import type { TeamInfo } from '../scanner/TeamReadings';
import { EMPTY_LAB, labReducer } from './lab-results';
import { LabTrialPanel } from './LabTrialPanel';

/** The Lab has no game behind it, so the ten cards are simply "Team 1" … "Team 10". */
const LAB_TEAMS: readonly TeamInfo[] = Array.from({ length: 10 }, (_, index) => ({
  teamNo: index + 1,
  name: `Team ${index + 1}`,
  emoji: '🦌',
  color: '#14588a',
}));

const STEPS: readonly MessageKey[] = [
  'lab.how.step1',
  'lab.how.step2',
  'lab.how.step3',
  'lab.how.step4',
];

export interface LabPageProps {
  /** Where "back" goes. Absent in the stand-alone Lab, which has no other page. */
  homeHref?: string;
  /** Test hooks for the browser pieces (camera, worker). */
  scannerOptions?: CameraPanelProps['scannerOptions'];
}

/**
 * `/lab` — the card scanner on its own: no server, no sign-in. This is how the printed cards are tried on a real
 * phone (an iPhone needs an https page for its camera, so this page can be hosted anywhere static).
 */
export default function LabPage({ homeHref, scannerOptions }: LabPageProps) {
  const [state, dispatch] = useReducer(labReducer, EMPTY_LAB);
  return (
    <div className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6">
      <header className="flex flex-col items-start gap-3">
        <BrandMark />
        <h1 className="text-3xl">{t('lab.title')}</h1>
        <p className="text-lg text-ink-soft">{t('lab.lead')}</p>
        {homeHref ? (
          <a href={homeHref} className="text-base font-semibold text-ice-700 underline">
            {t('lab.back')}
          </a>
        ) : null}
      </header>

      <Card heading={t('lab.how.title')} headingId="lab-how">
        <ol className="flex list-decimal flex-col gap-2 pl-6 text-lg text-ink">
          {STEPS.map((step) => (
            <li key={step}>{t(step)}</li>
          ))}
        </ol>
      </Card>

      <main id="main">
        <CameraPanel
          teams={LAB_TEAMS}
          scannerOptions={scannerOptions}
          onEvent={(event) => dispatch({ type: 'event', event, nowMs: Date.now() })}
          extra={(scanner) => <LabTrialPanel state={state} dispatch={dispatch} scanner={scanner} />}
        />
      </main>
    </div>
  );
}
