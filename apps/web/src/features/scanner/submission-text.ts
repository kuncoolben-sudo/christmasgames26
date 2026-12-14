import { describeError } from '../../lib/error-message';
import { t } from '../../i18n';
import type { Submission } from './use-answer-submission';

/** The sentence for the "what just happened" line. `null` while nothing worth saying has happened (a send in flight). */
export function describeSubmission(
  team: { teamNo: number; name: string },
  submission: Submission,
  /** Leave the letter out (the tiles' Hide answers switch is on). */
  hideLetters = false,
): string | null {
  const params = { no: team.teamNo, name: team.name };
  switch (submission.status) {
    case 'sending':
      return null;
    case 'sent':
      return hideLetters
        ? t('scanner.submit.sentHidden', params)
        : t('scanner.submit.sent', { ...params, letter: submission.option });
    case 'already':
      return submission.recorded && !hideLetters
        ? t('scanner.submit.already', { ...params, letter: submission.recorded })
        : t('scanner.submit.alreadyNoLetter', params);
    case 'refused':
      return t('scanner.submit.refused', { ...params, message: describeError(submission.code) });
    case 'failed':
      return t('scanner.submit.failed', params);
  }
}
