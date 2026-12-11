import type { PublicQuestion } from '@reindeer/shared';
import { describe, expect, it } from 'vitest';
import { bossContent, emojiContent, pictureContent } from '../../../test/fixtures';
import { questionText } from './question-text';

describe('questionText: the question in words, for the teacher who cannot see the pictures', () => {
  it('emoji question: the emoji with its Thai hint, and the four English words', () => {
    expect(questionText(emojiContent())).toEqual({
      prompt: '🎄 ต้นคริสต์มาส',
      options: [
        { key: 'A', label: 'Gift' },
        { key: 'B', label: 'Christmas tree' },
        { key: 'C', label: 'Candle' },
        { key: 'D', label: 'Stocking' },
      ],
    });
  });

  it('emoji question without a hint: just the emoji', () => {
    const content = emojiContent();
    if (content.activity !== 'emoji_challenge') throw new Error('fixture changed');
    const bare: PublicQuestion = { ...content, prompt: { emoji: '🎄' } };
    expect(questionText(bare).prompt).toBe('🎄');
  });

  it('picture question: the Thai question, and each picture named by its Thai description', () => {
    const text = questionText(pictureContent());
    expect(text.prompt).toBe('ภาพไหนคือ “ต้นคริสต์มาส”');
    expect(text.options.map((o) => o.label)).toEqual(['ต้นคริสต์มาส', 'กระดิ่ง', 'ถุงเท้า', 'ตุ๊กตาหิมะ']);
  });

  it('boss question: English first with the Thai in brackets', () => {
    expect(questionText(bossContent()).prompt).toBe('What does Santa say? (ซานตาคลอสพูดว่าอะไร)');
  });

  it('boss question without Thai: English only, in the prompt and in the options', () => {
    const content = bossContent();
    if (content.activity !== 'boss_battle') throw new Error('fixture changed');
    const plain: PublicQuestion = { ...content, prompt: { text: 'What does Santa say?' } };
    expect(questionText(plain).prompt).toBe('What does Santa say?');
    expect(questionText(plain).options[0]).toEqual({ key: 'A', label: 'Ho ho ho!' });
  });

  it('boss options carry their Thai too when the question has it', () => {
    const content = bossContent();
    if (content.activity !== 'boss_battle') throw new Error('fixture changed');
    const withThai: PublicQuestion = {
      ...content,
      options: content.options.map((o) => ({ ...o, textTh: 'ไทย' })),
    };
    expect(questionText(withThai).options[1]).toEqual({ key: 'B', label: 'Moo moo! (ไทย)' });
  });

  it('keeps the letters in the order the server sent them', () => {
    for (const content of [emojiContent(), pictureContent(), bossContent()]) {
      expect(questionText(content).options.map((o) => o.key)).toEqual(['A', 'B', 'C', 'D']);
    }
  });
});
