import type { AuditEventView } from '@reindeer/shared';
import { QUESTION_STATUSES, type QuestionStatus } from '@reindeer/shared';
import { t, type MessageKey } from '../../i18n';
import type { Translate } from '../../i18n/game-text';
import { isPhase, phaseLabel } from './phase-groups';

function text(value: unknown): string {
  return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
}

function isQuestionStatus(value: unknown): value is QuestionStatus {
  return typeof value === 'string' && (QUESTION_STATUSES as readonly string[]).includes(value);
}

/** The 1-based number of a question from its 0-based index in the event data (0 if the data is not a number). */
function questionNumber(index: unknown): number {
  return typeof index === 'number' ? index + 1 : 0;
}

function phaseText(value: unknown, words: Translate): string {
  return isPhase(value) ? phaseLabel(value, words) : text(value);
}

/**
 * One human sentence per audit event. Event `data` comes from the server as loose JSON, so every field is checked
 * before use; an unknown event type is shown by name instead of being dropped. `words` is the words of the game the
 * events belong to (`textFor(game)`), for the names of its activities.
 */
export function describeEvent(
  event: Pick<AuditEventView, 'type' | 'data'>,
  words: Translate,
): string {
  const { data } = event;
  switch (event.type) {
    case 'session_created':
    case 'game_started':
    case 'paused':
    case 'resumed':
    case 'story_replayed':
    case 'session_finished':
    case 'session_aborted':
    case 'devices_revoked':
      return t(`event.${event.type}`);
    case 'phase_changed':
      return t('event.phase_changed', {
        from: phaseText(data.from, words),
        to: phaseText(data.to, words),
      });
    case 'question_status_changed': {
      return t('event.question_status_changed', {
        n: questionNumber(data.index),
        status: isQuestionStatus(data.status)
          ? t(`question.status.${data.status}`)
          : text(data.status),
      });
    }
    case 'team_renamed':
      return t('event.team_renamed', {
        teamNo: text(data.teamNo),
        from: text(data.from),
        to: text(data.to),
      });
    case 'answer_accepted':
      return t('event.answer_accepted', {
        n: questionNumber(data.index),
        teamNo: text(data.teamNo),
        option: text(data.option),
        result: data.correct === true ? t('answer.result.correct') : t('answer.result.wrong'),
        source: data.source === 'teacher' ? t('answer.source.teacher') : t('answer.source.scanner'),
      });
    case 'answer_reopened':
      return t('event.answer_reopened', {
        n: questionNumber(data.index),
        teamNo: text(data.teamNo),
        option: text(data.option),
      });
    case 'device_paired': {
      const role: MessageKey | null =
        data.role === 'display' ? 'role.display' : data.role === 'scanner' ? 'role.scanner' : null;
      return t('event.device_paired', { role: role ? t(role) : text(data.role) });
    }
    default:
      return t('event.unknown', { type: event.type });
  }
}
