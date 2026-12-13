import { useCallback, useEffect, useRef, useState } from 'react';
import { audioManager, type AudioManager } from '../../audio/audio-manager';

export type VoiceProblem = 'sound-off' | 'unsupported';

export interface QuestionVoice {
  /** Reads these words aloud now (a button was pressed). */
  say(words: readonly string[]): void;
  /** Reads all the words of the question. */
  sayAll(): void;
  /** Why the last press could not be heard, so the screen can say so; `null` when nothing is wrong. */
  problem: VoiceProblem | null;
  /** The word being said right now (so its tile can pop up), or `null` between words and when nothing is said. */
  speaking: string | null;
}

/**
 * Reads a question's words aloud when the question appears, and again whenever a button asks for it.
 *
 * When the question appears the words are spoken only if sound is already on (the teacher pressed "Enable sound");
 * otherwise nothing happens and the buttons explain what is missing. A new question, or leaving the screen, cuts off
 * the old words. Phase 5 replaces the voice with recorded clips behind `AudioManager.pronounce`.
 */
export function useQuestionVoice(
  questionKey: string,
  words: readonly string[],
  manager: AudioManager = audioManager,
): QuestionVoice {
  const [pressed, setPressed] = useState<{ key: string; problem: VoiceProblem | null }>({
    key: questionKey,
    problem: null,
  });
  const [speaking, setSpeaking] = useState<string | null>(null);
  const latest = useRef(words);
  useEffect(() => {
    latest.current = words;
  });

  useEffect(() => {
    manager.pronounce(latest.current, { onWord: setSpeaking });
    return () => manager.cancelSpeech();
  }, [questionKey, manager]);

  const say = useCallback(
    (toSay: readonly string[]) => {
      const result = manager.pronounce(toSay, { onWord: setSpeaking });
      setPressed({ key: questionKey, problem: result === 'ok' ? null : result });
    },
    [manager, questionKey],
  );
  const sayAll = useCallback(() => say(latest.current), [say]);

  return {
    say,
    sayAll,
    problem: pressed.key === questionKey ? pressed.problem : null,
    speaking,
  };
}
