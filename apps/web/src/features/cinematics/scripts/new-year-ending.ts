import type { CinematicScript } from '../script';
import type { EndingVariant } from './ending';

/**
 * Game 2's ending (docs/GDD_NEW_YEAR.md §7): Grandpa Tock gives Gloomy a party hat, Gloomy smiles and turns into a rainbow,
 * the fireworks fly out of him, the clock runs again and everybody counts down to the New Year. About a minute, seven
 * shots.
 *
 * Like game 1's ending it is the same story whether Gloomy was beaten (his strength reached 0) or only worn out; only the
 * first shot says which. The music warms from the quiet ending theme to the celebration of the podium.
 */
export const NEW_YEAR_ENDING_SHOT_IDS = [
  'rest',
  'hat',
  'rainbow',
  'release',
  'clock',
  'countdown',
  'new-year',
] as const;
export type NewYearEndingShotId = (typeof NEW_YEAR_ENDING_SHOT_IDS)[number];

/** Seconds into the countdown shot of each of "three", "two" and "one" (the stage counts on the same beats). */
export const NEW_YEAR_COUNT_BEATS = [4.4, 5.4, 6.4] as const;

export function newYearEndingScript(variant: EndingVariant): CinematicScript<NewYearEndingShotId> {
  return {
    id: 'ending',
    shots: [
      {
        id: 'rest',
        summary:
          variant === 'beaten'
            ? 'Gloomy has sunk onto the square, dizzy and shrunk to his last blocks; the ten teams ring him'
            : 'Gloomy hangs low over the square, tired and drizzling; the ten teams ring him',
        seconds: 8,
        still: 4.4,
        captions: [
          {
            at: 0.3,
            caption:
              variant === 'beaten'
                ? {
                    en: 'Gloomy has no rain left. The ten teams did it!',
                    th: 'กลูมมี่ไม่เหลือฝนอีกแล้ว สิบทีมทำสำเร็จ!',
                  }
                : {
                    en: 'Gloomy is worn out. Only a little drizzle is left.',
                    th: 'กลูมมี่เหนื่อยหมดแรง เหลือแค่ฝนปรอยๆ นิดเดียว',
                  },
          },
        ],
        sounds: [{ at: 0, action: { kind: 'music', id: 'music-ending', fadeMs: 2000 } }],
      },
      {
        id: 'hat',
        summary:
          'Grandpa Tock walks up to Gloomy with a party hat and puts it on him instead of scolding him',
        seconds: 9,
        still: 6.4,
        captions: [
          {
            at: 0.3,
            caption: {
              en: 'Grandpa Tock does not scold him. He gives Gloomy a party hat.',
              th: 'คุณปู่ต๊อกไม่ดุเขาเลย แต่ยื่นหมวกปาร์ตี้ให้กลูมมี่',
            },
          },
        ],
        sounds: [
          { at: 0.6, action: { kind: 'cue', id: 'sfx-footsteps' } },
          { at: 6, action: { kind: 'cue', id: 'sfx-confetti' } },
        ],
      },
      {
        id: 'rainbow',
        summary:
          'Gloomy smiles for the first time; his grey blocks turn the colours of the rainbow and a rainbow rises over the square',
        seconds: 9,
        still: 6.6,
        captions: [
          {
            at: 0.3,
            caption: {
              en: 'Gloomy smiles for the very first time… and turns into a rainbow!',
              th: 'กลูมมี่ยิ้มเป็นครั้งแรก… แล้วกลายเป็นสายรุ้งสีสวย!',
            },
          },
        ],
        sounds: [
          { at: 1, action: { kind: 'cue', id: 'sfx-heart' } },
          { at: 4.2, action: { kind: 'cue', id: 'sfx-lights' } },
        ],
      },
      {
        id: 'release',
        summary:
          'The fireworks Gloomy swallowed shoot out of him one after another and burst over the town',
        seconds: 8,
        still: 4.6,
        captions: [
          {
            at: 0.3,
            caption: {
              en: 'Every firework he swallowed flies back up into the sky!',
              th: 'พลุทุกลูกที่เขากลืนไว้ พุ่งกลับขึ้นไปบนฟ้า!',
            },
          },
        ],
        sounds: [
          { at: 0.8, action: { kind: 'cue', id: 'sfx-firework' } },
          { at: 2.2, action: { kind: 'cue', id: 'sfx-firework', rate: 1.1 } },
          { at: 3.6, action: { kind: 'cue', id: 'sfx-firework', rate: 0.95 } },
          { at: 5, action: { kind: 'cue', id: 'sfx-firework', rate: 1.2 } },
        ],
      },
      {
        id: 'clock',
        summary:
          'The frost melts off the clock, its face lights up and the hands move again; the lamps of the town come back on',
        seconds: 8,
        still: 5,
        captions: [
          {
            at: 0.3,
            caption: {
              en: 'The clock ticks again, and the town lights come back on!',
              th: 'นาฬิกากลับมาเดินอีกครั้ง ไฟทั้งเมืองก็สว่างขึ้นมา!',
            },
          },
        ],
        sounds: [
          { at: 1, action: { kind: 'cue', id: 'sfx-lock' } },
          { at: 2.4, action: { kind: 'cue', id: 'sfx-lights' } },
        ],
      },
      {
        id: 'countdown',
        summary:
          'Everybody — the teams, Grandpa Tock and Gloomy — faces the clock and counts down three, two, one',
        seconds: 8,
        still: 5.4,
        captions: [
          {
            at: 0.3,
            caption: { en: 'Everybody counts down together…', th: 'ทุกคนนับถอยหลังพร้อมกัน…' },
          },
          { at: 4, caption: { en: 'Three… two… one…', th: 'สาม… สอง… หนึ่ง…' } },
        ],
        sounds: NEW_YEAR_COUNT_BEATS.map((at, index) => ({
          at,
          action: { kind: 'cue', id: 'sfx-answer-in', rate: 1 + index * 0.12 } as const,
        })),
      },
      {
        id: 'new-year',
        summary:
          'Midnight: the clock strikes twelve, fireworks fill the sky and everybody jumps for joy, Gloomy too',
        seconds: 12,
        still: 4,
        captions: [
          {
            at: 0.3,
            caption: {
              en: 'Happy New Year! Gloomy celebrates with all his new friends.',
              th: 'สวัสดีปีใหม่! กลูมมี่ฉลองกับเพื่อนใหม่ทุกคน',
            },
          },
          {
            at: 6.4,
            caption: {
              en: 'Thank you, teams, for bringing back midnight!',
              th: 'ขอบคุณทุกทีมที่ช่วยพาเที่ยงคืนกลับมา!',
            },
          },
        ],
        sounds: [
          { at: 0, action: { kind: 'music', id: 'music-ny-victory', fadeMs: 300 } },
          { at: 0.1, action: { kind: 'cue', id: 'sfx-victory' } },
          { at: 0.5, action: { kind: 'cue', id: 'sfx-confetti' } },
          { at: 1, action: { kind: 'cue', id: 'sfx-firework' } },
          { at: 2.6, action: { kind: 'cue', id: 'sfx-firework', rate: 1.15 } },
          { at: 4.2, action: { kind: 'cue', id: 'sfx-firework', rate: 0.9 } },
          { at: 6, action: { kind: 'cue', id: 'sfx-firework', rate: 1.05 } },
          { at: 8, action: { kind: 'cue', id: 'sfx-firework', rate: 1.2 } },
        ],
      },
    ],
  };
}
