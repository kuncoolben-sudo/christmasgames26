import type { OptionKey } from '@reindeer/shared';
import { Icon } from '../../../components/Icon';
import { cx } from '../../../lib/cx';
import { t } from '../../../i18n';
import type { QuestionText } from '../question-text';

export interface QuestionSummaryProps {
  text: QuestionText;
  /** The key. Only the teacher's view carries it. */
  correct: OptionKey;
}

/** The question in words and what each letter is, with the right one marked in words, a tick and a colour. */
export function QuestionSummary({ text, correct }: QuestionSummaryProps) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-xl">
        <span className="font-semibold text-ink-soft">{t('panel.answers.prompt')}: </span>
        <span data-testid="question-text" className="font-display font-semibold">
          {text.prompt}
        </span>
      </p>
      <p className="text-lg font-semibold text-holly-800" data-testid="question-key">
        {t('panel.answers.key', { letter: correct })}
      </p>
      <ul className="grid gap-2 sm:grid-cols-2">
        {text.options.map((option) => {
          const isKey = option.key === correct;
          return (
            <li
              key={option.key}
              data-testid={`summary-option-${option.key}`}
              data-key={isKey}
              className={cx(
                'flex min-h-11 items-center gap-2 rounded-clay-sm border-2 px-3 py-1 text-lg',
                isKey
                  ? 'border-holly-700 bg-holly-100 text-holly-800'
                  : 'border-mist bg-snow text-ink',
              )}
            >
              <span className="font-display font-bold">{option.key}</span>
              <span className="min-w-0 flex-1 break-words">{option.label}</span>
              {isKey ? (
                <span className="flex shrink-0 items-center gap-1 text-base font-semibold">
                  <Icon name="check" className="size-5" />
                  {t('panel.answers.keyShort')}
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
