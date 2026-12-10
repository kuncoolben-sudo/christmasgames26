import { useEffect, useRef, useState } from 'react';
import type { OptionKey } from '@reindeer/shared';
import { Button } from '../../components/Button';
import { Notice, type NoticeTone } from '../../components/Notice';
import { t } from '../../i18n';
import { hintMessage, pickHints } from '../scanner/hints';
import type { CardScanner } from '../scanner/use-card-scanner';
import { ChoiceChips } from './ChoiceChips';
import {
  LAB_DISTANCES_M,
  LAB_LETTERS,
  TRIAL_TIMEOUT_MS,
  acceptance,
  formatReport,
  nextTarget,
  type Acceptance,
  type LabAction,
  type LabDeviceInfo,
  type LabState,
  type Trial,
} from './lab-results';
import { LabResultsTable } from './LabResultsTable';
import { useCameraChoices } from './use-camera-choices';

/** The parts of the scanner the panel reads (so a test can hand it a plain object). */
export type LabScanner = Pick<
  CardScanner,
  'camera' | 'engine' | 'snapshot' | 'boostMode' | 'boostState' | 'boostReason' | 'reset' | 'start'
>;

export interface LabTrialPanelProps {
  state: LabState;
  dispatch(action: LabAction): void;
  scanner: LabScanner;
  /** Milliseconds since the epoch; replaced in tests. */
  now?: () => number;
}

const BOOST_MODE_WORD = { auto: 'automatic', on: 'always', off: 'never' } as const;

function deviceInfo(scanner: LabScanner, when: Date): LabDeviceInfo {
  const settings = scanner.camera.settings;
  const stats = scanner.snapshot?.stats ?? null;
  const frame = stats?.frame ?? null;
  return {
    when: when.toISOString(),
    userAgent: typeof navigator === 'undefined' ? 'unknown' : navigator.userAgent,
    cameraLabel: settings?.label || 'unknown',
    cameraSize: settings
      ? `${settings.width}×${settings.height}${settings.frameRate ? ` @ ${Math.round(settings.frameRate)} fps` : ''}`
      : 'unknown',
    decoder: scanner.engine.decoder ?? 'unknown',
    analysed: frame
      ? `${frame.width}×${frame.height}${stats?.resolutionLimited ? ' (reduced: the phone was too slow)' : ''}`
      : 'unknown',
    speed: stats
      ? `${Math.round(stats.fps)} pictures per second, ${Math.round(stats.totalMs)} ms each`
      : 'unknown',
    cleanUp: `${BOOST_MODE_WORD[scanner.boostMode]}, ${scanner.boostState}${
      scanner.boostState === 'failed' && scanner.boostReason ? ` (${scanner.boostReason})` : ''
    }`,
  };
}

function verdictOf(result: Acceptance): { tone: NoticeTone; text: string } {
  switch (result.status) {
    case 'no-data':
      return { tone: 'info', text: t('lab.verdict.none') };
    case 'pass':
      return { tone: 'ok', text: t('lab.verdict.pass', { rate: Math.round(result.rate * 100) }) };
    case 'wrong-letter':
      return { tone: 'error', text: t('lab.verdict.wrong', { count: result.count }) };
    case 'incomplete':
      return {
        tone: 'info',
        text: t('lab.verdict.incomplete', { distances: result.missingDistancesM.join(', ') }),
      };
    case 'too-many-misses':
      return {
        tone: 'error',
        text: t('lab.verdict.misses', { rate: Math.round(result.rate * 100) }),
      };
  }
}

function TrialResult({ trial }: { trial: Trial }) {
  const seconds = trial.readMs === null ? '' : (trial.readMs / 1000).toFixed(1);
  if (trial.outcome === 'correct') {
    return (
      <Notice tone="ok">
        {t('lab.trial.result.correct', {
          letter: trial.read ?? '',
          seconds,
          px: (trial.moduleSizePx ?? 0).toFixed(1),
        })}
      </Notice>
    );
  }
  if (trial.outcome === 'wrong') {
    return (
      <Notice tone="error">
        {t('lab.trial.result.wrong', { expected: trial.expected, letter: trial.read ?? '' })}
      </Notice>
    );
  }
  return (
    <Notice tone="warn">
      <p>{t('lab.trial.result.none', { seconds: TRIAL_TIMEOUT_MS / 1000 })}</p>
      {trial.hints.map((hint) => (
        <p key={hint}>{hintMessage(hint)}</p>
      ))}
    </Notice>
  );
}

/**
 * The Scanner Lab's distance test: pick a distance and the letter at the top of the card, tap "Read now", and the
 * panel notes whether the phone settled on the right letter. The grid it fills in is what the owner sends back after
 * trying a real iPhone.
 */
export function LabTrialPanel({ state, dispatch, scanner, now = Date.now }: LabTrialPanelProps) {
  const last = state.trials.at(-1) ?? null;
  // What the person picked by hand; until they pick, the panel suggests the next cell of the grid.
  const [picked, setPicked] = useState<{ distanceM: number; expected: OptionKey } | null>(null);
  const suggested = last
    ? nextTarget(last.distanceM, last.expected)
    : { distanceM: LAB_DISTANCES_M[0] ?? 1, expected: LAB_LETTERS[0] ?? 'A' };
  const target = picked ?? suggested;

  const { armed } = state;
  const [clock, setClock] = useState(0);
  const hintsRef = useRef<ReturnType<typeof pickHints>>([]);
  const snapshot = scanner.snapshot;
  useEffect(() => {
    hintsRef.current = snapshot ? pickHints(snapshot.cards, snapshot.frameHints) : [];
  }, [snapshot]);

  // While a trial waits: look at the clock a few times a second, so it ends (and the countdown moves) on time.
  useEffect(() => {
    if (!armed) return;
    const id = setInterval(() => {
      const nowMs = now();
      setClock(nowMs);
      dispatch({ type: 'tick', nowMs, hints: hintsRef.current });
    }, 250);
    return () => clearInterval(id);
  }, [armed, dispatch, now]);

  const choices = useCameraChoices(scanner.camera.status === 'live');
  const [copy, setCopy] = useState<{ status: 'idle' | 'copied' | 'failed'; text: string }>({
    status: 'idle',
    text: '',
  });

  const startTrial = (): void => {
    const nowMs = now();
    setClock(nowMs);
    setPicked(null);
    setCopy({ status: 'idle', text: '' });
    // A card already held steady would never "become" steady again, so the scanner forgets it first.
    scanner.reset();
    dispatch({ type: 'arm', distanceM: target.distanceM, expected: target.expected, nowMs });
  };

  const copyResults = (): void => {
    const text = formatReport(deviceInfo(scanner, new Date(now())), state.trials);
    navigator.clipboard.writeText(text).then(
      () => setCopy({ status: 'copied', text }),
      () => setCopy({ status: 'failed', text }),
    );
  };

  const verdict = verdictOf(acceptance(state.trials));
  const remaining = armed
    ? Math.max(0, Math.ceil((TRIAL_TIMEOUT_MS - (clock - armed.armedAtMs)) / 1000))
    : 0;
  const currentDevice = scanner.camera.settings?.deviceId ?? '';

  return (
    <section
      aria-labelledby="lab-trials"
      className="flex flex-col gap-4 border-t-2 border-mist pt-4"
    >
      <h3 id="lab-trials" className="text-xl text-ink">
        {t('lab.trial.title')}
      </h3>
      <p className="text-base text-ink-soft">{t('lab.trial.hint')}</p>

      {choices.length > 1 ? (
        <label className="flex flex-col gap-1 text-base font-semibold text-ink">
          {t('lab.camera.label')}
          <select
            value={currentDevice}
            onChange={(event) => void scanner.start({ deviceId: event.target.value })}
            className="min-h-12 rounded-clay-sm border-2 border-ink bg-white px-3 text-base font-normal"
          >
            {choices.map((choice) => (
              <option key={choice.deviceId} value={choice.deviceId}>
                {choice.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      <ChoiceChips
        legend={t('lab.trial.distance')}
        name="lab-distance"
        options={LAB_DISTANCES_M.map((m) => ({
          value: m,
          label: t('lab.trial.distanceOption', { m }),
        }))}
        value={armed ? armed.distanceM : target.distanceM}
        onChange={(distanceM) => setPicked({ ...target, distanceM })}
        disabled={armed !== null}
      />
      <ChoiceChips
        legend={t('lab.trial.letter')}
        name="lab-letter"
        options={LAB_LETTERS.map((letter) => ({ value: letter, label: letter }))}
        value={armed ? armed.expected : target.expected}
        onChange={(expected) => setPicked({ ...target, expected })}
        disabled={armed !== null}
      />

      {armed ? (
        <div className="flex flex-col gap-2">
          <p
            role="status"
            className="text-lg font-semibold text-gold-700"
            data-testid="lab-waiting"
          >
            {t('lab.trial.waiting', { seconds: remaining })}
          </p>
          <Button variant="secondary" onClick={() => dispatch({ type: 'cancel' })}>
            {t('lab.trial.cancel')}
          </Button>
        </div>
      ) : (
        <Button size="lg" icon="camera" fullWidth onClick={startTrial}>
          {t('lab.trial.read')}
        </Button>
      )}

      {!armed && last ? <TrialResult trial={last} /> : null}

      <LabResultsTable trials={state.trials} />
      <Notice tone={verdict.tone}>{verdict.text}</Notice>

      <div className="flex flex-wrap gap-2">
        <Button variant="accent" onClick={copyResults} disabled={state.trials.length === 0}>
          {t('lab.trial.copy')}
        </Button>
        <Button
          variant="secondary"
          onClick={() => dispatch({ type: 'undo' })}
          disabled={state.trials.length === 0}
        >
          {t('lab.trial.undo')}
        </Button>
        <Button
          variant="secondary"
          onClick={() => dispatch({ type: 'clear' })}
          disabled={state.trials.length === 0}
        >
          {t('lab.trial.clear')}
        </Button>
      </div>

      {copy.status === 'copied' ? <Notice tone="ok">{t('lab.trial.copied')}</Notice> : null}
      {copy.status === 'failed' ? (
        <div className="flex flex-col gap-2">
          <Notice tone="warn">{t('lab.trial.copyFailed')}</Notice>
          <textarea
            readOnly
            rows={8}
            value={copy.text}
            aria-label={t('lab.trial.reportLabel')}
            onFocus={(event) => event.currentTarget.select()}
            className="w-full rounded-clay-sm border-2 border-ink bg-white p-3 font-mono text-sm"
          />
        </div>
      ) : null}
    </section>
  );
}
