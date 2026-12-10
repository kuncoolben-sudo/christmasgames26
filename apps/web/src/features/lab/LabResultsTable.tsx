import { cx } from '../../lib/cx';
import { t } from '../../i18n';
import { LAB_LETTERS, summarize, type Trial, type TrialOutcome } from './lab-results';

const MARK: Record<
  TrialOutcome,
  { glyph: string; style: string; word: 'lab.table.right' | 'lab.table.wrong' | 'lab.table.none' }
> = {
  correct: { glyph: '✓', style: 'text-holly-800', word: 'lab.table.right' },
  wrong: { glyph: '✗', style: 'text-cherry-700', word: 'lab.table.wrong' },
  none: { glyph: '–', style: 'text-gold-700', word: 'lab.table.none' },
};

export interface LabResultsTableProps {
  trials: readonly Trial[];
}

/** Distance by letter: one mark per trial (a tick, a cross for a wrong letter, a dash for no reading). */
export function LabResultsTable({ trials }: LabResultsTableProps) {
  const rows = summarize(trials);
  return (
    <table className="w-full border-separate border-spacing-1 text-center" data-testid="lab-table">
      <caption className="sr-only">{t('lab.table.caption')}</caption>
      <thead>
        <tr>
          <th scope="col" className="px-1 text-left text-sm font-semibold text-ink-soft">
            {t('lab.table.distance')}
          </th>
          {LAB_LETTERS.map((letter) => (
            <th key={letter} scope="col" className="font-display text-xl text-ink">
              {letter}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.distanceM}>
            <th scope="row" className="px-1 text-left font-semibold text-ink">
              <span className="font-display text-xl">
                {t('lab.trial.distanceOption', { m: row.distanceM })}
              </span>
              {row.medianReadMs !== null && row.medianModulePx !== null ? (
                <span className="block text-xs font-normal text-ink-soft">
                  {t('lab.table.stats', {
                    seconds: (row.medianReadMs / 1000).toFixed(1),
                    px: row.medianModulePx.toFixed(1),
                  })}
                </span>
              ) : null}
            </th>
            {LAB_LETTERS.map((letter) => {
              const cell = trials.filter(
                (trial) => trial.distanceM === row.distanceM && trial.expected === letter,
              );
              return (
                <td
                  key={letter}
                  data-testid={`cell-${row.distanceM}-${letter}`}
                  className={cx(
                    'min-h-12 rounded-clay-sm border-2 px-1 py-2 text-xl font-bold',
                    cell.length === 0 ? 'border-mist bg-snow' : 'border-edge bg-white',
                  )}
                >
                  {cell.length === 0 ? (
                    <>
                      <span aria-hidden="true" className="text-ink-soft">
                        ·
                      </span>
                      <span className="sr-only">{t('lab.table.empty')}</span>
                    </>
                  ) : (
                    cell.map((trial) => (
                      <span key={trial.id} className={MARK[trial.outcome].style}>
                        <span aria-hidden="true">{MARK[trial.outcome].glyph}</span>
                        <span className="sr-only">{t(MARK[trial.outcome].word)}</span>
                      </span>
                    ))
                  )}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
