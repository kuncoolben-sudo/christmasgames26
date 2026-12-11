import type { OptionKey, PublicQuestion } from '@reindeer/shared';

export interface QuestionText {
  /** What the pupils are asked, as one line of text (for the teacher's own panel). */
  prompt: string;
  /** What each letter stands for, in A–D order: words, or the name of the picture. */
  options: { key: OptionKey; label: string }[];
}

/**
 * The question as words, whatever its kind — the teacher's panel is text only (the pictures are on the projector).
 * Nothing here is hard-coded: it is all read from the question the server sent.
 */
export function questionText(content: PublicQuestion): QuestionText {
  switch (content.activity) {
    case 'emoji_challenge': {
      const { emoji, hintTh } = content.prompt;
      return {
        prompt: hintTh ? `${emoji} ${hintTh}` : emoji,
        options: content.options.map((o) => ({ key: o.key, label: o.text })),
      };
    }
    case 'picture_quiz':
      return {
        prompt: content.prompt.textTh,
        options: content.options.map((o) => ({ key: o.key, label: o.altTh })),
      };
    case 'boss_battle': {
      const { text, textTh } = content.prompt;
      return {
        prompt: textTh ? `${text} (${textTh})` : text,
        options: content.options.map((o) => ({
          key: o.key,
          label: o.textTh ? `${o.text} (${o.textTh})` : o.text,
        })),
      };
    }
  }
}
