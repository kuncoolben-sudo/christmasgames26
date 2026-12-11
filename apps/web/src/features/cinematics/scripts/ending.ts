import type { CinematicScript } from '../script';

/**
 * The ending: Santa forgives the Grinch and Christmas is restored. About a minute, seven shots.
 *
 * It is the same story whether the Grinch was beaten (his strength reached 0) or merely worn out; only the first caption
 * says which (GDD Q4). The music warms from the quiet ending theme to the celebration of the podium.
 */
export const ENDING_SHOT_IDS = [
  'beaten',
  'santa-walks',
  'present',
  'heart',
  'giving-back',
  'lights',
  'merry-christmas',
] as const;
export type EndingShotId = (typeof ENDING_SHOT_IDS)[number];

export type EndingVariant = 'beaten' | 'worn-out';

export function endingScript(variant: EndingVariant): CinematicScript<EndingShotId> {
  return {
    id: 'ending',
    shots: [
      {
        id: 'beaten',
        summary:
          variant === 'beaten'
            ? 'The Grinch lies in the snow, beaten, with stars circling his head; the ten reindeer ring him'
            : 'The Grinch stands hunched in the snow, worn out; the ten reindeer ring him',
        seconds: 8,
        still: 4,
        captions: [
          {
            at: 0.3,
            caption:
              variant === 'beaten'
                ? {
                    en: 'The Grinch is beaten! His tricks have run out.',
                    th: 'กรินช์พ่ายแพ้แล้ว! เขาหมดกลโกงแล้ว',
                  }
                : {
                    en: 'The Grinch is worn out. He cannot fight any more.',
                    th: 'กรินช์เหนื่อยจนสู้ต่อไม่ไหวแล้ว',
                  },
          },
        ],
        sounds: [
          { at: 0, action: { kind: 'music', id: 'music-ending', fadeMs: 2000 } },
          { at: 0, action: { kind: 'cue', id: 'amb-wind' } },
        ],
      },
      {
        id: 'santa-walks',
        summary: 'Santa walks across the snow towards the Grinch, carrying a present',
        seconds: 8,
        still: 6.2,
        captions: [
          {
            at: 0.3,
            caption: {
              en: 'But Santa does not want to punish him.',
              th: 'แต่ซานต้าไม่อยากลงโทษเขา',
            },
          },
        ],
        sounds: [
          { at: 0.4, action: { kind: 'cue', id: 'sfx-footsteps' } },
          { at: 3, action: { kind: 'cue', id: 'sfx-footsteps', rate: 0.95 } },
        ],
      },
      {
        id: 'present',
        summary: 'Santa holds out a present; the Grinch stares at it in surprise',
        seconds: 9,
        still: 4.5,
        captions: [
          {
            at: 0.3,
            caption: {
              en: 'Santa gives the Grinch a present.',
              th: 'ซานต้ามอบของขวัญให้กรินช์',
            },
          },
          {
            at: 4.8,
            caption: {
              en: 'Nobody ever gave him one before.',
              th: 'ไม่เคยมีใครให้ของขวัญเขามาก่อนเลย',
            },
          },
        ],
        sounds: [],
      },
      {
        id: 'heart',
        summary: "The Grinch's heart swells three sizes, glowing, and he smiles",
        seconds: 9,
        still: 5,
        captions: [
          {
            at: 0.3,
            caption: {
              en: "The Grinch's heart grows three sizes!",
              th: 'หัวใจของกรินช์โตขึ้นสามเท่า!',
            },
          },
        ],
        sounds: [{ at: 1, action: { kind: 'cue', id: 'sfx-heart' } }],
      },
      {
        id: 'giving-back',
        summary:
          'The Grinch empties his sack: the presents fly back into the sleigh, and he says sorry',
        seconds: 9,
        still: 4.5,
        captions: [
          {
            at: 0.3,
            caption: {
              en: 'He gives every present back and says sorry.',
              th: 'เขาคืนของขวัญทุกชิ้นและกล่าวคำขอโทษ',
            },
          },
        ],
        // Four rounds of three presents: each cue's three thumps are three presents landing in the sleigh.
        sounds: [1.2, 2.8, 4.4, 6].map((at) => ({
          at,
          action: { kind: 'cue' as const, id: 'sfx-sack' as const },
        })),
      },
      {
        id: 'lights',
        summary:
          'The village windows light up one by one, fireworks burst and the northern lights ripple',
        seconds: 12,
        still: 7,
        captions: [
          {
            at: 0.3,
            caption: {
              en: 'The village lights glow. Christmas is saved!',
              th: 'แสงไฟในหมู่บ้านสว่างไสว วันคริสต์มาสรอดแล้ว!',
            },
          },
        ],
        sounds: [
          { at: 0, action: { kind: 'stop', id: 'amb-wind', fadeMs: 1500 } },
          // The windows come on in three waves, left to right, each with a run of bells a little higher than the last.
          { at: 0.5, action: { kind: 'cue', id: 'sfx-lights' } },
          { at: 1.5, action: { kind: 'cue', id: 'sfx-lights', rate: 1.06 } },
          { at: 2.5, action: { kind: 'cue', id: 'sfx-lights', rate: 1.12 } },
          { at: 2, action: { kind: 'music', id: 'music-victory', fadeMs: 1500 } },
          { at: 3, action: { kind: 'cue', id: 'sfx-firework' } },
          { at: 4.6, action: { kind: 'cue', id: 'sfx-firework', rate: 1.12 } },
          { at: 6.2, action: { kind: 'cue', id: 'sfx-firework', rate: 0.94 } },
          { at: 7.6, action: { kind: 'cue', id: 'sfx-firework', rate: 1.06 } },
          { at: 9.2, action: { kind: 'cue', id: 'sfx-firework' } },
        ],
      },
      {
        id: 'merry-christmas',
        summary:
          'Santa, the Grinch and the ten reindeer in a row before the village tree, confetti falling',
        seconds: 12,
        still: 6,
        captions: [
          {
            at: 0.3,
            caption: { en: 'Merry Christmas, everyone!', th: 'สุขสันต์วันคริสต์มาสทุกคน!' },
          },
          {
            at: 5.5,
            caption: { en: 'Thank you, reindeer!', th: 'ขอบคุณกวางเรนเดียร์ทุกทีม!' },
          },
        ],
        sounds: [
          { at: 0.3, action: { kind: 'cue', id: 'sfx-victory' } },
          { at: 0.6, action: { kind: 'cue', id: 'sfx-confetti' } },
          { at: 2.2, action: { kind: 'cue', id: 'sfx-confetti', volume: 0.6 } },
        ],
      },
    ],
  };
}
