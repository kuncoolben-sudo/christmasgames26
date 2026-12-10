import type { ScannerView } from '@reindeer/shared';

export type AnswerState = 'open' | 'paused' | 'closed';

/** Can the teacher scan answer cards right now? The server decides (`acceptingAnswers`); pause wins for the label. */
export function answerStateOf(view: Pick<ScannerView, 'acceptingAnswers' | 'flow'>): AnswerState {
  if (view.flow.paused) return 'paused';
  return view.acceptingAnswers ? 'open' : 'closed';
}
