import type { CardDetection } from '@reindeer/vision';
import { cx } from '../../lib/cx';
import { t, type MessageKey } from '../../i18n';
import type { BoostMode, ScanStats } from './pipeline/scan-pipeline';
import type { BoostState } from './vision/protocol';

export interface ScanDetailsProps {
  stats: ScanStats | null;
  detections: readonly CardDetection[];
  /** What the camera itself reports (size, frame rate), when known. */
  cameraSettings: { width: number; height: number; frameRate: number | null; label: string } | null;
  boostMode: BoostMode;
  boostState: BoostState;
  /** Why the extra clean-up is not available, when the reader reported a reason. */
  boostReason?: string | null;
  onBoostMode(mode: BoostMode): void;
  /** Starts open (the Scanner Lab) or folded away (the game screen). */
  open?: boolean;
}

const BOOST_STATE: Record<BoostState, MessageKey> = {
  off: 'scanner.details.boost.off',
  loading: 'scanner.details.boost.loading',
  ready: 'scanner.details.boost.ready',
  failed: 'scanner.details.boost.failed',
};

const BOOST_MODES: readonly { mode: BoostMode; label: MessageKey }[] = [
  { mode: 'auto', label: 'scanner.details.boostAuto' },
  { mode: 'on', label: 'scanner.details.boostOn' },
  { mode: 'off', label: 'scanner.details.boostOff' },
];

const DOTS: Record<CardDetection['marker']['status'], MessageKey> = {
  confirmed: 'scanner.details.dots.confirmed',
  unverified: 'scanner.details.dots.unverified',
  contradicted: 'scanner.details.dots.contradicted',
};

/**
 * The numbers behind the picture: how fast the phone is reading, how large the cards look to it, whether the printed
 * dots agree. For the person who has to find out why a card does not read; the teacher can ignore it.
 */
export function ScanDetails({
  stats,
  detections,
  cameraSettings,
  boostMode,
  boostState,
  boostReason = null,
  onBoostMode,
  open = false,
}: ScanDetailsProps) {
  const rows: [string, string][] = [];
  if (cameraSettings) {
    rows.push([
      t('scanner.details.cameraPicture'),
      `${cameraSettings.width}×${cameraSettings.height}${cameraSettings.frameRate ? ` @ ${Math.round(cameraSettings.frameRate)}` : ''}`,
    ]);
  }
  if (stats) {
    rows.push([t('scanner.details.fps'), stats.fps.toFixed(1)]);
    if (stats.frame)
      rows.push([t('scanner.details.picture'), `${stats.frame.width}×${stats.frame.height}`]);
    rows.push([t('scanner.details.decoder'), stats.decoder ?? '–']);
    rows.push([
      t('scanner.details.speed'),
      `${stats.totalMs.toFixed(0)} ms (${stats.decodeMs.toFixed(0)} ms)`,
    ]);
  }
  rows.push([t('scanner.details.boost'), t(BOOST_STATE[boostState])]);
  if (boostState === 'failed' && boostReason) {
    rows.push([t('scanner.details.boostReason'), boostReason]);
  }

  return (
    <details open={open} className="rounded-clay-sm border-2 border-mist bg-white px-4 py-2">
      <summary className="min-h-11 cursor-pointer py-2 text-lg font-semibold text-ink">
        {t('scanner.details.title')}
      </summary>
      <div className="flex flex-col gap-3 pb-3">
        {stats?.resolutionLimited ? (
          <p className="text-base font-semibold text-gold-700">{t('scanner.details.reduced')}</p>
        ) : null}
        <dl
          className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-base"
          data-testid="scan-stats"
        >
          {rows.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-ink-soft">{label}</dt>
              <dd className="font-mono font-semibold text-ink">{value}</dd>
            </div>
          ))}
        </dl>

        <div
          role="group"
          aria-label={t('scanner.details.boostMode')}
          className="flex flex-col gap-2"
        >
          <span className="text-base text-ink-soft">{t('scanner.details.boostMode')}</span>
          <div className="flex gap-2">
            {BOOST_MODES.map(({ mode, label }) => (
              <button
                key={mode}
                type="button"
                aria-pressed={boostMode === mode}
                onClick={() => onBoostMode(mode)}
                className={cx(
                  'min-h-11 flex-1 cursor-pointer rounded-clay-sm border-2 px-3 font-semibold',
                  boostMode === mode
                    ? 'border-ink bg-ink text-white'
                    : 'border-edge bg-white text-ink',
                )}
              >
                {t(label)}
              </button>
            ))}
          </div>
        </div>

        {detections.length > 0 ? (
          <ul className="flex flex-col gap-1 font-mono text-sm text-ink" data-testid="scan-cards">
            {detections.map((d) => (
              <li key={d.cardCode}>
                {t('scanner.details.cardLine', {
                  no: d.teamNo,
                  letter: d.option ?? '?',
                  px: d.moduleSizePx.toFixed(1),
                  angle: Math.round(d.angleDeg),
                  dots: t(DOTS[d.marker.status]),
                })}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </details>
  );
}
