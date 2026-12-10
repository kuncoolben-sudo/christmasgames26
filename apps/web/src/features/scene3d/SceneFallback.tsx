import { t } from '../../i18n';

export interface SceneFallbackProps {
  /** Hide the explanation while the real scene is merely still loading. */
  quiet?: boolean;
}

const STARS: readonly (readonly [number, number, number])[] = [
  [90, 60, 3],
  [210, 120, 2.5],
  [330, 50, 3.5],
  [470, 95, 2.5],
  [610, 55, 3],
  [720, 130, 2.5],
  [150, 190, 2],
  [560, 175, 2],
];

/**
 * Static winter illustration shown when WebGL is unavailable or the scene is still loading. It is a deliberate,
 * documented stand-in — not game art (docs/ARCHITECTURE.md §9).
 */
export function SceneFallback({ quiet = false }: SceneFallbackProps) {
  return (
    <div className="relative size-full overflow-hidden bg-night-900">
      <svg
        viewBox="0 0 800 450"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
        className="absolute inset-0 size-full"
      >
        <defs>
          <linearGradient id="fallback-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#0a1a33" />
            <stop offset="1" stopColor="#17386a" />
          </linearGradient>
        </defs>
        <rect width="800" height="450" fill="url(#fallback-sky)" />
        {STARS.map(([x, y, r]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r={r} fill="#ffd23f" />
        ))}
        <circle cx="660" cy="90" r="34" fill="#fffbf5" />
        <path d="M0 330 Q 200 250 420 320 T 800 300 V450 H0z" fill="#eaf2fb" />
        <path d="M0 380 Q 260 320 520 380 T 800 370 V450 H0z" fill="#ffffff" />
        <g transform="translate(340 235)">
          <rect
            x="0"
            y="40"
            width="120"
            height="90"
            rx="10"
            fill="#c8102e"
            stroke="#7e0a1d"
            strokeWidth="5"
          />
          <rect x="52" y="40" width="16" height="90" fill="#ffd23f" />
          <rect x="0" y="76" width="120" height="16" fill="#ffd23f" />
          <path
            d="M60 40 C 20 0, 0 30, 60 40 C 120 30, 100 0, 60 40z"
            fill="#ffd23f"
            stroke="#8a5a00"
            strokeWidth="4"
          />
        </g>
      </svg>
      {quiet ? null : (
        <p className="absolute inset-x-0 bottom-3 text-center text-hud-xs font-semibold text-white">
          {t('display.scene.fallback')}
        </p>
      )}
    </div>
  );
}
